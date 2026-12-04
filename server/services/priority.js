const { db } = require('../db');
const {
  distanceKm,
  severityWeight,
  round,
  camelizeRow,
  requiredResourcesForTarget,
  nowIso,
} = require('../lib/common');

function nearestAvailableTeam(lat, lng) {
  const teams = db
    .prepare("SELECT * FROM rescue_teams WHERE status = 'Available'")
    .all();
  let best = null;
  for (const team of teams) {
    const km = distanceKm(lat, lng, team.base_lat, team.base_lng);
    if (!best || km < best.distanceKm) best = { team, distanceKm: round(km, 2) };
  }
  return best;
}

function scorePriority(requests, nearestDistanceKm = 25, now = Date.now()) {
  if (!requests.length) {
    return {
      score: 0,
      band: 'Low',
      breakdown: {
        severity: 0,
        criticalMass: 0,
        population: 0,
        medical: 0,
        vulnerability: 0,
        recency: 0,
        proximity: 0,
      },
    };
  }

  const totalPeople = requests.reduce((sum, r) => sum + r.people_count, 0);
  const avgSeverity =
    requests.reduce((sum, r) => sum + severityWeight(r.severity), 0) / requests.length;
  const maxSeverity = Math.max(...requests.map((r) => severityWeight(r.severity)));
  const criticalCount = requests.filter((r) => r.severity === 'Critical').length;
  const medicalCount = requests.filter((r) => r.emergency_type === 'Medical emergency').length;
  const vulnerableCount = requests.filter(
    (r) => r.needs_children || r.needs_elderly || r.needs_pregnant || r.needs_disability,
  ).length;
  const ages = requests.map((r) => Math.max(0, (now - new Date(r.created_at).getTime()) / 3600000));
  const avgAgeHours = ages.reduce((a, b) => a + b, 0) / ages.length;

  const breakdown = {
    severity: round((avgSeverity / 4) * 25, 2),
    criticalMass: round(Math.min(criticalCount / 5, 1) * 20, 2),
    population: round(Math.min(Math.log1p(totalPeople) / Math.log1p(120), 1) * 20, 2),
    medical: round(Math.min(medicalCount / 4, 1) * 10, 2),
    vulnerability: round(Math.min(vulnerableCount / requests.length, 1) * 5, 2),
    recency: round(Math.max(0, 1 - avgAgeHours / 24) * 10, 2),
    proximity: round(Math.max(0, 1 - nearestDistanceKm / 25) * 10, 2),
  };

  const score = round(Object.values(breakdown).reduce((sum, value) => sum + value, 0), 1);
  const band = score >= 80 ? 'Critical' : score >= 65 ? 'High' : score >= 45 ? 'Medium' : 'Low';
  return { score, band, breakdown };
}

function refreshClusterScore(clusterId) {
  const cluster = db.prepare('SELECT * FROM emergency_clusters WHERE id = ?').get(clusterId);
  if (!cluster) return null;
  const requests = db.prepare('SELECT * FROM rescue_requests WHERE cluster_id = ?').all(clusterId);
  const near = nearestAvailableTeam(cluster.center_lat, cluster.center_lng);
  const priority = scorePriority(requests, near?.distanceKm ?? 25);
  db.prepare('UPDATE emergency_clusters SET score = ?, updated_at = ? WHERE id = ?').run(
    priority.score,
    nowIso(),
    clusterId,
  );
  return priority;
}

function refreshAllClusterScores() {
  const clusters = db.prepare('SELECT id FROM emergency_clusters').all();
  for (const { id } of clusters) refreshClusterScore(id);
}

function clusterAssignedResources(clusterId) {
  const rows = db
    .prepare(
      `SELECT r.category, SUM(a.quantity) AS quantity
       FROM resource_allocations a
       JOIN resources r ON r.id = a.resource_id
       JOIN rescue_missions m ON m.id = a.mission_id
       WHERE m.cluster_id = ? AND m.status != 'Cancelled'
       GROUP BY r.category`,
    )
    .all(clusterId);
  return Object.fromEntries(rows.map((r) => [r.category, r.quantity || 0]));
}

function clusterDetail(clusterId) {
  const clusterRow = db.prepare('SELECT * FROM emergency_clusters WHERE id = ?').get(clusterId);
  if (!clusterRow) return null;
  const requests = db
    .prepare(
      `SELECT r.*,
              COALESCE(c.full_name, r.citizen_name) AS citizen_email_name,
              COALESCE(c.email, '') AS citizen_email,
              COALESCE(c.phone, r.contact_number) AS citizen_phone
       FROM rescue_requests r
       LEFT JOIN citizens c ON c.id = r.citizen_id
       WHERE r.cluster_id = ?
       ORDER BY
         CASE r.severity WHEN 'Critical' THEN 0 WHEN 'High' THEN 1 WHEN 'Medium' THEN 2 ELSE 3 END,
         r.created_at ASC`,
    )
    .all(clusterId);
  const missions = db
    .prepare(
      `SELECT m.*, t.name AS team_name, t.team_code, t.capacity AS team_capacity,
              v.name AS vehicle_name, v.vehicle_code
       FROM rescue_missions m
       JOIN rescue_teams t ON t.id = m.team_id
       LEFT JOIN vehicles v ON v.id = m.vehicle_id
       WHERE m.cluster_id = ?
       ORDER BY m.created_at DESC`,
    )
    .all(clusterId);
  const required = requiredResourcesForTarget(requests);
  const assigned = clusterAssignedResources(clusterId);
  const activeMissions = missions.filter((m) => m.status !== 'Completed' && m.status !== 'Cancelled');
  const boatsAssigned = db
    .prepare(
      `SELECT COUNT(*) AS count FROM rescue_missions m
       JOIN vehicles v ON v.id = m.vehicle_id
       WHERE m.cluster_id = ? AND v.type = 'Boat' AND m.status != 'Completed' AND m.status != 'Cancelled'`,
    )
    .get(clusterId).count;
  const personnelAssigned = activeMissions.reduce((sum, m) => sum + m.team_capacity, 0);
  const near = nearestAvailableTeam(clusterRow.center_lat, clusterRow.center_lng);
  const priority = scorePriority(requests, near?.distanceKm ?? 25);

  const unmet = {
    boats: Math.max(0, required.boats - boatsAssigned),
    personnel: Math.max(0, required.personnel - personnelAssigned),
    medicalKits: Math.max(0, required.medicalKits - (assigned.medical || 0)),
    waterPacks: Math.max(0, required.waterPacks - (assigned.water || 0)),
    foodPacks: Math.max(0, required.foodPacks - (assigned.food || 0)),
    blankets: Math.max(0, required.blankets - (assigned.blankets || 0)),
  };

  const resourceRows = db
    .prepare(
      `SELECT a.*, r.name AS resource_name, r.category, r.unit,
              m.mission_code, t.name AS team_name
       FROM resource_allocations a
       JOIN resources r ON r.id = a.resource_id
       JOIN rescue_missions m ON m.id = a.mission_id
       JOIN rescue_teams t ON t.id = m.team_id
       WHERE m.cluster_id = ?
       ORDER BY a.created_at DESC`,
    )
    .all(clusterId);

  return {
    cluster: {
      ...camelizeRow(clusterRow),
      score: priority.score,
      priorityBand: priority.band,
      scoreBreakdown: priority.breakdown,
      nearestTeam: near
        ? { id: near.team.id, name: near.team.name, distanceKm: near.distanceKm }
        : null,
      assignedResources: assigned,
      requiredResources: required,
      unmetResources: unmet,
      activeMissionCount: activeMissions.length,
    },
    requests: camelizeRow(requests),
    missions: camelizeRow(missions),
    allocations: camelizeRow(resourceRows),
  };
}

module.exports = {
  nearestAvailableTeam,
  scorePriority,
  refreshClusterScore,
  refreshAllClusterScores,
  clusterDetail,
};
