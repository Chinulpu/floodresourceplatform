// Analytics aggregation for the public analytics page and the operator console.
// Every number here is derived from database rows at request time — no random
// or hardcoded chart values are used anywhere in the application.
const { db } = require('../db');

// The product speaks in five operational stages. The database keeps the finer
// grained canonical statuses (which the clustering/optimizer workflow needs),
// so this map is the single place where they are collapsed for reporting.
const STAGE_BY_STATUS = {
  Submitted: 'Pending',
  Verified: 'Verified',
  Clustered: 'Verified',
  Assigned: 'Assigned',
  'Rescue In Progress': 'In Progress',
  Rescued: 'Resolved',
  Closed: 'Resolved',
  Rejected: 'Rejected',
};

const STAGES = ['Pending', 'Verified', 'Assigned', 'In Progress', 'Resolved'];

function stageFor(status) {
  return STAGE_BY_STATUS[status] || 'Pending';
}

function dayKey(iso) {
  return String(iso || '').slice(0, 10);
}

function lastDays(count) {
  const days = [];
  const today = new Date();
  for (let i = count - 1; i >= 0; i -= 1) {
    const date = new Date(today);
    date.setDate(today.getDate() - i);
    days.push(date.toISOString().slice(0, 10));
  }
  return days;
}

/**
 * Average time from citizen submission to the first Assigned / In Progress
 * status change, in minutes. Requests that were never assigned are excluded,
 * so the figure measures actual dispatch responsiveness rather than the age
 * of the whole queue.
 */
function averageResponseMinutes(history) {
  const submittedAt = new Map();
  const assignedAt = new Map();
  for (const row of history) {
    const at = new Date(row.created_at).getTime();
    if (Number.isNaN(at)) continue;
    if (row.status === 'Submitted' && !submittedAt.has(row.request_id)) {
      submittedAt.set(row.request_id, at);
    }
    if (
      ['Assigned', 'Rescue In Progress', 'Rescued', 'Closed'].includes(row.status) &&
      !assignedAt.has(row.request_id)
    ) {
      assignedAt.set(row.request_id, at);
    }
  }
  const durations = [];
  for (const [requestId, start] of submittedAt.entries()) {
    const end = assignedAt.get(requestId);
    if (end != null && end >= start) durations.push((end - start) / 60000);
  }
  if (!durations.length) return null;
  return Math.round(durations.reduce((sum, value) => sum + value, 0) / durations.length);
}

function buildAnalytics({ days = 14 } = {}) {
  const requests = db
    .prepare(
      `SELECT status, severity, emergency_type, people_count, created_at, priority
       FROM rescue_requests`,
    )
    .all();
  const clusters = db
    .prepare(
      `SELECT cluster_code, name, request_count, total_people, critical_count, score,
              center_lat, center_lng
       FROM emergency_clusters ORDER BY score DESC`,
    )
    .all();
  const history = db
    .prepare('SELECT request_id, status, created_at FROM request_status_history ORDER BY created_at ASC')
    .all();
  const teams = db.prepare('SELECT id, name, capacity, status FROM rescue_teams ORDER BY name').all();
  const missions = db
    .prepare('SELECT status, people_rescued, target_people FROM rescue_missions')
    .all();
  const resources = db
    .prepare(
      `SELECT category, SUM(quantity) AS quantity, COUNT(*) AS lines,
              SUM(CASE WHEN quantity <= min_threshold THEN 1 ELSE 0 END) AS low_lines
       FROM resources GROUP BY category ORDER BY category`,
    )
    .all();
  const shelters = db.prepare('SELECT capacity, occupancy, status FROM shelters').all();

  const stageCounts = Object.fromEntries(STAGES.map((stage) => [stage, 0]));
  const statusCounts = {};
  const severityCounts = Object.fromEntries(
    ['Critical', 'High', 'Medium', 'Low'].map((severity) => [severity, { count: 0, people: 0 }]),
  );
  const typeCounts = {};
  let peopleAffected = 0;

  for (const request of requests) {
    const stage = stageFor(request.status);
    stageCounts[stage] = (stageCounts[stage] || 0) + 1;
    statusCounts[request.status] = (statusCounts[request.status] || 0) + 1;
    peopleAffected += Number(request.people_count) || 0;
    const severity = severityCounts[request.severity] || { count: 0, people: 0 };
    severity.count += 1;
    severity.people += Number(request.people_count) || 0;
    severityCounts[request.severity] = severity;
    typeCounts[request.emergency_type] = (typeCounts[request.emergency_type] || 0) + 1;
  }

  const dayList = lastDays(days);
  const perDay = new Map(dayList.map((day) => [day, 0]));
  for (const request of requests) {
    const key = dayKey(request.created_at);
    if (perDay.has(key)) perDay.set(key, perDay.get(key) + 1);
  }

  const availableTeams = teams.filter((team) => team.status === 'Available').length;
  const deployedTeams = teams.filter((team) =>
    ['Assigned', 'On Mission'].includes(team.status),
  ).length;
  const totalTeamCapacity = teams.reduce((sum, team) => sum + (Number(team.capacity) || 0), 0);
  const peopleRescued = missions.reduce((sum, mission) => sum + (Number(mission.people_rescued) || 0), 0);
  const activeMissions = missions.filter(
    (mission) => !['Completed', 'Cancelled'].includes(mission.status),
  ).length;
  const completedMissions = missions.filter((mission) => mission.status === 'Completed').length;
  const shelterCapacity = shelters.reduce((sum, row) => sum + (Number(row.capacity) || 0), 0);
  const shelterOccupancy = shelters.reduce((sum, row) => sum + (Number(row.occupancy) || 0), 0);
  const resourceUnits = resources.reduce((sum, row) => sum + (Number(row.quantity) || 0), 0);
  const resourceLines = resources.reduce((sum, row) => sum + (Number(row.lines) || 0), 0);

  const responseMinutes = averageResponseMinutes(history);
  const openCount = requests.filter((request) =>
    ['Submitted', 'Verified', 'Clustered', 'Assigned', 'Rescue In Progress'].includes(request.status),
  ).length;

  return {
    generatedAt: new Date().toISOString(),
    windowDays: days,
    stats: {
      totalRequests: requests.length,
      pendingRequests: stageCounts.Pending || 0,
      verifiedRequests: stageCounts.Verified || 0,
      assignedRequests: stageCounts.Assigned || 0,
      inProgressRequests: stageCounts['In Progress'] || 0,
      resolvedRequests: stageCounts.Resolved || 0,
      rejectedRequests: stageCounts.Rejected || 0,
      openRequests: openCount,
      peopleAffected,
      peopleRescued,
      availableTeams,
      totalTeams: teams.length,
      deployedTeams,
      teamCapacity: totalTeamCapacity,
      teamUtilization: teams.length ? Math.round((deployedTeams / teams.length) * 100) : 0,
      activeMissions,
      completedMissions,
      clusters: clusters.length,
      availableResources: resourceUnits,
      resourceLines,
      lowStockLines: resources.reduce((sum, row) => sum + (Number(row.low_lines) || 0), 0),
      shelterCapacity,
      shelterOccupancy,
      openShelters: shelters.filter((shelter) => shelter.status === 'Open').length,
      avgResponseMinutes: responseMinutes,
    },
    stageDistribution: STAGES.map((stage) => ({ stage, count: stageCounts[stage] || 0 })),
    statusDistribution: Object.entries(statusCounts).map(([status, count]) => ({ status, count })),
    priorityDistribution: ['Critical', 'High', 'Medium', 'Low'].map((severity) => ({
      severity,
      count: severityCounts[severity]?.count || 0,
      people: severityCounts[severity]?.people || 0,
    })),
    typeDistribution: Object.entries(typeCounts)
      .map(([type, count]) => ({ type, count }))
      .sort((a, b) => b.count - a.count),
    demandOverTime: dayList.map((date) => ({ date, requests: perDay.get(date) || 0 })),
    clusterDemand: clusters.map((cluster) => ({
      id: cluster.cluster_code,
      name: cluster.name,
      requestCount: cluster.request_count,
      people: cluster.total_people,
      critical: cluster.critical_count,
      score: Math.round((Number(cluster.score) || 0) * 10) / 10,
      latitude: cluster.center_lat,
      longitude: cluster.center_lng,
    })),
    resourceByCategory: resources.map((row) => ({
      category: row.category,
      quantity: Number(row.quantity) || 0,
      lines: Number(row.lines) || 0,
      lowStockLines: Number(row.low_lines) || 0,
    })),
    missionBreakdown: Object.entries(
      missions.reduce((acc, mission) => {
        acc[mission.status] = (acc[mission.status] || 0) + 1;
        return acc;
      }, {}),
    ).map(([status, count]) => ({ status, count })),
  };
}

module.exports = { buildAnalytics, stageFor, STAGES, STAGE_BY_STATUS };
