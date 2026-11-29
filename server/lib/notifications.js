const { db } = require('../db');
const { uid, nowIso, camelizeRow } = require('./common');
const { broadcastToCitizen, broadcastToOperators } = require('./realtime');

function createCitizenNotification({ citizenId, requestId = null, missionId = null, title, message }) {
  const notification = {
    id: uid('ntf_'),
    citizenId,
    requestId,
    missionId,
    title,
    message,
    createdAt: nowIso(),
  };
  db.prepare(`
    INSERT INTO notifications (id, citizen_id, operator_id, request_id, mission_id, title, message, created_at, is_demo)
    VALUES (@id, @citizenId, NULL, @requestId, @missionId, @title, @message, @createdAt, 0)
  `).run(notification);
  const row = db.prepare('SELECT * FROM notifications WHERE id = ?').get(notification.id);
  const payload = camelizeRow(row);
  broadcastToCitizen(citizenId, 'notification', payload);
  broadcastToOperators('activity', { type: 'notification', requestId, title });
  return payload;
}

function notifyRequests(requestIds, { title, message, missionId = null }) {
  const rows = requestIds.length
    ? db
        .prepare(
          `SELECT id, citizen_id FROM rescue_requests WHERE id IN (${requestIds.map(() => '?').join(',')})`,
        )
        .all(...requestIds)
    : [];
  const seen = new Set();
  for (const row of rows) {
    if (seen.has(row.citizen_id)) continue;
    seen.add(row.citizen_id);
    createCitizenNotification({
      citizenId: row.citizen_id,
      requestId: row.id,
      missionId,
      title,
      message,
    });
  }
}

function notifyOperatorActivity(payload) {
  broadcastToOperators('activity', payload);
}

function notifyOperatorsOfSos({ requestId, requestCode, locationLabel }) {
  const operators = db.prepare('SELECT id FROM operators').all();
  const title = 'Emergency SOS received';
  const message = `${requestCode} is awaiting review at ${locationLabel}. Open the request to review and respond.`;
  const create = db.prepare(`
    INSERT INTO notifications
      (id, citizen_id, operator_id, request_id, mission_id, title, message, is_read, created_at, is_demo)
    VALUES (?, NULL, ?, ?, NULL, ?, ?, 0, ?, 0)
  `);
  for (const operator of operators) {
    const id = uid('ntf_');
    create.run(id, operator.id, requestId, title, message, nowIso());
    const payload = camelizeRow(db.prepare('SELECT * FROM notifications WHERE id = ?').get(id));
    broadcastToOperators('notification', { ...payload, type: 'sos' });
  }
}

module.exports = { createCitizenNotification, notifyRequests, notifyOperatorActivity, notifyOperatorsOfSos };
