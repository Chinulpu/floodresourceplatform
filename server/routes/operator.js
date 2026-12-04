const express = require('express');
const { z } = require('zod');
const { db } = require('../db');
const {
  REQUEST_STATUSES,
  SEVERITIES,
  EMERGENCY_TYPES,
  uid,
  uniqueCode,
  nowIso,
  camelizeRow,
  isOpenStatus,
  round,
} = require('../lib/common');
const { requireOperator } = require('../lib/auth');
const { runClustering, createManualCluster, refreshClusterStats } = require('../services/clustering');
const {
  refreshAllClusterScores,
  refreshClusterScore,
  clusterDetail,
  nearestAvailableTeam,
  scorePriority,
} = require('../services/priority');
const {
  generateRecommendations,
  listRecommendations,
  approveRecommendation,
  rejectRecommendation,
  hasActiveMission,
} = require('../services/optimizer');
const { listMissions, updateMissionStatus, createManualMission } = require('../services/missions');
const { createCitizenNotification, notifyOperatorActivity } = require('../lib/notifications');
const { buildAnalytics } = require('../services/analytics');

const router = express.Router();
router.use(requireOperator);

const requestSelect = `
  SELECT r.*,
         COALESCE(c.full_name, r.citizen_name) AS citizen_full_name,
         COALESCE(c.email, '') AS citizen_email,
         COALESCE(c.phone, r.contact_number) AS citizen_phone,
         cl.cluster_code, cl.name AS cluster_name,
         (SELECT m.id FROM mission_requests mr JOIN rescue_missions m ON m.id = mr.mission_id
            WHERE mr.request_id = r.id AND m.status != 'Cancelled'
            ORDER BY m.created_at DESC LIMIT 1) AS mission_id,
         (SELECT m.mission_code FROM mission_requests mr JOIN rescue_missions m ON m.id = mr.mission_id
            WHERE mr.request_id = r.id AND m.status != 'Cancelled'
            ORDER BY m.created_at DESC LIMIT 1) AS mission_code,
         (SELECT m.status FROM mission_requests mr JOIN rescue_missions m ON m.id = mr.mission_id
            WHERE mr.request_id = r.id AND m.status != 'Cancelled'
            ORDER BY m.created_at DESC LIMIT 1) AS mission_status,
         (SELECT t.name FROM mission_requests mr JOIN rescue_missions m ON m.id = mr.mission_id
            JOIN rescue_teams t ON t.id = m.team_id
            WHERE mr.request_id = r.id AND m.status != 'Cancelled'
            ORDER BY m.created_at DESC LIMIT 1) AS assigned_team,
         (SELECT t.id FROM mission_requests mr JOIN rescue_missions m ON m.id = mr.mission_id
            JOIN rescue_teams t ON t.id = m.team_id
            WHERE mr.request_id = r.id AND m.status != 'Cancelled'
            ORDER BY m.created_at DESC LIMIT 1) AS assigned_team_id
  FROM rescue_requests r
  LEFT JOIN citizens c ON c.id = r.citizen_id
  LEFT JOIN emergency_clusters cl ON cl.id = r.cluster_id
`;

function getRequest(id) {
  return db.prepare(`${requestSelect} WHERE r.id = ?`).get(id);
}

function getClusterCards() {
  refreshAllClusterScores();
  const clusters = db
    .prepare('SELECT * FROM emergency_clusters ORDER BY score DESC, total_people DESC')
    .all();
  return clusters.map((cluster) => {
    const openRequests = db
      .prepare(
        `SELECT COUNT(*) AS count FROM rescue_requests
         WHERE cluster_id = ? AND status IN ('Submitted','Verified','Clustered')`,
      )
      .get(cluster.id).count;
    const activeMission = db
      .prepare(
        `SELECT m.id, m.mission_code, m.status, t.name AS team_name
         FROM rescue_missions m JOIN rescue_teams t ON t.id = m.team_id
         WHERE m.cluster_id = ? AND m.status NOT IN ('Completed','Cancelled')
         ORDER BY m.created_at DESC LIMIT 1`,
      )
      .get(cluster.id);
    const near = nearestAvailableTeam(cluster.center_lat, cluster.center_lng);
    return {
      ...camelizeRow(cluster),
      openRequests,
      activeMission: activeMission ? camelizeRow(activeMission) : null,
      nearestTeam: near ? { id: near.team.id, name: near.team.name, distanceKm: near.distanceKm } : null,
    };
  });
}

router.get('/dashboard', (req, res) => {
  const openPlaceholders = "'Submitted','Verified','Clustered','Assigned','Rescue In Progress'";
  const openRequests = db
    .prepare(`SELECT * FROM rescue_requests WHERE status IN (${openPlaceholders})`)
    .all();
  const allRequests = db.prepare('SELECT * FROM rescue_requests').all();
  const clusters = getClusterCards();
  const statusRows = db
    .prepare('SELECT status, COUNT(*) AS count FROM rescue_requests GROUP BY status')
    .all();
  const severityRows = db
    .prepare(
      `SELECT severity, COUNT(*) AS count, SUM(people_count) AS people
       FROM rescue_requests WHERE status IN (${openPlaceholders}) GROUP BY severity`,
    )
    .all();
  const typeRows = db
    .prepare(
      `SELECT emergency_type AS type, COUNT(*) AS count
       FROM rescue_requests WHERE status IN (${openPlaceholders}) GROUP BY emergency_type
       ORDER BY count DESC`,
    )
    .all();
  const trend = db
    .prepare(
      `SELECT substr(created_at, 1, 10) AS day, COUNT(*) AS count
       FROM rescue_requests
       WHERE created_at >= datetime('now', '-6 days')
       GROUP BY day ORDER BY day ASC`,
    )
    .all();
  const activeMissions = db
    .prepare(
      `SELECT COUNT(*) AS count FROM rescue_missions
       WHERE status NOT IN ('Completed','Cancelled')`,
    )
    .get().count;
  const rescuedPeople = db
    .prepare("SELECT COALESCE(SUM(people_rescued), 0) AS count FROM rescue_missions WHERE status = 'Completed'")
    .get().count;
  const teams = db.prepare('SELECT * FROM rescue_teams ORDER BY name').all();
  const availableTeams = teams.filter((t) => t.status === 'Available').length;
  const shelters = db.prepare('SELECT * FROM shelters ORDER BY name').all();
  const lowStock = db
    .prepare('SELECT * FROM resources WHERE quantity <= min_threshold ORDER BY quantity ASC')
    .all();
  const pendingRecommendations = db
    .prepare("SELECT COUNT(*) AS count FROM recommendations WHERE status = 'Proposed'")
    .get().count;
  const recentRequests = db
    .prepare(`${requestSelect} ORDER BY r.created_at DESC LIMIT 8`)
    .all();
  const recentMissions = db
    .prepare(
      `SELECT m.*, t.name AS team_name, c.cluster_code
       FROM rescue_missions m JOIN rescue_teams t ON t.id = m.team_id
       LEFT JOIN emergency_clusters c ON c.id = m.cluster_id
       ORDER BY m.created_at DESC LIMIT 5`,
    )
    .all();
  const criticalOpen = openRequests.filter((r) => r.severity === 'Critical').length;
  const unclusteredOpen = openRequests.filter((r) => !r.cluster_id).length;

  res.json({
    stats: {
      totalRequests: allRequests.length,
      openRequests: openRequests.length,
      criticalOpen,
      peopleAwaiting: openRequests.reduce((sum, r) => sum + r.people_count, 0),
      clusters: clusters.length,
      unclusteredOpen,
      availableTeams,
      totalTeams: teams.length,
      activeMissions,
      rescuedPeople,
      pendingRecommendations,
      sheltersOpen: shelters.filter((s) => s.status === 'Open').length,
      shelterOccupancy: shelters.reduce((sum, s) => sum + s.occupancy, 0),
      shelterCapacity: shelters.reduce((sum, s) => sum + s.capacity, 0),
      lowStockAlerts: lowStock.length,
    },
    statusBreakdown: statusRows,
    severityBreakdown: severityRows,
    typeBreakdown: typeRows,
    trend,
    clusters: clusters.slice(0, 5),
    recentRequests: camelizeRow(recentRequests),
    recentMissions: camelizeRow(recentMissions),
    teams: camelizeRow(teams),
  });
});

router.get('/map-data', (req, res) => {
  refreshAllClusterScores();
  const requests = db.prepare(`${requestSelect} ORDER BY r.created_at DESC`).all();
  const clusters = db.prepare('SELECT * FROM emergency_clusters ORDER BY score DESC').all();
  const teams = db
    .prepare(
      `SELECT t.*, v.name AS vehicle_name, v.type AS vehicle_type
       FROM rescue_teams t LEFT JOIN vehicles v ON v.team_id = t.id AND v.status IN ('Available','In Use')
       GROUP BY t.id ORDER BY t.name`,
    )
    .all();
  const centers = db.prepare('SELECT * FROM resource_centers ORDER BY name').all();
  const shelters = db.prepare('SELECT * FROM shelters ORDER BY name').all();
  const missions = db
    .prepare(
      `SELECT m.*, t.name AS team_name, v.name AS vehicle_name, c.cluster_code
       FROM rescue_missions m JOIN rescue_teams t ON t.id = m.team_id
       LEFT JOIN vehicles v ON v.id = m.vehicle_id
       LEFT JOIN emergency_clusters c ON c.id = m.cluster_id
       WHERE m.status NOT IN ('Completed','Cancelled') ORDER BY m.created_at DESC`,
    )
    .all();
  const allocations = db
    .prepare(
      `SELECT m.cluster_id, a.quantity, r.category
       FROM resource_allocations a JOIN rescue_missions m ON m.id = a.mission_id
       JOIN resources r ON r.id = a.resource_id
       WHERE m.cluster_id IS NOT NULL AND m.status NOT IN ('Completed','Cancelled')`,
    )
    .all();
  const allocationMap = {};
  for (const row of allocations) {
    if (!allocationMap[row.cluster_id]) allocationMap[row.cluster_id] = {};
    allocationMap[row.cluster_id][row.category] =
      (allocationMap[row.cluster_id][row.category] || 0) + row.quantity;
  }
  res.json({
    requests: camelizeRow(requests),
    clusters: camelizeRow(clusters).map((c) => ({
      ...c,
      assignedResources: allocationMap[c.id] || {},
    })),
    teams: camelizeRow(teams),
    centers: camelizeRow(centers),
    shelters: camelizeRow(shelters),
    missions: camelizeRow(missions),
    generatedAt: nowIso(),
  });
});

router.get('/requests', (req, res) => {
  const conditions = [];
  const params = [];
  const { q, status, severity, type, clusterId, priority, limit } = req.query;
  if (q) {
    conditions.push(
      '(r.request_code LIKE ? OR r.citizen_name LIKE ? OR r.location_label LIKE ? OR r.details LIKE ? OR r.contact_number LIKE ?)',
    );
    const term = `%${q}%`;
    params.push(term, term, term, term, term);
  }
  if (status && status !== 'all') {
    conditions.push('r.status = ?');
    params.push(status);
  }
  if (severity && severity !== 'all') {
    conditions.push('r.severity = ?');
    params.push(severity);
  }
  if (type && type !== 'all') {
    conditions.push('r.emergency_type = ?');
    params.push(type);
  }
  if (clusterId === 'isolated') conditions.push('r.cluster_id IS NULL');
  else if (clusterId) {
    conditions.push('r.cluster_id = ?');
    params.push(clusterId);
  }
  if (priority && priority !== 'all') {
    conditions.push('r.priority = ?');
    params.push(priority);
  }
  const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
  const max = Math.min(500, Math.max(1, Number(limit) || 250));
  const requests = db
    .prepare(`${requestSelect} ${where} ORDER BY r.created_at DESC LIMIT ${max}`)
    .all(...params);
  res.json({
    requests: camelizeRow(requests),
    total: requests.length,
    filters: { statuses: REQUEST_STATUSES, severities: SEVERITIES, types: EMERGENCY_TYPES },
  });
});

router.get('/requests/:id', (req, res) => {
  const request = getRequest(req.params.id);
  if (!request) return res.status(404).json({ error: 'Request not found.' });
  const history = db
    .prepare('SELECT * FROM request_status_history WHERE request_id = ? ORDER BY created_at ASC')
    .all(request.id);
  const mission = request.mission_id
    ? db
        .prepare(
          `SELECT m.*, t.name AS team_name, v.name AS vehicle_name, v.type AS vehicle_type
           FROM rescue_missions m JOIN rescue_teams t ON t.id = m.team_id
           LEFT JOIN vehicles v ON v.id = m.vehicle_id WHERE m.id = ?`,
        )
        .get(request.mission_id)
    : null;
  const cluster = request.cluster_id
    ? db.prepare('SELECT * FROM emergency_clusters WHERE id = ?').get(request.cluster_id)
    : null;
  res.json({
    request: camelizeRow(request),
    history: camelizeRow(history),
    mission: mission ? camelizeRow(mission) : null,
    cluster: cluster ? camelizeRow(cluster) : null,
  });
});

const updateSchema = z.object({
  status: z.enum(REQUEST_STATUSES).optional(),
  priority: z.enum(['Low', 'Normal', 'High', 'Urgent']).optional(),
  note: z.string().max(500).optional(),
});

router.patch('/requests/:id', (req, res) => {
  const request = db.prepare('SELECT * FROM rescue_requests WHERE id = ?').get(req.params.id);
  if (!request) return res.status(404).json({ error: 'Request not found.' });
  const parsed = updateSchema.safeParse(req.body);
  if (!parsed.success || (!parsed.data.status && !parsed.data.priority)) {
    return res.status(400).json({ error: 'Provide a valid status or priority.' });
  }
  const { status, priority, note } = parsed.data;
  const updatedAt = nowIso();
  const transaction = db.transaction(() => {
    if (status && status !== request.status) {
      db.prepare('UPDATE rescue_requests SET status = ?, updated_at = ? WHERE id = ?').run(
        status,
        updatedAt,
        request.id,
      );
      db.prepare(`
        INSERT INTO request_status_history
          (id, request_id, status, note, changed_by_type, changed_by, created_at, is_demo)
        VALUES (?, ?, ?, ?, 'Operator', ?, ?, 0)
      `).run(
        uid('hist_'),
        request.id,
        status,
        note || `Status updated from ${request.status} to ${status} by operator.`,
        req.user.name,
        updatedAt,
      );
      if (status === 'Rejected' && request.cluster_id) {
        db.prepare('UPDATE rescue_requests SET cluster_id = NULL WHERE id = ?').run(request.id);
        refreshClusterStats(request.cluster_id);
      }
    }
    if (priority && priority !== request.priority) {
      db.prepare('UPDATE rescue_requests SET priority = ?, updated_at = ? WHERE id = ?').run(
        priority,
        updatedAt,
        request.id,
      );
      db.prepare(`
        INSERT INTO request_status_history
          (id, request_id, status, note, changed_by_type, changed_by, created_at, is_demo)
        VALUES (?, ?, ?, ?, 'Operator', ?, ?, 0)
      `).run(
        uid('hist_'),
        request.id,
        status || request.status,
        `Priority changed from ${request.priority} to ${priority}.`,
        req.user.name,
        updatedAt,
      );
    }
    if (request.cluster_id) refreshClusterStats(request.cluster_id);
  });
  transaction();

  if (status && status !== request.status) {
    const messages = {
      Verified: 'Your rescue request has been verified by an operator.',
      Clustered: 'Your request has been grouped into an operational rescue zone.',
      Rescued: 'You have been marked as rescued. Please confirm with the rescue team on site.',
      Closed: 'Your rescue request has been closed.',
      Rejected: 'Your rescue request was reviewed and could not be operationalized. Contact emergency services if still in danger.',
    };
    createCitizenNotification({
      citizenId: request.citizen_id,
      requestId: request.id,
      title: `Request ${request.request_code}: ${status}`,
      message: messages[status] || `Your request status changed to ${status}.`,
    });
  }
  notifyOperatorActivity({ type: 'request_updated', requestId: request.id, status: status || request.status });
  res.json({ request: camelizeRow(getRequest(request.id)) });
});

router.post('/requests/:id/verify', (req, res) => {
  const request = db.prepare('SELECT * FROM rescue_requests WHERE id = ?').get(req.params.id);
  if (!request) return res.status(404).json({ error: 'Request not found.' });
  if (!['Submitted', 'Rejected'].includes(request.status)) {
    return res.status(409).json({ error: 'Only submitted or rejected requests can be verified.' });
  }
  const updatedAt = nowIso();
  db.prepare("UPDATE rescue_requests SET status = 'Verified', updated_at = ? WHERE id = ?").run(
    updatedAt,
    request.id,
  );
  db.prepare(`
    INSERT INTO request_status_history
      (id, request_id, status, note, changed_by_type, changed_by, created_at, is_demo)
    VALUES (?, ?, 'Verified', 'Request reviewed and verified by emergency operations.', 'Operator', ?, ?, 0)
  `).run(uid('hist_'), request.id, req.user.name, updatedAt);
  createCitizenNotification({
    citizenId: request.citizen_id,
    requestId: request.id,
    title: 'Rescue request verified',
    message: `Operator ${req.user.name} verified request ${request.request_code}. It is now eligible for clustering and deployment.`,
  });
  notifyOperatorActivity({ type: 'request_verified', requestId: request.id });
  res.json({ request: camelizeRow(getRequest(request.id)) });
});

router.post('/clusters/run', (req, res) => {
  const { radiusKm, minPoints } = req.body || {};
  const result = runClustering({ radiusKm, minPoints });
  refreshAllClusterScores();
  res.json(result);
});

router.get('/clusters', (req, res) => {
  res.json({
    clusters: getClusterCards(),
    isolatedCount: db
      .prepare(
        `SELECT COUNT(*) AS count FROM rescue_requests
         WHERE cluster_id IS NULL AND status IN ('Submitted','Verified')`,
      )
      .get().count,
    availableTeams: db
      .prepare("SELECT COUNT(*) AS count FROM rescue_teams WHERE status = 'Available'")
      .get().count,
  });
});

router.get('/clusters/:id', (req, res) => {
  const detail = clusterDetail(req.params.id);
  if (!detail) return res.status(404).json({ error: 'Cluster not found.' });
  refreshClusterScore(req.params.id);
  const refreshed = clusterDetail(req.params.id);
  res.json(refreshed);
});

router.post('/clusters/merge', (req, res) => {
  const schema = z.object({
    requestIds: z.array(z.string()).min(2),
    name: z.string().max(160).optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Select at least two requests to merge.' });
  const cluster = createManualCluster(parsed.data.requestIds, parsed.data.name);
  refreshClusterScore(cluster.id);
  res.status(201).json({ cluster });
});

router.get('/optimization/recommendations', (req, res) => {
  res.json({ recommendations: listRecommendations() });
});

router.post('/optimization/generate', (req, res) => {
  applyScores();
  const recommendations = generateRecommendations();
  res.json({
    recommendations,
    generatedAt: nowIso(),
    count: recommendations.length,
  });
});

function applyScores() {
  refreshAllClusterScores();
}

router.post('/optimization/:id/approve', (req, res) => {
  const mission = approveRecommendation(req.params.id, req.user.name);
  refreshAllClusterScores();
  res.status(201).json({ mission, message: 'Recommendation approved. Mission, team, vehicle and supplies deployed.' });
});

router.post('/optimization/:id/reject', (req, res) => {
  const result = rejectRecommendation(req.params.id, req.user.name, req.body?.reason);
  res.json(result);
});

router.get('/missions', (req, res) => {
  res.json({ missions: listMissions() });
});

router.get('/missions/:id', (req, res) => {
  const detail = require('../services/optimizer').getMissionDetail(req.params.id);
  if (!detail) return res.status(404).json({ error: 'Mission not found.' });
  res.json(detail);
});

router.patch('/missions/:id/status', (req, res) => {
  const schema = z.object({
    status: z.enum(['En Route', 'On Scene', 'In Progress', 'Completed', 'Cancelled']),
    note: z.string().max(800).optional(),
    peopleRescued: z.coerce.number().min(0).optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Invalid mission update.', details: parsed.error.flatten() });
  const mission = updateMissionStatus(req.params.id, parsed.data.status, {
    ...parsed.data,
    operatorName: req.user.name,
  });
  refreshAllClusterScores();
  res.json({ mission });
});

router.post('/missions/assign', (req, res) => {
  const schema = z.object({
    targetType: z.enum(['cluster', 'request']),
    targetId: z.string().min(1),
    teamId: z.string().min(1),
    vehicleId: z.string().optional().nullable(),
    note: z.string().max(500).optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Invalid mission assignment.' });
  const mission = createManualMission({ ...parsed.data, operatorName: req.user.name });
  refreshAllClusterScores();
  res.status(201).json({ mission });
});

router.get('/resources', (req, res) => {
  const centers = db.prepare('SELECT * FROM resource_centers ORDER BY name').all();
  const resources = db.prepare('SELECT * FROM resources ORDER BY category, name').all();
  const centersWithResources = centers.map((center) => ({
    ...camelizeRow(center),
    resources: camelizeRow(resources.filter((r) => r.center_id === center.id)),
  }));
  const categoryTotals = db
    .prepare(
      `SELECT category, SUM(quantity) AS quantity, COUNT(*) AS lines,
              SUM(CASE WHEN quantity <= min_threshold THEN 1 ELSE 0 END) AS low_stock_lines
       FROM resources GROUP BY category ORDER BY category`,
    )
    .all();
  const teams = db
    .prepare(
      `SELECT t.*, v.id AS vehicle_id, v.name AS vehicle_name, v.type AS vehicle_type,
              v.vehicle_code, v.capacity AS vehicle_capacity, v.status AS vehicle_status
       FROM rescue_teams t LEFT JOIN vehicles v ON v.team_id = t.id
       ORDER BY t.name, v.name`,
    )
    .all();
  const teamMap = new Map();
  for (const row of teams) {
    if (!teamMap.has(row.id)) {
      const base = camelizeRow(row);
      teamMap.set(row.id, { ...base, vehicles: [] });
    }
    if (row.vehicle_id) {
      teamMap.get(row.id).vehicles.push({
        id: row.vehicle_id,
        name: row.vehicle_name,
        type: row.vehicle_type,
        vehicleCode: row.vehicle_code,
        capacity: row.vehicle_capacity,
        status: row.vehicle_status,
      });
    }
  }
  const members = db.prepare('SELECT * FROM team_members ORDER BY team_id, name').all();
  for (const team of teamMap.values()) {
    team.members = camelizeRow(members.filter((m) => m.team_id === team.id));
  }
  const shelters = db.prepare('SELECT * FROM shelters ORDER BY status, name').all();
  const lowStock = db
    .prepare('SELECT r.*, rc.name AS center_name FROM resources r JOIN resource_centers rc ON rc.id = r.center_id WHERE r.quantity <= r.min_threshold ORDER BY r.quantity')
    .all();
  res.json({
    centers: centersWithResources,
    categoryTotals: camelizeRow(categoryTotals),
    teams: [...teamMap.values()],
    shelters: camelizeRow(shelters),
    lowStock: camelizeRow(lowStock),
  });
});

router.get('/teams', (req, res) => {
  const teams = db.prepare('SELECT * FROM rescue_teams ORDER BY name').all();
  const vehicles = db.prepare('SELECT * FROM vehicles ORDER BY name').all();
  res.json({ teams: camelizeRow(teams), vehicles: camelizeRow(vehicles) });
});

const createTeamSchema = z.object({
  name: z.string().trim().min(2).max(120),
  capacity: z.coerce.number().int().min(1).max(10000),
  contact: z.string().trim().max(40).optional().default(''),
  baseLat: z.coerce.number().min(-90).max(90),
  baseLng: z.coerce.number().min(-180).max(180),
  skills: z.string().trim().max(500).optional().default(''),
});

router.post('/teams', (req, res) => {
  const parsed = createTeamSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: 'Enter a team name, capacity, and valid base coordinates.' });
  }
  const input = parsed.data;
  const id = uid('team_');
  const teamCode = uniqueCode(db, 'rescue_teams', 'team_code', 'TEAM', 5);
  const createdAt = nowIso();
  db.prepare(`
    INSERT INTO rescue_teams
      (id, team_code, name, base_lat, base_lng, capacity, status, contact, skills, created_at, is_demo)
    VALUES (?, ?, ?, ?, ?, ?, 'Available', ?, ?, ?, 0)
  `).run(id, teamCode, input.name, input.baseLat, input.baseLng, input.capacity, input.contact || null, input.skills || null, createdAt);
  res.status(201).json({ team: camelizeRow(db.prepare('SELECT * FROM rescue_teams WHERE id = ?').get(id)) });
});

router.get('/shelters', (req, res) => {
  res.json({ shelters: camelizeRow(db.prepare('SELECT * FROM shelters ORDER BY name').all()) });
});

router.get('/requests-meta/filter-options', (req, res) => {
  res.json({ statuses: REQUEST_STATUSES, severities: SEVERITIES, types: EMERGENCY_TYPES });
});

/* --------------------------------------------------------------------------
   Analytics
   Aggregates come from server/services/analytics.js so the public analytics
   page and this console report the exact same figures from the same rows.
   -------------------------------------------------------------------------- */

router.get('/analytics', (req, res) => {
  const days = Math.min(60, Math.max(7, Number(req.query.days) || 14));
  const analytics = buildAnalytics({ days });
  const pendingRecommendations = db
    .prepare("SELECT COUNT(*) AS count FROM recommendations WHERE status = 'Proposed'")
    .get().count;
  const openBySeverity = db
    .prepare(
      `SELECT severity, COUNT(*) AS count, SUM(people_count) AS people
       FROM rescue_requests
       WHERE status IN ('Submitted','Verified','Clustered','Assigned','Rescue In Progress')
       GROUP BY severity`,
    )
    .all();
  const teamRows = db
    .prepare('SELECT id, name, team_code, status, capacity FROM rescue_teams ORDER BY name')
    .all();
  const missionsByTeam = db
    .prepare(
      `SELECT team_id, COUNT(*) AS missions,
              SUM(CASE WHEN status = 'Completed' THEN 1 ELSE 0 END) AS completed
       FROM rescue_missions GROUP BY team_id`,
    )
    .all();
  const missionMap = new Map(missionsByTeam.map((row) => [row.team_id, row]));
  const centerStock = db
    .prepare(
      `SELECT rc.id, rc.name, rc.center_code, COALESCE(SUM(r.quantity), 0) AS units,
              COUNT(r.id) AS lines
       FROM resource_centers rc LEFT JOIN resources r ON r.center_id = rc.id
       GROUP BY rc.id ORDER BY rc.name`,
    )
    .all();

  res.json({
    ...analytics,
    demoMode: db.prepare('SELECT COUNT(*) AS c FROM rescue_requests WHERE is_demo = 1').get().c > 0,
    pendingRecommendations,
    openBySeverity: camelizeRow(openBySeverity),
    teamUtilisation: camelizeRow(teamRows).map((team) => ({
      ...team,
      missions: missionMap.get(team.id)?.missions || 0,
      completedMissions: missionMap.get(team.id)?.completed || 0,
    })),
    centerStock: camelizeRow(centerStock),
    generatedAt: nowIso(),
  });
});

/* --------------------------------------------------------------------------
   Resource management
   Operators can add, edit and remove inventory lines, boats/ambulances, update
   team readiness and shelter occupancy. Every mutation persists to MongoDB
   through the global write middleware in server/index.js.
   -------------------------------------------------------------------------- */

const RESOURCE_CATEGORIES = ['medical', 'water', 'food', 'blankets', 'fuel', 'equipment'];
const VEHICLE_TYPES = ['Boat', 'Ambulance', 'Truck', 'Helicopter', 'Other'];
const TEAM_STATUS_VALUES = ['Available', 'Assigned', 'On Mission', 'Off Duty'];
const SHELTER_STATUS_VALUES = ['Open', 'Full', 'Closed'];

const resourceCreateSchema = z.object({
  centerId: z.string().min(1),
  name: z.string().trim().min(2).max(120),
  category: z.enum(RESOURCE_CATEGORIES),
  quantity: z.coerce.number().min(0).max(1000000),
  unit: z.string().trim().min(1).max(24),
  minThreshold: z.coerce.number().min(0).max(1000000).default(0),
});

const resourcePatchSchema = z.object({
  name: z.string().trim().min(2).max(120).optional(),
  category: z.enum(RESOURCE_CATEGORIES).optional(),
  quantity: z.coerce.number().min(0).max(1000000).optional(),
  unit: z.string().trim().min(1).max(24).optional(),
  minThreshold: z.coerce.number().min(0).max(1000000).optional(),
});

function resourceRow(id) {
  return camelizeRow(db.prepare('SELECT * FROM resources WHERE id = ?').get(id));
}

router.post('/resources', (req, res) => {
  const parsed = resourceCreateSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Enter a valid inventory line.' });
  const center = db.prepare('SELECT id FROM resource_centers WHERE id = ?').get(parsed.data.centerId);
  if (!center) return res.status(404).json({ error: 'Relief centre not found.' });
  const id = uid('res_');
  db.prepare(`
    INSERT INTO resources (id, center_id, name, category, quantity, unit, min_threshold, updated_at, is_demo)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0)
  `).run(
    id,
    parsed.data.centerId,
    parsed.data.name,
    parsed.data.category,
    parsed.data.quantity,
    parsed.data.unit,
    parsed.data.minThreshold,
    nowIso(),
  );
  res.status(201).json({ resource: resourceRow(id) });
});

router.patch('/resources/:id', (req, res) => {
  const existing = db.prepare('SELECT * FROM resources WHERE id = ?').get(req.params.id);
  if (!existing) return res.status(404).json({ error: 'Resource line not found.' });
  const parsed = resourcePatchSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Enter valid inventory values.' });
  const next = {
    name: parsed.data.name ?? existing.name,
    category: parsed.data.category ?? existing.category,
    quantity: parsed.data.quantity ?? existing.quantity,
    unit: parsed.data.unit ?? existing.unit,
    minThreshold: parsed.data.minThreshold ?? existing.min_threshold,
  };
  db.prepare(`
    UPDATE resources SET name = ?, category = ?, quantity = ?, unit = ?, min_threshold = ?, updated_at = ?
    WHERE id = ?
  `).run(next.name, next.category, next.quantity, next.unit, next.minThreshold, nowIso(), existing.id);
  res.json({ resource: resourceRow(existing.id) });
});

router.delete('/resources/:id', (req, res) => {
  const existing = db.prepare('SELECT * FROM resources WHERE id = ?').get(req.params.id);
  if (!existing) return res.status(404).json({ error: 'Resource line not found.' });
  const allocated = db
    .prepare('SELECT COUNT(*) AS count FROM resource_allocations WHERE resource_id = ?')
    .get(existing.id).count;
  if (allocated > 0) {
    return res
      .status(409)
      .json({ error: 'This line is referenced by past mission allocations and cannot be deleted.' });
  }
  db.prepare('DELETE FROM resources WHERE id = ?').run(existing.id);
  res.json({ ok: true });
});

const vehicleCreateSchema = z.object({
  teamId: z.string().min(1),
  name: z.string().trim().min(2).max(120),
  type: z.enum(VEHICLE_TYPES),
  registration: z.string().trim().max(40).optional().default(''),
  capacity: z.coerce.number().int().min(1).max(10000),
  status: z.enum(['Available', 'In Use', 'Maintenance']).default('Available'),
});

const vehiclePatchSchema = z.object({
  teamId: z.string().min(1).optional(),
  name: z.string().trim().min(2).max(120).optional(),
  type: z.enum(VEHICLE_TYPES).optional(),
  registration: z.string().trim().max(40).optional(),
  capacity: z.coerce.number().int().min(1).max(10000).optional(),
  status: z.enum(['Available', 'In Use', 'Maintenance']).optional(),
});

router.post('/vehicles', (req, res) => {
  const parsed = vehicleCreateSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Enter valid boat or vehicle details.' });
  const team = db.prepare('SELECT id FROM rescue_teams WHERE id = ?').get(parsed.data.teamId);
  if (!team) return res.status(404).json({ error: 'Rescue team not found.' });
  const id = uid('veh_');
  const code = uniqueCode(db, 'vehicles', 'vehicle_code', 'VH', 5);
  db.prepare(`
    INSERT INTO vehicles
      (id, vehicle_code, team_id, type, name, registration, capacity, status, created_at, is_demo)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0)
  `).run(
    id,
    code,
    parsed.data.teamId,
    parsed.data.type,
    parsed.data.name,
    parsed.data.registration || null,
    parsed.data.capacity,
    parsed.data.status,
    nowIso(),
  );
  res.status(201).json({
    vehicle: camelizeRow(db.prepare('SELECT * FROM vehicles WHERE id = ?').get(id)),
  });
});

router.patch('/vehicles/:id', (req, res) => {
  const existing = db.prepare('SELECT * FROM vehicles WHERE id = ?').get(req.params.id);
  if (!existing) return res.status(404).json({ error: 'Vehicle not found.' });
  const parsed = vehiclePatchSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Enter valid vehicle values.' });
  const next = {
    teamId: parsed.data.teamId ?? existing.team_id,
    name: parsed.data.name ?? existing.name,
    type: parsed.data.type ?? existing.type,
    registration: parsed.data.registration ?? existing.registration,
    capacity: parsed.data.capacity ?? existing.capacity,
    status: parsed.data.status ?? existing.status,
  };
  db.prepare(`
    UPDATE vehicles SET team_id = ?, name = ?, type = ?, registration = ?, capacity = ?, status = ?
    WHERE id = ?
  `).run(next.teamId, next.name, next.type, next.registration, next.capacity, next.status, existing.id);
  res.json({ vehicle: camelizeRow(db.prepare('SELECT * FROM vehicles WHERE id = ?').get(existing.id)) });
});

router.delete('/vehicles/:id', (req, res) => {
  const existing = db.prepare('SELECT * FROM vehicles WHERE id = ?').get(req.params.id);
  if (!existing) return res.status(404).json({ error: 'Vehicle not found.' });
  db.prepare('DELETE FROM vehicles WHERE id = ?').run(existing.id);
  res.json({ ok: true });
});

router.patch('/teams/:id', (req, res) => {
  const existing = db.prepare('SELECT * FROM rescue_teams WHERE id = ?').get(req.params.id);
  if (!existing) return res.status(404).json({ error: 'Rescue team not found.' });
  const parsed = z
    .object({
      status: z.enum(TEAM_STATUS_VALUES).optional(),
      capacity: z.coerce.number().int().min(1).max(10000).optional(),
      contact: z.string().trim().max(40).optional(),
      skills: z.string().trim().max(500).optional(),
    })
    .safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Enter valid team values.' });
  db.prepare('UPDATE rescue_teams SET status = ?, capacity = ?, contact = ?, skills = ? WHERE id = ?').run(
    parsed.data.status ?? existing.status,
    parsed.data.capacity ?? existing.capacity,
    parsed.data.contact ?? existing.contact,
    parsed.data.skills ?? existing.skills,
    existing.id,
  );
  res.json({ team: camelizeRow(db.prepare('SELECT * FROM rescue_teams WHERE id = ?').get(existing.id)) });
});

router.patch('/shelters/:id', (req, res) => {
  const existing = db.prepare('SELECT * FROM shelters WHERE id = ?').get(req.params.id);
  if (!existing) return res.status(404).json({ error: 'Shelter not found.' });
  const parsed = z
    .object({
      occupancy: z.coerce.number().int().min(0).max(1000000).optional(),
      capacity: z.coerce.number().int().min(1).max(1000000).optional(),
      status: z.enum(SHELTER_STATUS_VALUES).optional(),
    })
    .safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Enter valid shelter values.' });
  db.prepare('UPDATE shelters SET occupancy = ?, capacity = ?, status = ? WHERE id = ?').run(
    parsed.data.occupancy ?? existing.occupancy,
    parsed.data.capacity ?? existing.capacity,
    parsed.data.status ?? existing.status,
    existing.id,
  );
  res.json({ shelter: camelizeRow(db.prepare('SELECT * FROM shelters WHERE id = ?').get(existing.id)) });
});

module.exports = router;
