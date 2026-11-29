const { db } = require('../db');
const {
  uid,
  uniqueCode,
  nowIso,
  camelizeRow,
  isOpenStatus,
  MISSION_STATUSES,
} = require('../lib/common');
const { getMissionDetail, hasActiveMission } = require('./optimizer');
const { refreshClusterScore } = require('./priority');
const { notifyRequests, notifyOperatorActivity } = require('../lib/notifications');

const MISSION_TRANSITIONS = {
  Approved: ['En Route', 'Cancelled'],
  'En Route': ['On Scene', 'In Progress', 'Cancelled'],
  'On Scene': ['In Progress', 'Completed', 'Cancelled'],
  'In Progress': ['Completed', 'Cancelled'],
  Completed: [],
  Cancelled: [],
};

function listMissions() {
  const rows = db
    .prepare(
      `SELECT m.*, t.name AS team_name, t.team_code, t.capacity AS team_capacity, t.status AS team_status,
              v.name AS vehicle_name, v.vehicle_code, v.type AS vehicle_type,
              c.cluster_code, c.name AS cluster_name,
              (SELECT COUNT(*) FROM mission_requests mr WHERE mr.mission_id = m.id) AS request_count
       FROM rescue_missions m
       JOIN rescue_teams t ON t.id = m.team_id
       LEFT JOIN vehicles v ON v.id = m.vehicle_id
       LEFT JOIN emergency_clusters c ON c.id = m.cluster_id
       ORDER BY CASE m.status
         WHEN 'In Progress' THEN 0 WHEN 'On Scene' THEN 1 WHEN 'En Route' THEN 2
         WHEN 'Approved' THEN 3 WHEN 'Completed' THEN 4 ELSE 5 END,
         m.created_at DESC`,
    )
    .all();
  return rows.map((row) => ({
    ...camelizeRow(row),
    teamStatus: row.team_status,
    remainingPeople: Math.max(0, row.target_people - row.people_rescued),
    progress:
      row.target_people > 0 ? Math.min(100, Math.round((row.people_rescued / row.target_people) * 100)) : 0,
  }));
}

function insertRequestHistory(requestId, status, note, operatorName) {
  db.prepare(`
    INSERT INTO request_status_history
      (id, request_id, status, note, changed_by_type, changed_by, created_at, is_demo)
    VALUES (?, ?, ?, ?, 'Operator', ?, ?, 0)
  `).run(uid('hist_'), requestId, status, note, operatorName, nowIso());
}

function missionRequestIds(missionId) {
  return db
    .prepare('SELECT request_id FROM mission_requests WHERE mission_id = ?')
    .all(missionId)
    .map((r) => r.request_id);
}

function updateMissionStatus(missionId, nextStatus, { note, peopleRescued, operatorName } = {}) {
  const mission = db.prepare('SELECT * FROM rescue_missions WHERE id = ?').get(missionId);
  if (!mission) {
    const error = new Error('Mission not found.');
    error.status = 404;
    throw error;
  }
  if (!MISSION_STATUSES.includes(nextStatus)) {
    const error = new Error('Invalid mission status.');
    error.status = 400;
    throw error;
  }
  const allowed = MISSION_TRANSITIONS[mission.status] || [];
  if (!allowed.includes(nextStatus)) {
    const error = new Error(`Cannot move a mission from ${mission.status} to ${nextStatus}.`);
    error.status = 409;
    throw error;
  }
  const requestIds = missionRequestIds(missionId);
  const updatedAt = nowIso();
  let rescued = mission.people_rescued;
  const transaction = db.transaction(() => {
    if (nextStatus === 'En Route') {
      db.prepare("UPDATE rescue_teams SET status = 'On Mission' WHERE id = ?").run(mission.team_id);
      db.prepare(
        "UPDATE rescue_missions SET status = 'En Route', updated_at = ? WHERE id = ?",
      ).run(updatedAt, missionId);
    } else if (nextStatus === 'On Scene') {
      db.prepare(
        "UPDATE rescue_missions SET status = 'On Scene', updated_at = ? WHERE id = ?",
      ).run(updatedAt, missionId);
    } else if (nextStatus === 'In Progress') {
      db.prepare(`
        UPDATE rescue_missions
        SET status = 'In Progress', started_at = COALESCE(started_at, ?), updated_at = ?
        WHERE id = ?
      `).run(updatedAt, updatedAt, missionId);
      const updateRequest = db.prepare(
        "UPDATE rescue_requests SET status = 'Rescue In Progress', updated_at = ? WHERE id = ?",
      );
      for (const id of requestIds) {
        updateRequest.run(updatedAt, id);
        insertRequestHistory(id, 'Rescue In Progress', note || 'Rescue team has begun operations.', operatorName);
      }
    } else if (nextStatus === 'Completed') {
      const candidate = Number(peopleRescued);
      rescued =
        Number.isFinite(candidate) && candidate >= 0
          ? Math.min(mission.target_people, Math.floor(candidate))
          : mission.target_people;
      const completedAt = nowIso();
      db.prepare(`
        UPDATE rescue_missions
        SET status = 'Completed', people_rescued = ?, completed_at = ?, updated_at = ?,
            notes = COALESCE(?, notes)
        WHERE id = ?
      `).run(rescued, completedAt, completedAt, note || null, missionId);
      db.prepare("UPDATE rescue_teams SET status = 'Available' WHERE id = ?").run(mission.team_id);
      if (mission.vehicle_id) {
        db.prepare("UPDATE vehicles SET status = 'Available' WHERE id = ?").run(mission.vehicle_id);
      }
      db.prepare(
        "UPDATE resource_allocations SET status = 'Delivered' WHERE mission_id = ?",
      ).run(missionId);
      const allRescued = rescued >= mission.target_people;
      const updateRequest = db.prepare('UPDATE rescue_requests SET status = ?, updated_at = ? WHERE id = ?');
      for (const id of requestIds) {
        updateRequest.run(allRescued ? 'Rescued' : 'Rescue In Progress', completedAt, id);
        insertRequestHistory(
          id,
          allRescued ? 'Rescued' : 'Rescue In Progress',
          allRescued
            ? `Mission ${mission.mission_code} completed. All affected people reported rescued.`
            : `Mission ${mission.mission_code} completed with ${mission.target_people - rescued} people still awaiting rescue.`,
          operatorName,
        );
      }
      if (mission.cluster_id) refreshClusterScore(mission.cluster_id);
    } else if (nextStatus === 'Cancelled') {
      const cancelledAt = nowIso();
      db.prepare(`
        UPDATE rescue_missions SET status = 'Cancelled', completed_at = ?, updated_at = ?,
          notes = COALESCE(?, notes) WHERE id = ?
      `).run(cancelledAt, cancelledAt, note || null, missionId);
      db.prepare("UPDATE rescue_teams SET status = 'Available' WHERE id = ?").run(mission.team_id);
      if (mission.vehicle_id) {
        db.prepare("UPDATE vehicles SET status = 'Available' WHERE id = ?").run(mission.vehicle_id);
      }
      const allocations = db
        .prepare("SELECT * FROM resource_allocations WHERE mission_id = ? AND status = 'Allocated'")
        .all(missionId);
      const restore = db.prepare('UPDATE resources SET quantity = quantity + ?, updated_at = ? WHERE id = ?');
      const markReturned = db.prepare(
        "UPDATE resource_allocations SET status = 'Returned' WHERE id = ?",
      );
      for (const allocation of allocations) {
        restore.run(allocation.quantity, cancelledAt, allocation.resource_id);
        markReturned.run(allocation.id);
      }
      const updateRequest = db.prepare('UPDATE rescue_requests SET status = ?, updated_at = ? WHERE id = ?');
      for (const id of requestIds) {
        updateRequest.run(mission.cluster_id ? 'Clustered' : 'Verified', cancelledAt, id);
        insertRequestHistory(
          id,
          mission.cluster_id ? 'Clustered' : 'Verified',
          `Mission ${mission.mission_code} cancelled. Request returned to the operational queue.`,
          operatorName,
        );
      }
      if (mission.cluster_id) refreshClusterScore(mission.cluster_id);
    }
  });
  transaction();

  if (nextStatus === 'En Route') {
    notifyRequests(requestIds, {
      title: 'Rescue team en route',
      message: `The assigned rescue team is travelling to your location. Mission ${mission.mission_code}.`,
      missionId,
    });
  } else if (nextStatus === 'On Scene') {
    notifyRequests(requestIds, {
      title: 'Rescue team has arrived',
      message: `The rescue team has reached the operational area and is assessing the situation. Mission ${mission.mission_code}.`,
      missionId,
    });
  } else if (nextStatus === 'In Progress') {
    notifyRequests(requestIds, {
      title: 'Rescue in progress',
      message: `Rescue operations are now underway. Keep your phone reachable and follow team instructions. Mission ${mission.mission_code}.`,
      missionId,
    });
  } else if (nextStatus === 'Completed') {
    notifyRequests(requestIds, {
      title: rescued >= mission.target_people ? 'Rescue completed' : 'Partial rescue completed',
      message:
        rescued >= mission.target_people
          ? `Mission ${mission.mission_code} is complete. ${rescued} people were rescued.`
          : `Mission ${mission.mission_code} has completed with ${rescued} of ${mission.target_people} people rescued. Remaining requests stay in progress.`,
      missionId,
    });
  } else if (nextStatus === 'Cancelled') {
    notifyRequests(requestIds, {
      title: 'Mission cancelled',
      message: `Mission ${mission.mission_code} was cancelled. Your request remains in the operational queue and will be reassigned.`,
      missionId,
    });
  }

  notifyOperatorActivity({ type: 'mission_status', missionId, missionCode: mission.mission_code, status: nextStatus });
  return getMissionDetail(missionId);
}

function createManualMission({ targetType, targetId, teamId, vehicleId, note, operatorName }) {
  if (!['cluster', 'request'].includes(targetType)) {
    const error = new Error('Target type must be cluster or request.');
    error.status = 400;
    throw error;
  }
  if (hasActiveMission({ type: targetType, id: targetId })) {
    const error = new Error('This demand already has an active or completed mission.');
    error.status = 409;
    throw error;
  }
  const requests =
    targetType === 'cluster'
      ? db
          .prepare(
            `SELECT * FROM rescue_requests WHERE cluster_id = ? AND status IN ('Submitted','Verified','Clustered')`,
          )
          .all(targetId)
      : db
          .prepare("SELECT * FROM rescue_requests WHERE id = ? AND status IN ('Submitted','Verified','Clustered')")
          .all(targetId);
  if (!requests.length) {
    const error = new Error('No open requests were found for this target.');
    error.status = 409;
    throw error;
  }
  const cluster =
    targetType === 'cluster' ? db.prepare('SELECT * FROM emergency_clusters WHERE id = ?').get(targetId) : null;
  if (targetType === 'cluster' && !cluster) {
    const error = new Error('Cluster not found.');
    error.status = 404;
    throw error;
  }
  const team = db.prepare('SELECT * FROM rescue_teams WHERE id = ?').get(teamId);
  if (!team || team.status !== 'Available') {
    const error = new Error('Selected team is not available.');
    error.status = 409;
    throw error;
  }
  const totalPeople = requests.reduce((sum, r) => sum + r.people_count, 0);
  if (team.capacity < totalPeople) {
    const error = new Error(
      `Capacity validation failed: ${team.name} can handle ${team.capacity} people but this demand affects ${totalPeople}.`,
    );
    error.status = 409;
    throw error;
  }
  let vehicle = null;
  if (vehicleId) {
    vehicle = db.prepare('SELECT * FROM vehicles WHERE id = ?').get(vehicleId);
    if (!vehicle || vehicle.status !== 'Available') {
      const error = new Error('Selected vehicle is not available.');
      error.status = 409;
      throw error;
    }
  }
  const missionId = uid('mis_');
  const missionCode = uniqueCode(db, 'rescue_missions', 'mission_code', 'MSN', 5);
  const createdAt = nowIso();
  const transaction = db.transaction(() => {
    db.prepare(`
      INSERT INTO rescue_missions
        (id, mission_code, cluster_id, team_id, vehicle_id, recommendation_id, status, notes,
         target_people, people_rescued, created_by, created_at, updated_at, is_demo)
      VALUES (?, ?, ?, ?, ?, NULL, 'Approved', ?, ?, 0, ?, ?, ?, 0)
    `).run(
      missionId,
      missionCode,
      cluster?.id || null,
      team.id,
      vehicle?.id || null,
      note || 'Manual task force assignment by operator.',
      totalPeople,
      operatorName,
      createdAt,
      createdAt,
    );
    const insertMR = db.prepare('INSERT INTO mission_requests (mission_id, request_id) VALUES (?, ?)');
    const updateRequest = db.prepare(
      "UPDATE rescue_requests SET status = 'Assigned', updated_at = ? WHERE id = ?",
    );
    for (const request of requests) {
      insertMR.run(missionId, request.id);
      updateRequest.run(createdAt, request.id);
      insertRequestHistory(
        request.id,
        'Assigned',
        `${team.name} manually assigned via mission ${missionCode}.`,
        operatorName,
      );
    }
    db.prepare("UPDATE rescue_teams SET status = 'Assigned' WHERE id = ?").run(team.id);
    if (vehicle) db.prepare("UPDATE vehicles SET status = 'In Use' WHERE id = ?").run(vehicle.id);
  });
  transaction();
  notifyRequests(
    requests.map((r) => r.id),
    {
      title: 'Rescue team assigned',
      message: `${team.name} has been assigned to your request. Mission ${missionCode}.`,
      missionId,
    },
  );
  notifyOperatorActivity({ type: 'mission_assigned', missionId, missionCode, team: team.name });
  return getMissionDetail(missionId);
}

module.exports = { listMissions, updateMissionStatus, createManualMission };
