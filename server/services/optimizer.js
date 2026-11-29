const { db } = require('../db');
const {
  distanceKm,
  round,
  uid,
  uniqueCode,
  nowIso,
  camelizeRow,
  requiredResourcesForTarget,
  safeJson,
  likelyNeedsBoat,
} = require('../lib/common');
const { scorePriority, nearestAvailableTeam, refreshClusterScore } = require('./priority');
const { notifyRequests, notifyOperatorActivity } = require('../lib/notifications');

const RESOURCE_DEMAND = {
  medical: (req) => req.medicalKits,
  water: (req) => req.waterPacks,
  food: (req) => req.foodPacks,
  blankets: (req) => req.blankets,
};

function resourceStock(centerId, virtualDeductions = {}) {
  const rows = db.prepare('SELECT * FROM resources WHERE center_id = ?').all(centerId);
  return Object.fromEntries(
    rows.map((r) => [
      r.category,
      { ...r, quantity: Math.max(0, r.quantity - (virtualDeductions[r.id] || 0)) },
    ]),
  );
}

function chooseCenter(centerLat, centerLng, demand, virtualDeductions = {}) {
  const centers = db.prepare("SELECT * FROM resource_centers WHERE status = 'Operational'").all();
  const candidates = centers
    .map((center) => {
      const stock = resourceStock(center.id, virtualDeductions);
      const allocations = [];
      const unmet = [];
      let coverage = 0;
      let totalCategories = 0;
      for (const [category, required] of Object.entries(demand)) {
        if (required <= 0) continue;
        totalCategories += 1;
        const resource = stock[category];
        const available = resource ? resource.quantity : 0;
        const take = Math.min(required, available);
        if (take > 0) {
          allocations.push({
            resourceId: resource.id,
            name: resource.name,
            category,
            unit: resource.unit,
            quantity: take,
            requestedQuantity: required,
            centerId: center.id,
            centerName: center.name,
          });
        }
        coverage += required > 0 ? take / required : 0;
        if (take < required) {
          unmet.push({
            type: 'resource',
            label: resource?.name || category,
            category,
            required,
            available: take,
            shortage: required - take,
          });
        }
      }
      return {
        center,
        allocations,
        unmet,
        coverage: totalCategories ? coverage / totalCategories : 1,
        distanceKm: distanceKm(centerLat, centerLng, center.latitude, center.longitude),
      };
    })
    .sort((a, b) => b.coverage - a.coverage || a.distanceKm - b.distanceKm);
  return candidates[0] || { center: null, allocations: [], unmet: [], coverage: 0, distanceKm: 0 };
}

function chooseTeam(requests, center, totalPeople, reservedTeamIds = new Set()) {
  const allTeams = db
    .prepare("SELECT * FROM rescue_teams WHERE status = 'Available'")
    .all()
    .filter((team) => !reservedTeamIds.has(team.id));
  const capableTeams = allTeams.filter((team) => team.capacity >= totalPeople);
  const teams = capableTeams.length ? capableTeams : allTeams;
  const medicalCount = requests.filter((r) => r.emergency_type === 'Medical emergency').length;
  const needsMedical = medicalCount > 0 || requests.some((r) => r.severity === 'Critical');
  const needsBoat = likelyNeedsBoat(requests);

  const scored = teams
    .map((team) => {
      const km = distanceKm(center.lat, center.lng, team.base_lat, team.base_lng);
      const skills = String(team.skills || '').toLowerCase();
      let score = Math.max(0, 30 - km * 2);
      if (team.capacity >= totalPeople) score += 25;
      else score -= Math.min(30, (totalPeople - team.capacity) / 2);
      if (needsMedical && skills.includes('medical')) score += 18;
      if (needsBoat && /water|boat|swift/.test(skills)) score += 12;
      if (team.capacity > totalPeople * 2.5) score -= 3;
      return { team, distanceKm: round(km, 2), fitScore: round(score, 1), capacityGap: Math.max(0, totalPeople - team.capacity) };
    })
    .sort((a, b) => b.fitScore - a.fitScore);
  return scored[0] || null;
}

function chooseVehicle(team, requests, reservedVehicleIds = new Set()) {
  if (!team) return null;
  const needsBoat = likelyNeedsBoat(requests);
  const medical = requests.some((r) => r.emergency_type === 'Medical emergency');
  let vehicles = db
    .prepare("SELECT * FROM vehicles WHERE status = 'Available'")
    .all()
    .filter((v) => !reservedVehicleIds.has(v.id));
  const teamVehicles = vehicles.filter((v) => v.team_id === team.id);
  if (teamVehicles.length) vehicles = teamVehicles;
  vehicles = vehicles.sort((a, b) => {
    const priority = (v) => {
      if (needsBoat && v.type === 'Boat') return 0;
      if (medical && v.type === 'Ambulance') return 1;
      if (v.type === 'Truck') return 2;
      if (v.type === 'Boat') return 3;
      return 4;
    };
    return priority(a) - priority(b) || b.capacity - a.capacity;
  });
  return vehicles[0] || null;
}

function targetRequests(target) {
  if (target.type === 'cluster') {
    return db
      .prepare(
        `SELECT r.* FROM rescue_requests r
         JOIN emergency_clusters c ON c.id = r.cluster_id
         WHERE r.cluster_id = ? AND r.status IN ('Submitted','Verified','Clustered')
         ORDER BY r.created_at`,
      )
      .all(target.id);
  }
  const request = db
    .prepare("SELECT * FROM rescue_requests WHERE id = ? AND status IN ('Submitted','Verified','Clustered')")
    .get(target.id);
  return request ? [request] : [];
}

function hasActiveMission(target) {
  if (target.type === 'cluster') {
    return Boolean(
      db
        .prepare(
          `SELECT 1 FROM rescue_missions WHERE cluster_id = ?
           AND status NOT IN ('Completed','Cancelled') LIMIT 1`,
        )
        .get(target.id),
    );
  }
  return Boolean(
    db
      .prepare(
        `SELECT 1 FROM mission_requests mr
         JOIN rescue_missions m ON m.id = mr.mission_id
         WHERE mr.request_id = ? AND m.status NOT IN ('Completed','Cancelled') LIMIT 1`,
      )
      .get(target.id),
  );
}

function buildRecommendation(target, rank, reserved = {}) {
  const reservedTeamIds = reserved.teamIds || new Set();
  const reservedVehicleIds = reserved.vehicleIds || new Set();
  const virtualStock = reserved.virtualStock || {};
  const requests = targetRequests(target);
  if (!requests.length || hasActiveMission(target)) return null;
  const totalPeople = requests.reduce((sum, r) => sum + r.people_count, 0);
  const center = {
    lat: requests.reduce((sum, r) => sum + r.latitude, 0) / requests.length,
    lng: requests.reduce((sum, r) => sum + r.longitude, 0) / requests.length,
  };
  const teamMatch = chooseTeam(requests, center, totalPeople, reservedTeamIds);
  const team = teamMatch?.team || null;
  const vehicle = chooseVehicle(team, requests, reservedVehicleIds);
  const required = requiredResourcesForTarget(requests);
  const demand = Object.fromEntries(
    Object.entries(RESOURCE_DEMAND).map(([category, fn]) => [category, fn(required)]),
  );
  const supply = chooseCenter(center.lat, center.lng, demand, virtualStock);
  const near = nearestAvailableTeam(center.lat, center.lng);
  const priority = scorePriority(requests, near?.distanceKm ?? 25);
  const unmet = [...supply.unmet];

  if (!team) {
    unmet.push({ type: 'team', label: 'Available rescue team', required: 1, available: 0, shortage: 1 });
  } else if (team.capacity < totalPeople) {
    unmet.push({
      type: 'capacity',
      label: 'Team capacity',
      required: totalPeople,
      available: team.capacity,
      shortage: totalPeople - team.capacity,
    });
  }
  if (!vehicle) {
    unmet.push({ type: 'vehicle', label: 'Rescue vehicle', required: 1, available: 0, shortage: 1 });
  }

  const critical = requests.filter((r) => r.severity === 'Critical').length;
  const medical = requests.filter((r) => r.emergency_type === 'Medical emergency').length;
  const sosCount = requests.filter((r) => r.priority === 'Urgent').length;
  const vulnerable = required.vulnerableRequests;
  const parts = [
    `Priority score ${priority.score}/100 (${priority.band}). ${requests.length} request${requests.length > 1 ? 's' : ''} affecting ${totalPeople} people, including ${critical} critical and ${medical} medical emergenc${medical === 1 ? 'y' : 'ies'}.`,
  ];
  if (sosCount) parts.push(`SOS fast track: ${sosCount} urgent SOS request${sosCount === 1 ? '' : 's'} in this target; this proposal is ranked ahead of non-SOS demand for operator review.`);
  if (team) {
    parts.push(
      `${team.name} is the best available fit at ${teamMatch.distanceKm} km, with capacity for ${team.capacity} people${team.capacity >= totalPeople ? '' : ' (capacity shortfall)'}.`,
    );
  } else {
    parts.push('No rescue team is currently available; this recommendation cannot be approved until capacity is freed.');
  }
  if (vehicle) {
    parts.push(`${vehicle.name} (${vehicle.type}, ${vehicle.capacity}-person capacity) is reserved for the mission.`);
  }
  parts.push(
    supply.center
      ? `${supply.allocations.length} resource lines will be drawn from ${supply.center.name}, ${supply.distanceKm.toFixed(1)} km from the demand centre.`
      : 'No operational resource centre is available.',
  );
  if (vulnerable) parts.push(`${vulnerable} request${vulnerable > 1 ? 's' : ''} involve children, elderly, pregnant or disabled people.`);

  const allocations = supply.allocations.map((a) => ({
    resourceId: a.resourceId,
    name: a.name,
    category: a.category,
    unit: a.unit,
    quantity: a.quantity,
    requestedQuantity: a.requestedQuantity,
    centerId: a.centerId,
    centerName: a.centerName,
  }));

  const canApprove =
    Boolean(team) &&
    team.capacity >= totalPeople &&
    Boolean(vehicle) &&
    !unmet.some((u) => u.type === 'resource' && u.available === 0);

  return {
    targetType: target.type,
    targetId: target.id,
    clusterId: target.type === 'cluster' ? target.id : null,
    requestId: target.type === 'request' ? target.id : null,
    rank,
    score: priority.score,
    band: priority.band,
    scoreBreakdown: priority.breakdown,
    recommendedTeamId: team?.id || null,
    recommendedVehicleId: vehicle?.id || null,
    resourceCenterId: supply.center?.id || null,
    predictedPeople: totalPeople,
    rationale: parts.join(' '),
    allocations,
    unmet,
    canApprove,
    requestCount: requests.length,
    sosCount,
    criticalCount: critical,
    medicalCount: medical,
    team: team ? camelizeRow(team) : null,
    vehicle: vehicle ? camelizeRow(vehicle) : null,
    center: supply.center ? camelizeRow(supply.center) : null,
    targetLabel:
      target.type === 'cluster'
        ? db.prepare('SELECT cluster_code AS code, name FROM emergency_clusters WHERE id = ?').get(target.id)
        : db.prepare('SELECT request_code AS code, location_label AS name FROM rescue_requests WHERE id = ?').get(target.id),
  };
}

function generateRecommendations() {
  const clusters = db
    .prepare(
      `SELECT c.id FROM emergency_clusters c
       WHERE EXISTS (
         SELECT 1 FROM rescue_requests r
         WHERE r.cluster_id = c.id AND r.status IN ('Submitted','Verified','Clustered')
       )`,
    )
    .all()
    .map((r) => ({ type: 'cluster', id: r.id }));
  const isolated = db
    .prepare(
      `SELECT id FROM rescue_requests
       WHERE cluster_id IS NULL AND status IN ('Verified','Submitted')`,
    )
    .all()
    .map((r) => ({ type: 'request', id: r.id }));

  const targets = [...clusters, ...isolated];
  const prelim = targets.map((target) => buildRecommendation(target, 0)).filter(Boolean);
  prelim.sort(
    (a, b) =>
      Number(b.sosCount > 0) - Number(a.sosCount > 0) ||
      b.sosCount - a.sosCount ||
      b.score - a.score ||
      b.criticalCount - a.criticalCount ||
      b.predictedPeople - a.predictedPeople,
  );

  // Reserve distinct teams, vehicles and projected stock across the ranked plan so
  // the operator does not receive competing recommendations for the same resource.
  const reserved = { teamIds: new Set(), vehicleIds: new Set(), virtualStock: {} };
  const built = prelim.map((item, index) => {
    const target = { type: item.targetType, id: item.targetId };
    const recommendation = buildRecommendation(target, index + 1, reserved);
    if (!recommendation) return null;
    if (recommendation.recommendedTeamId) reserved.teamIds.add(recommendation.recommendedTeamId);
    if (recommendation.recommendedVehicleId) reserved.vehicleIds.add(recommendation.recommendedVehicleId);
    for (const allocation of recommendation.allocations) {
      reserved.virtualStock[allocation.resourceId] =
        (reserved.virtualStock[allocation.resourceId] || 0) + allocation.quantity;
    }
    return recommendation;
  }).filter(Boolean);

  const transaction = db.transaction(() => {
    db.prepare("DELETE FROM recommendations WHERE status = 'Proposed'").run();
    const insert = db.prepare(`
      INSERT INTO recommendations
        (id, target_type, target_id, cluster_id, request_id, rank, score, recommended_team_id,
         recommended_vehicle_id, resource_center_id, predicted_people, rationale, allocations_json,
         unmet_json, status, created_at, is_demo)
      VALUES (@id, @targetType, @targetId, @clusterId, @requestId, @rank, @score, @recommendedTeamId,
              @recommendedVehicleId, @resourceCenterId, @predictedPeople, @rationale, @allocationsJson,
              @unmetJson, 'Proposed', @createdAt, 0)
    `);
    for (const rec of built) {
      insert.run({
        id: uid('rec_'),
        targetType: rec.targetType,
        targetId: rec.targetId,
        clusterId: rec.clusterId,
        requestId: rec.requestId,
        rank: rec.rank,
        score: rec.score,
        recommendedTeamId: rec.recommendedTeamId,
        recommendedVehicleId: rec.recommendedVehicleId,
        resourceCenterId: rec.resourceCenterId,
        predictedPeople: rec.predictedPeople,
        rationale: rec.rationale,
        allocationsJson: JSON.stringify(rec.allocations),
        unmetJson: JSON.stringify(rec.unmet),
        createdAt: nowIso(),
      });
    }
  });
  transaction();
  return listRecommendations();
}

function hydrateRecommendation(row) {
  if (!row) return null;
  const unmet = safeJson(row.unmet_json);
  const allocations = safeJson(row.allocations_json);
  const canApprove =
    Boolean(row.recommended_team_id) &&
    row.team_status === 'Available' &&
    Number(row.team_capacity) >= Number(row.predicted_people) &&
    (row.recommended_vehicle_id ? row.vehicle_status === 'Available' : true) &&
    !unmet.some((item) => item.type === 'resource' && !item.available);
  return {
    ...camelizeRow(row),
    allocations,
    unmet,
    canApprove,
    teamName: row.team_name,
    teamCapacity: row.team_capacity,
    teamStatus: row.team_status,
    vehicleName: row.vehicle_name,
    vehicleType: row.vehicle_type,
    vehicleStatus: row.vehicle_status,
    centerName: row.center_name,
    clusterCode: row.cluster_code,
    clusterName: row.cluster_name,
    requestCode: row.request_code,
    requestLocation: row.request_location,
  };
}

function listRecommendations() {
  const rows = db
    .prepare(
      `SELECT rec.*, t.name AS team_name, t.capacity AS team_capacity, t.status AS team_status,
              v.name AS vehicle_name, v.type AS vehicle_type, v.status AS vehicle_status,
              rc.name AS center_name, c.cluster_code, c.name AS cluster_name,
              r.request_code, r.location_label AS request_location,
              CASE
                WHEN rec.target_type = 'cluster' THEN (
                  SELECT COUNT(*) FROM rescue_requests sr
                  WHERE sr.cluster_id = rec.cluster_id AND sr.priority = 'Urgent'
                    AND sr.status IN ('Submitted','Verified','Clustered')
                )
                WHEN r.priority = 'Urgent' AND r.status IN ('Submitted','Verified','Clustered') THEN 1
                ELSE 0
              END AS sos_count
       FROM recommendations rec
       LEFT JOIN rescue_teams t ON t.id = rec.recommended_team_id
       LEFT JOIN vehicles v ON v.id = rec.recommended_vehicle_id
       LEFT JOIN resource_centers rc ON rc.id = rec.resource_center_id
       LEFT JOIN emergency_clusters c ON c.id = rec.cluster_id
       LEFT JOIN rescue_requests r ON r.id = rec.request_id
       WHERE rec.status = 'Proposed'
       ORDER BY rec.rank ASC`,
    )
    .all();
  return rows.map(hydrateRecommendation);
}

function approveRecommendation(id, operatorName) {
  const recRow = db.prepare('SELECT * FROM recommendations WHERE id = ?').get(id);
  if (!recRow) {
    const error = new Error('Recommendation not found.');
    error.status = 404;
    throw error;
  }
  if (recRow.status !== 'Proposed') {
    const error = new Error('This recommendation has already been decided.');
    error.status = 409;
    throw error;
  }
  const target = { type: recRow.target_type, id: recRow.target_id };
  if (hasActiveMission(target)) {
    const error = new Error('This demand already has an active rescue mission.');
    error.status = 409;
    throw error;
  }
  const requests = targetRequests(target);
  if (!requests.length) {
    const error = new Error('The target demand is no longer open or eligible.');
    error.status = 409;
    throw error;
  }
  const team = recRow.recommended_team_id
    ? db.prepare('SELECT * FROM rescue_teams WHERE id = ?').get(recRow.recommended_team_id)
    : null;
  if (!team || team.status !== 'Available') {
    const error = new Error('The recommended rescue team is no longer available.');
    error.status = 409;
    throw error;
  }
  const totalPeople = requests.reduce((sum, r) => sum + r.people_count, 0);
  if (team.capacity < totalPeople) {
    const error = new Error(
      `Team capacity validation failed: ${team.name} can handle ${team.capacity} people but ${totalPeople} require rescue.`,
    );
    error.status = 409;
    throw error;
  }
  let vehicle = null;
  if (recRow.recommended_vehicle_id) {
    vehicle = db.prepare('SELECT * FROM vehicles WHERE id = ?').get(recRow.recommended_vehicle_id);
    if (!vehicle || vehicle.status !== 'Available') {
      const error = new Error('The recommended vehicle is no longer available.');
      error.status = 409;
      throw error;
    }
  }
  const allocations = safeJson(recRow.allocations_json);
  const shortages = [];
  for (const allocation of allocations) {
    const resource = db.prepare('SELECT * FROM resources WHERE id = ?').get(allocation.resourceId);
    if (!resource || resource.quantity < allocation.quantity) {
      shortages.push({
        name: allocation.name,
        required: allocation.quantity,
        available: resource?.quantity || 0,
      });
    }
  }
  if (shortages.length) {
    const error = new Error('Resource stock validation failed. Refresh recommendations and try again.');
    error.status = 409;
    error.shortages = shortages;
    throw error;
  }

  const missionId = uid('mis_');
  const missionCode = uniqueCode(db, 'rescue_missions', 'mission_code', 'MSN', 5);
  const createdAt = nowIso();

  const transaction = db.transaction(() => {
    db.prepare(`
      INSERT INTO rescue_missions
        (id, mission_code, cluster_id, team_id, vehicle_id, recommendation_id, status, notes,
         target_people, people_rescued, created_by, created_at, updated_at, is_demo)
      VALUES (?, ?, ?, ?, ?, ?, 'Approved', ?, ?, 0, ?, ?, ?, 0)
    `).run(
      missionId,
      missionCode,
      recRow.cluster_id,
      team.id,
      vehicle?.id || null,
      recRow.id,
      `Approved from optimization recommendation #${recRow.rank}. ${recRow.rationale}`,
      totalPeople,
      operatorName,
      createdAt,
      createdAt,
    );
    const insertMR = db.prepare('INSERT INTO mission_requests (mission_id, request_id) VALUES (?, ?)');
    const updateRequest = db.prepare(
      "UPDATE rescue_requests SET status = 'Assigned', updated_at = ? WHERE id = ?",
    );
    const history = db.prepare(`
      INSERT INTO request_status_history
        (id, request_id, status, note, changed_by_type, changed_by, created_at, is_demo)
      VALUES (?, ?, 'Assigned', ?, 'Operator', ?, ?, 0)
    `);
    for (const request of requests) {
      insertMR.run(missionId, request.id);
      updateRequest.run(createdAt, request.id);
      history.run(
        uid('hist_'),
        request.id,
        `${team.name} assigned via mission ${missionCode} (operator-approved optimization).`,
        operatorName,
        createdAt,
      );
    }
    db.prepare("UPDATE rescue_teams SET status = 'Assigned' WHERE id = ?").run(team.id);
    if (vehicle) db.prepare("UPDATE vehicles SET status = 'In Use' WHERE id = ?").run(vehicle.id);
    const insertAllocation = db.prepare(`
      INSERT INTO resource_allocations
        (id, mission_id, resource_id, quantity, status, created_at, is_demo)
      VALUES (?, ?, ?, ?, 'Allocated', ?, 0)
    `);
    const decrement = db.prepare('UPDATE resources SET quantity = quantity - ?, updated_at = ? WHERE id = ?');
    for (const allocation of allocations) {
      insertAllocation.run(uid('alloc_'), missionId, allocation.resourceId, allocation.quantity, createdAt);
      decrement.run(allocation.quantity, createdAt, allocation.resourceId);
    }
    db.prepare("UPDATE recommendations SET status = 'Approved', decided_by = ?, decided_at = ? WHERE id = ?").run(
      operatorName,
      createdAt,
      id,
    );
    if (recRow.cluster_id) refreshClusterScore(recRow.cluster_id);
  });
  transaction();

  notifyRequests(
    requests.map((r) => r.id),
    {
      title: 'Rescue team assigned',
      message: `${team.name} has been assigned to your rescue request. Mission ${missionCode} is now active.`,
      missionId,
    },
  );
  notifyOperatorActivity({ type: 'mission_assigned', missionId, missionCode, team: team.name });

  return getMissionDetail(missionId);
}

function rejectRecommendation(id, operatorName, reason) {
  const rec = db.prepare('SELECT * FROM recommendations WHERE id = ?').get(id);
  if (!rec) {
    const error = new Error('Recommendation not found.');
    error.status = 404;
    throw error;
  }
  if (rec.status !== 'Proposed') {
    const error = new Error('This recommendation has already been decided.');
    error.status = 409;
    throw error;
  }
  db.prepare(`
    UPDATE recommendations
    SET status = 'Rejected', decided_by = ?, decided_at = ?, rejection_reason = ?
    WHERE id = ?
  `).run(operatorName, nowIso(), String(reason || 'Rejected by operator').slice(0, 500), id);
  return { ok: true };
}

function getMissionDetail(missionId) {
  const mission = db
    .prepare(
      `SELECT m.*, t.name AS team_name, t.team_code, t.capacity AS team_capacity,
              t.contact AS team_contact, t.status AS team_status,
              v.name AS vehicle_name, v.vehicle_code, v.type AS vehicle_type, v.registration,
              c.cluster_code, c.name AS cluster_name
       FROM rescue_missions m
       JOIN rescue_teams t ON t.id = m.team_id
       LEFT JOIN vehicles v ON v.id = m.vehicle_id
       LEFT JOIN emergency_clusters c ON c.id = m.cluster_id
       WHERE m.id = ?`,
    )
    .get(missionId);
  if (!mission) return null;
  const requests = db
    .prepare(
      `SELECT r.* FROM rescue_requests r
       JOIN mission_requests mr ON mr.request_id = r.id
       WHERE mr.mission_id = ?
       ORDER BY CASE r.severity WHEN 'Critical' THEN 0 WHEN 'High' THEN 1 WHEN 'Medium' THEN 2 ELSE 3 END`,
    )
    .all(missionId);
  const allocations = db
    .prepare(
      `SELECT a.*, r.name AS resource_name, r.category, r.unit, rc.name AS center_name
       FROM resource_allocations a
       JOIN resources r ON r.id = a.resource_id
       JOIN resource_centers rc ON rc.id = r.center_id
       WHERE a.mission_id = ?
       ORDER BY r.category`,
    )
    .all(missionId);
  return {
    ...camelizeRow(mission),
    teamStatus: mission.team_status,
    requests: camelizeRow(requests),
    allocations: camelizeRow(allocations),
    remainingPeople: Math.max(0, mission.target_people - mission.people_rescued),
    progress:
      mission.target_people > 0
        ? Math.min(100, Math.round((mission.people_rescued / mission.target_people) * 100))
        : 0,
  };
}

module.exports = {
  generateRecommendations,
  listRecommendations,
  approveRecommendation,
  rejectRecommendation,
  getMissionDetail,
  hasActiveMission,
};
