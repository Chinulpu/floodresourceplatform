const express = require('express');
const { z } = require('zod');
const { db } = require('../db');
const {
  REQUEST_STATUSES,
  SEVERITIES,
  EMERGENCY_TYPES,
  uid,
  nowIso,
  uniqueCode,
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

const router = express.Router();
router.use(requireOperator);

const requestSelect = `
  SELECT r.*, c.full_name AS citizen_full_name, c.email AS citizen_email, c.phone AS citizen_phone,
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
  JOIN citizens c ON c.id = r.citizen_id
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
  const sosPending = db
    .prepare("SELECT COUNT(*) AS count FROM rescue_requests WHERE priority = 'Urgent' AND status IN ('Submitted','Verified','Clustered')")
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
  const activeSosRequests = db
    .prepare(`${requestSelect}
      WHERE r.priority = 'Urgent' AND r.status IN ('Submitted','Verified','Clustered')
      ORDER BY r.created_at ASC LIMIT 5`)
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
      sosPending,
    },
    statusBreakdown: statusRows,
    severityBreakdown: severityRows,
    typeBreakdown: typeRows,
    trend,
    clusters: clusters.slice(0, 5),
    recentRequests: camelizeRow(recentRequests),
    activeSosRequests: camelizeRow(activeSosRequests),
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

router.get('/notifications', (req, res) => {
  const notifications = db.prepare(`
    SELECT n.*, r.request_code, r.location_label, r.status AS request_status
    FROM notifications n
    LEFT JOIN rescue_requests r ON r.id = n.request_id
    WHERE n.operator_id = ?
    ORDER BY n.created_at DESC
    LIMIT 40
  `).all(req.user.id);
  const unreadCount = db.prepare('SELECT COUNT(*) AS count FROM notifications WHERE operator_id = ? AND is_read = 0').get(req.user.id).count;
  res.json({ notifications: camelizeRow(notifications), unreadCount });
});

router.patch('/notifications/:id/read', (req, res) => {
  const result = db.prepare('UPDATE notifications SET is_read = 1 WHERE id = ? AND operator_id = ?').run(req.params.id, req.user.id);
  if (!result.changes) return res.status(404).json({ error: 'Notification not found.' });
  res.json({ ok: true });
});

router.post('/notifications/read-all', (req, res) => {
  db.prepare('UPDATE notifications SET is_read = 1 WHERE operator_id = ? AND is_read = 0').run(req.user.id);
  res.json({ ok: true });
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
    .prepare(`${requestSelect} ${where}
      ORDER BY
        CASE WHEN r.priority = 'Urgent' AND r.status NOT IN ('Rescued','Closed','Rejected') THEN 0
             WHEN r.status NOT IN ('Rescued','Closed','Rejected') THEN 1 ELSE 2 END,
        CASE WHEN r.priority = 'Urgent' AND r.status NOT IN ('Rescued','Closed','Rejected') THEN r.created_at END ASC,
        CASE WHEN r.priority != 'Urgent' OR r.status IN ('Rescued','Closed','Rejected') THEN r.created_at END DESC
      LIMIT ${max}`)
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

const createShelterSchema = z.object({
  name: z.string().trim().min(2).max(160),
  latitude: z.coerce.number().min(-90).max(90),
  longitude: z.coerce.number().min(-180).max(180),
  address: z.string().trim().min(3).max(300),
  capacity: z.coerce.number().int().min(1).max(1000000),
  occupancy: z.coerce.number().int().min(0).max(1000000).default(0),
  contact: z.string().trim().max(40).optional().default(''),
});

router.post('/shelters', (req, res) => {
  const parsed = createShelterSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: 'Enter a shelter name, address, valid coordinates, and capacity.' });
  }
  const input = parsed.data;
  if (input.occupancy > input.capacity) {
    return res.status(400).json({ error: 'Occupancy cannot exceed the shelter capacity.' });
  }

  const id = uid('shelter_');
  const shelterCode = uniqueCode(db, 'shelters', 'shelter_code', 'SH', 5);
  const createdAt = nowIso();
  db.prepare(`
    INSERT INTO shelters
      (id, shelter_code, name, latitude, longitude, address, capacity, occupancy, status, contact, created_at, is_demo)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'Open', ?, ?, 0)
  `).run(
    id,
    shelterCode,
    input.name,
    input.latitude,
    input.longitude,
    input.address,
    input.capacity,
    input.occupancy,
    input.contact || null,
    createdAt,
  );
  res.status(201).json({ shelter: camelizeRow(db.prepare('SELECT * FROM shelters WHERE id = ?').get(id)) });
});

const updateShelterSchema = z.object({
  occupancy: z.coerce.number().int().min(0).max(1000000),
});

router.patch('/shelters/:id', (req, res) => {
  const parsed = updateShelterSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Enter a valid non-negative occupancy.' });
  const shelter = db.prepare('SELECT * FROM shelters WHERE id = ?').get(req.params.id);
  if (!shelter) return res.status(404).json({ error: 'Shelter not found.' });
  if (parsed.data.occupancy > shelter.capacity) {
    return res.status(400).json({ error: 'Occupancy cannot exceed the shelter capacity.' });
  }
  db.prepare('UPDATE shelters SET occupancy = ? WHERE id = ?').run(parsed.data.occupancy, shelter.id);
  res.json({ shelter: camelizeRow(db.prepare('SELECT * FROM shelters WHERE id = ?').get(shelter.id)) });
});

router.get('/requests-meta/filter-options', (req, res) => {
  res.json({ statuses: REQUEST_STATUSES, severities: SEVERITIES, types: EMERGENCY_TYPES });
});

module.exports = router;
