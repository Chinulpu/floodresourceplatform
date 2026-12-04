const express = require('express');
const path = require('path');
const fs = require('fs');
const multer = require('multer');
const { z } = require('zod');
const { db } = require('../db');
const {
  EMERGENCY_TYPES,
  SEVERITIES,
  uid,
  uniqueCode,
  nowIso,
  camelizeRow,
  isOpenStatus,
} = require('../lib/common');
const { requireCitizen } = require('../lib/auth');
const { createCitizenNotification, notifyOperatorActivity } = require('../lib/notifications');

const router = express.Router();

const uploadDir = path.join(__dirname, '..', '..', 'uploads');
fs.mkdirSync(uploadDir, { recursive: true });
const storage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, uploadDir),
  filename: (_req, file, cb) => {
    const ext = path.extname(file.originalname || '').toLowerCase();
    const safeExt = ['.jpg', '.jpeg', '.png', '.webp', '.gif'].includes(ext) ? ext : '.jpg';
    cb(null, `${Date.now()}-${Math.random().toString(36).slice(2)}${safeExt}`);
  },
});
const upload = multer({
  storage,
  limits: { fileSize: 6 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    if (!file.mimetype || !file.mimetype.startsWith('image/')) {
      return cb(new Error('Only image uploads are supported.'));
    }
    cb(null, true);
  },
});

const boolish = z.preprocess((value) => {
  if (typeof value === 'string') return ['true', '1', 'on', 'yes'].includes(value.toLowerCase());
  return Boolean(value);
}, z.boolean());

const requestSchema = z.object({
  citizenName: z.string().trim().min(2).max(100).optional(),
  contactNumber: z.string().trim().min(7).max(30),
  latitude: z.coerce.number().min(-90).max(90),
  longitude: z.coerce.number().min(-180).max(180),
  locationLabel: z.string().trim().min(3).max(220),
  addressDetails: z.string().trim().max(500).optional().nullable(),
  peopleCount: z.coerce.number().int().min(1).max(500),
  emergencyType: z.enum(EMERGENCY_TYPES),
  severity: z.enum(SEVERITIES),
  details: z.string().trim().max(2000).optional().nullable(),
  needsChildren: boolish.default(false),
  needsElderly: boolish.default(false),
  needsPregnant: boolish.default(false),
  needsDisability: boolish.default(false),
  isSos: boolish.default(false),
});

function requestSummaryRow(requestId) {
  return db
    .prepare(
      `SELECT r.*, c.full_name AS citizen_full_name, c.email AS citizen_email, c.phone AS citizen_phone,
              cl.cluster_code, cl.name AS cluster_name,
              (SELECT m.mission_code FROM mission_requests mr
                 JOIN rescue_missions m ON m.id = mr.mission_id
                 WHERE mr.request_id = r.id ORDER BY m.created_at DESC LIMIT 1) AS mission_code,
              (SELECT m.status FROM mission_requests mr
                 JOIN rescue_missions m ON m.id = mr.mission_id
                 WHERE mr.request_id = r.id ORDER BY m.created_at DESC LIMIT 1) AS mission_status,
              (SELECT t.name FROM mission_requests mr
                 JOIN rescue_missions m ON m.id = mr.mission_id
                 JOIN rescue_teams t ON t.id = m.team_id
                 WHERE mr.request_id = r.id ORDER BY m.created_at DESC LIMIT 1) AS team_name,
              (SELECT t.contact FROM mission_requests mr
                 JOIN rescue_missions m ON m.id = mr.mission_id
                 JOIN rescue_teams t ON t.id = m.team_id
                 WHERE mr.request_id = r.id ORDER BY m.created_at DESC LIMIT 1) AS team_contact,
              (SELECT m.people_rescued FROM mission_requests mr
                 JOIN rescue_missions m ON m.id = mr.mission_id
                 WHERE mr.request_id = r.id ORDER BY m.created_at DESC LIMIT 1) AS people_rescued
       FROM rescue_requests r
       JOIN citizens c ON c.id = r.citizen_id
       LEFT JOIN emergency_clusters cl ON cl.id = r.cluster_id
       WHERE r.id = ?`,
    )
    .get(requestId);
}

router.use(requireCitizen);

// Attach a guest SOS (created without an account) to the signed-in citizen.
// The request code plus the 6-digit PIN issued at submission are both required,
// so knowing a code alone is not enough to take over a request.
router.post('/requests/claim', (req, res) => {
  const parsed = z
    .object({ code: z.string().trim().min(4).max(40), pin: z.string().trim().regex(/^\d{6}$/) })
    .safeParse(req.body || {});
  if (!parsed.success) {
    return res.status(400).json({ error: 'Enter the request ID and the 6-digit access PIN.' });
  }

  const request = db
    .prepare('SELECT * FROM rescue_requests WHERE upper(request_code) = ?')
    .get(parsed.data.code.toUpperCase());
  if (!request) return res.status(404).json({ error: 'No request was found with that ID.' });
  if (!request.is_guest) return res.status(409).json({ error: 'This request already belongs to an account.' });
  if (request.access_pin !== parsed.data.pin) {
    return res.status(401).json({ error: 'That access PIN does not match this request.' });
  }

  const claimedAt = nowIso();
  db.prepare(
    `UPDATE rescue_requests
        SET citizen_id = ?, is_guest = 0, access_pin = NULL, claimed_at = ?, updated_at = ?
      WHERE id = ?`,
  ).run(req.user.id, claimedAt, claimedAt, request.id);

  db.prepare(`
    INSERT INTO request_status_history
      (id, request_id, status, note, changed_by_type, changed_by, created_at, is_demo)
    VALUES (?, ?, ?, ?, 'Citizen', ?, ?, 0)
  `).run(
    uid('hist_'),
    request.id,
    request.status,
    'Guest request linked to a citizen account.',
    req.user.name,
    claimedAt,
  );

  createCitizenNotification({
    citizenId: req.user.id,
    requestId: request.id,
    title: 'Rescue request added to your account',
    message: `Request ${request.request_code} is now linked to your account. You can follow it under My requests.`,
  });

  const row = db.prepare('SELECT * FROM rescue_requests WHERE id = ?').get(request.id);
  res.json({ request: camelizeRow({ ...row, claimedAt }) });
});

router.get('/summary', (req, res) => {
  const requests = db
    .prepare('SELECT * FROM rescue_requests WHERE citizen_id = ? ORDER BY created_at DESC')
    .all(req.user.id);
  const active = requests.filter((r) => isOpenStatus(r.status));
  const unread = db
    .prepare('SELECT COUNT(*) AS count FROM notifications WHERE citizen_id = ? AND is_read = 0')
    .get(req.user.id).count;
  res.json({
    totalRequests: requests.length,
    activeRequests: active.length,
    resolvedRequests: requests.filter((r) => r.status === 'Rescued' || r.status === 'Closed').length,
    peopleInRequests: requests.reduce((sum, r) => sum + r.people_count, 0),
    unreadNotifications: unread,
    latestRequest: requests[0] ? camelizeRow(requestSummaryRow(requests[0].id)) : null,
  });
});

router.get('/requests', (req, res) => {
  const rows = db
    .prepare('SELECT id FROM rescue_requests WHERE citizen_id = ? ORDER BY created_at DESC')
    .all(req.user.id);
  res.json({ requests: rows.map((r) => camelizeRow(requestSummaryRow(r.id))) });
});

router.get('/requests/:code', (req, res) => {
  const row = db
    .prepare('SELECT id FROM rescue_requests WHERE request_code = ? AND citizen_id = ?')
    .get(req.params.code, req.user.id);
  if (!row) return res.status(404).json({ error: 'Rescue request not found.' });
  const request = camelizeRow(requestSummaryRow(row.id));
  const history = db
    .prepare('SELECT * FROM request_status_history WHERE request_id = ? ORDER BY created_at ASC')
    .all(row.id);
  const mission = db
    .prepare(
      `SELECT m.*, t.name AS team_name, t.team_code, t.contact AS team_contact,
              v.name AS vehicle_name, v.type AS vehicle_type
       FROM rescue_missions m
       JOIN mission_requests mr ON mr.mission_id = m.id
       JOIN rescue_teams t ON t.id = m.team_id
       LEFT JOIN vehicles v ON v.id = m.vehicle_id
       WHERE mr.request_id = ?
       ORDER BY m.created_at DESC LIMIT 1`,
    )
    .get(row.id);
  const notifications = db
    .prepare(
      'SELECT * FROM notifications WHERE citizen_id = ? AND (request_id = ? OR request_id IS NULL) ORDER BY created_at DESC LIMIT 30',
    )
    .all(req.user.id, row.id);
  res.json({
    request,
    history: camelizeRow(history),
    mission: mission ? camelizeRow(mission) : null,
    notifications: camelizeRow(notifications),
  });
});

router.post('/requests', upload.single('image'), (req, res) => {
  const parsed = requestSchema.safeParse(req.body);
  if (!parsed.success) {
    if (req.file) fs.unlink(req.file.path, () => {});
    return res.status(400).json({
      error: 'Some required rescue details are missing or invalid.',
      details: parsed.error.flatten(),
    });
  }
  const input = parsed.data;
  const id = uid('req_');
  const requestCode = uniqueCode(db, 'rescue_requests', 'request_code', 'FR', 7);
  const createdAt = nowIso();
  const citizenName = input.citizenName || req.user.name;

  const transaction = db.transaction(() => {
    db.prepare(`
      INSERT INTO rescue_requests
        (id, request_code, citizen_id, citizen_name, contact_number, latitude, longitude,
         location_label, address_details, people_count, emergency_type, severity, details,
         needs_children, needs_elderly, needs_pregnant, needs_disability, image_path, status,
         priority, cluster_id, created_at, updated_at, is_demo)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Submitted',
              ?, NULL, ?, ?, 0)
    `).run(
      id,
      requestCode,
      req.user.id,
      citizenName,
      input.contactNumber,
      input.latitude,
      input.longitude,
      input.locationLabel,
      input.addressDetails || null,
      input.peopleCount,
      input.emergencyType,
      input.severity,
      input.details || null,
      input.needsChildren ? 1 : 0,
      input.needsElderly ? 1 : 0,
      input.needsPregnant ? 1 : 0,
      input.needsDisability ? 1 : 0,
      req.file ? `/uploads/${req.file.filename}` : null,
      input.isSos ? 'Urgent' : 'Normal',
      createdAt,
      createdAt,
    );
    db.prepare(`
      INSERT INTO request_status_history
        (id, request_id, status, note, changed_by_type, changed_by, created_at, is_demo)
      VALUES (?, ?, 'Submitted', ?, 'Citizen', ?, ?, 0)
    `).run(
      uid('hist_'),
      id,
      input.isSos ? 'Emergency SOS request submitted. Operators have been alerted immediately.' : 'Rescue request submitted by citizen.',
      req.user.name,
      createdAt,
    );
  });
  transaction();

  createCitizenNotification({
    citizenId: req.user.id,
    requestId: id,
    title: input.isSos ? 'SOS received' : 'Rescue request received',
    message: `Request ${requestCode} has been logged. Operators will verify it and assign help as soon as possible.`,
  });
  notifyOperatorActivity({
    type: 'new_request',
    requestId: id,
    requestCode,
    severity: input.severity,
    isSos: input.isSos,
  });

  res.status(201).json({
    request: camelizeRow(requestSummaryRow(id)),
    requestCode,
    id,
  });
});

router.get('/notifications', (req, res) => {
  const notifications = db
    .prepare(
      `SELECT n.*, r.request_code FROM notifications n
       LEFT JOIN rescue_requests r ON r.id = n.request_id
       WHERE n.citizen_id = ?
       ORDER BY n.created_at DESC LIMIT 100`,
    )
    .all(req.user.id);
  res.json({ notifications: camelizeRow(notifications) });
});

router.post('/notifications/:id/read', (req, res) => {
  const notification = db
    .prepare('SELECT * FROM notifications WHERE id = ? AND citizen_id = ?')
    .get(req.params.id, req.user.id);
  if (!notification) return res.status(404).json({ error: 'Notification not found.' });
  db.prepare('UPDATE notifications SET is_read = 1 WHERE id = ?').run(notification.id);
  res.json({ ok: true });
});

router.post('/notifications/read-all', (req, res) => {
  db.prepare('UPDATE notifications SET is_read = 1 WHERE citizen_id = ?').run(req.user.id);
  res.json({ ok: true });
});

module.exports = router;
