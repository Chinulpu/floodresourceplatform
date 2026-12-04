// Public, read-only endpoints for the marketing site: request tracking, live
// map, analytics and relief resources. These endpoints deliberately expose no
// personal contact details, emails or internal operator identifiers.
const crypto = require('crypto');
const express = require('express');
const { z } = require('zod');
const { db } = require('../db');
const {
  EMERGENCY_TYPES,
  SEVERITIES,
  uid,
  uniqueCode,
  nowIso,
  camelizeRow,
} = require('../lib/common');
const { notifyOperatorActivity } = require('../lib/notifications');
const { buildAnalytics, stageFor } = require('../services/analytics');

const router = express.Router();

// Indicative response targets shown to citizens. These are targets, not promises:
// real dispatch depends on operator approval and access conditions.
const EXPECTED_RESPONSE = {
  Critical: 'Target response: within 30 minutes',
  High: 'Target response: within 1 hour',
  Medium: 'Target response: within 3 hours',
  Low: 'Target response: same day',
};

function expectedResponse(severity) {
  return EXPECTED_RESPONSE[severity] || EXPECTED_RESPONSE.Medium;
}

function minutesSince(iso) {
  const started = new Date(iso).getTime();
  if (!Number.isFinite(started)) return 0;
  return Math.max(0, Math.round((Date.now() - started) / 60000));
}

// A small per-IP throttle so a script cannot flood the public SOS endpoint.
const sosAttempts = new Map();
function sosAllowed(ip) {
  const now = Date.now();
  const windowMs = 10 * 60 * 1000;
  const recent = (sosAttempts.get(ip) || []).filter((stamp) => now - stamp < windowMs);
  if (recent.length >= 6) {
    sosAttempts.set(ip, recent);
    return false;
  }
  recent.push(now);
  sosAttempts.set(ip, recent);
  return true;
}

function isDemoMode() {
  return db.prepare('SELECT COUNT(*) AS c FROM rescue_requests WHERE is_demo = 1').get().c > 0;
}

/** Round coordinates for the public map so exact household positions are not broadcast. */
function publicCoord(value) {
  return Math.round(Number(value) * 10000) / 10000;
}

function maskName(name = '') {
  const parts = String(name).trim().split(/\s+/);
  if (!parts.length) return 'Citizen';
  return `${parts[0]}${parts.length > 1 ? ` ${parts[parts.length - 1].charAt(0)}.` : ''}`;
}

router.get('/track/:code', (req, res) => {
  const code = String(req.params.code || '').trim().toUpperCase();
  if (!code || code.length > 40) return res.status(400).json({ error: 'Enter a valid request ID.' });

  const request = db
    .prepare('SELECT * FROM rescue_requests WHERE upper(request_code) = ?')
    .get(code);
  if (!request) {
    return res.status(404).json({ error: 'No rescue request was found with that ID.' });
  }

  const isGuest = Boolean(request.is_guest);
  if (isGuest) {
    const pin = String(req.query.pin || '').trim();
    if (!pin) {
      return res.status(401).json({
        error: 'This request is protected. Enter the 6-digit access PIN issued at submission.',
        requiresPin: true,
      });
    }
    if (pin !== request.access_pin) {
      return res.status(401).json({ error: 'That access PIN does not match this request.', requiresPin: true });
    }
  }

  const history = db
    .prepare('SELECT * FROM request_status_history WHERE request_id = ? ORDER BY created_at ASC')
    .all(request.id);
  const cluster = request.cluster_id
    ? db.prepare('SELECT * FROM emergency_clusters WHERE id = ?').get(request.cluster_id)
    : null;
  const mission = db
    .prepare(
      `SELECT m.mission_code, m.status, m.people_rescued, m.target_people, m.updated_at,
              t.name AS team_name, t.contact AS team_contact, t.team_code,
              v.name AS vehicle_name, v.type AS vehicle_type
       FROM rescue_missions m
       JOIN mission_requests mr ON mr.mission_id = m.id
       JOIN rescue_teams t ON t.id = m.team_id
       LEFT JOIN vehicles v ON v.id = m.vehicle_id
       WHERE mr.request_id = ?
       ORDER BY m.created_at DESC LIMIT 1`,
    )
    .get(request.id);

  const waitingMinutes = minutesSince(request.created_at);
  const stage = stageFor(request.status);

  res.json({
    demoMode: Boolean(request.is_demo) || isDemoMode(),
    request: {
      requestCode: request.request_code,
      status: request.status,
      stage,
      isGuest,
      requiresPin: isGuest,
      waitingMinutes,
      expectedResponse: stage === 'Resolved' ? 'Completed' : expectedResponse(request.severity),
      severity: request.severity,
      emergencyType: request.emergency_type,
      peopleCount: request.people_count,
      locationLabel: request.location_label,
      createdAt: request.created_at,
      updatedAt: request.updated_at,
      needsChildren: Boolean(request.needs_children),
      needsElderly: Boolean(request.needs_elderly),
      needsPregnant: Boolean(request.needs_pregnant),
      needsDisability: Boolean(request.needs_disability),
      details: request.details,
      citizenName: isGuest ? request.citizen_name : maskName(request.citizen_name),
      clusterName: cluster?.name || null,
      clusterCode: cluster?.cluster_code || null,
      missionCode: mission?.mission_code || null,
      missionStatus: mission?.status || null,
      teamName: mission?.team_name || null,
      vehicleName: mission?.vehicle_name || null,
      peopleRescued: mission?.people_rescued ?? 0,
    },
    history: camelizeRow(history).map((row) => ({
      id: row.id,
      status: row.status,
      stage: stageFor(row.status),
      note: row.note,
      changedByType: row.changedByType,
      createdAt: row.createdAt,
    })),
    mission: mission
      ? {
          missionCode: mission.mission_code,
          status: mission.status,
          teamName: mission.team_name,
          teamCode: mission.team_code,
          vehicleName: mission.vehicle_name,
          vehicleType: mission.vehicle_type,
          peopleRescued: mission.people_rescued,
          targetPeople: mission.target_people,
          updatedAt: mission.updated_at,
        }
      : null,
  });
});

router.get('/map', (_req, res) => {
  const requests = db
    .prepare(
      `SELECT r.id, r.request_code, r.latitude, r.longitude, r.severity, r.status,
              r.people_count, r.emergency_type, r.location_label, r.cluster_id, r.created_at
       FROM rescue_requests r
       WHERE r.status IN ('Submitted','Verified','Clustered','Assigned','Rescue In Progress')
       ORDER BY r.created_at DESC`,
    )
    .all();
  const clusters = db
    .prepare(
      `SELECT id, cluster_code, name, center_lat, center_lng, radius_km, request_count,
              total_people, critical_count, score
       FROM emergency_clusters ORDER BY score DESC`,
    )
    .all();
  const teams = db
    .prepare('SELECT id, name, base_lat, base_lng, status, capacity FROM rescue_teams ORDER BY name')
    .all();
  const shelters = db
    .prepare('SELECT id, name, latitude, longitude, capacity, occupancy, status FROM shelters')
    .all();
  const centers = db
    .prepare('SELECT id, name, latitude, longitude FROM resource_centers ORDER BY name')
    .all();
  const missions = db
    .prepare(
      `SELECT id, mission_code, status, cluster_id, team_id
       FROM rescue_missions WHERE status NOT IN ('Completed','Cancelled')
       ORDER BY created_at DESC`,
    )
    .all();

  res.json({
    demoMode: isDemoMode(),
    generatedAt: new Date().toISOString(),
    requests: requests.map((request) => ({
      id: request.id,
      requestCode: request.request_code,
      latitude: publicCoord(request.latitude),
      longitude: publicCoord(request.longitude),
      severity: request.severity,
      status: request.status,
      stage: stageFor(request.status),
      peopleCount: request.people_count,
      emergencyType: request.emergency_type,
      locationLabel: request.location_label,
      clusterId: request.cluster_id,
      createdAt: request.created_at,
    })),
    clusters: camelizeRow(clusters),
    teams: camelizeRow(teams),
    shelters: camelizeRow(shelters),
    centers: camelizeRow(centers),
    missions: camelizeRow(missions),
  });
});

router.get('/analytics', (_req, res) => {
  res.json({ ...buildAnalytics({ days: 14 }), demoMode: isDemoMode() });
});

router.get('/resources', (_req, res) => {
  const categoryTotals = db
    .prepare(
      `SELECT category, SUM(quantity) AS quantity, COUNT(*) AS lines,
              SUM(CASE WHEN quantity <= min_threshold THEN 1 ELSE 0 END) AS low_lines
       FROM resources GROUP BY category ORDER BY quantity DESC`,
    )
    .all();
  const centers = db
    .prepare(
      `SELECT rc.id, rc.name, rc.center_code, rc.address, rc.status,
              COUNT(r.id) AS lines, COALESCE(SUM(r.quantity), 0) AS units
       FROM resource_centers rc
       LEFT JOIN resources r ON r.center_id = rc.id
       GROUP BY rc.id ORDER BY rc.name`,
    )
    .all();
  const teams = db
    .prepare(
      `SELECT t.id, t.name, t.team_code, t.status, t.capacity, t.skills, t.base_lat, t.base_lng,
              COUNT(v.id) AS vehicles
       FROM rescue_teams t LEFT JOIN vehicles v ON v.team_id = t.id
       GROUP BY t.id ORDER BY t.name`,
    )
    .all();
  const vehicles = db
    .prepare(
      `SELECT type, COUNT(*) AS count,
              SUM(CASE WHEN status = 'Available' THEN 1 ELSE 0 END) AS available
       FROM vehicles GROUP BY type ORDER BY type`,
    )
    .all();
  const shelters = db
    .prepare(
      `SELECT id, name, shelter_code, address, capacity, occupancy, status
       FROM shelters ORDER BY name`,
    )
    .all();

  const resourceUnits = categoryTotals.reduce((sum, row) => sum + Number(row.quantity || 0), 0);
  const shelterCapacity = shelters.reduce((sum, row) => sum + Number(row.capacity || 0), 0);
  const shelterOccupancy = shelters.reduce((sum, row) => sum + Number(row.occupancy || 0), 0);

  res.json({
    demoMode: isDemoMode(),
    generatedAt: new Date().toISOString(),
    totals: {
      units: resourceUnits,
      lines: categoryTotals.reduce((sum, row) => sum + Number(row.lines || 0), 0),
      centers: centers.length,
      teams: teams.length,
      availableTeams: teams.filter((team) => team.status === 'Available').length,
      shelters: shelters.length,
      shelterCapacity,
      shelterOccupancy,
      lowStockLines: categoryTotals.reduce((sum, row) => sum + Number(row.low_lines || 0), 0),
    },
    categoryTotals: camelizeRow(categoryTotals),
    // Centre phone numbers are never selected here: public pages expose depot
    // names and stock levels only.
    centers: camelizeRow(centers),
    teams: camelizeRow(
      teams.map((team) => ({
        ...team,
        baseLat: publicCoord(team.base_lat),
        baseLng: publicCoord(team.base_lng),
      })),
    ),
    vehicleTotals: camelizeRow(vehicles),
    shelters: camelizeRow(shelters),
  });
});

// ---------------------------------------------------------------------------
// Public safety endpoints: alert feed, shelter finder, guest SOS and safe check-in.
// None of these require an account; guest requests are protected by a PIN.
// ---------------------------------------------------------------------------

router.get('/alerts', (_req, res) => {
  const alerts = db
    .prepare(
      `SELECT id, title, level, region, message, action, source, starts_at, ends_at, created_at
         FROM alerts
        WHERE COALESCE(is_active, 1) = 1
        ORDER BY CASE level WHEN 'Severe' THEN 0 WHEN 'Warning' THEN 1 ELSE 2 END,
                 starts_at DESC`,
    )
    .all();
  // An alert that has passed its end time is no longer a live warning, even if
  // nobody deactivated the row yet.
  const active = alerts.filter((alert) => {
    const endsAt = alert.ends_at ? new Date(alert.ends_at).getTime() : NaN;
    return !Number.isFinite(endsAt) || endsAt >= Date.now();
  });

  res.json({ demoMode: isDemoMode(), generatedAt: nowIso(), alerts: camelizeRow(active) });
});

router.get('/shelters', (_req, res) => {
  const shelters = db
    .prepare(
      `SELECT id, shelter_code, name, latitude, longitude, address, contact,
              capacity, occupancy, status
         FROM shelters
        ORDER BY CASE WHEN status = 'Open' THEN 0 ELSE 1 END, name`,
    )
    .all();
  res.json({
    demoMode: isDemoMode(),
    generatedAt: nowIso(),
    shelters: camelizeRow(shelters).map((shelter) => {
      const capacity = Number(shelter.capacity || 0);
      const occupancy = Number(shelter.occupancy || 0);
      return {
        ...shelter,
        available: Math.max(0, capacity - occupancy),
        occupancyPct: capacity ? Math.min(100, Math.round((occupancy / capacity) * 100)) : 0,
      };
    }),
  });
});

const sosSchema = z.object({
  citizenName: z.string().trim().min(2).max(100),
  contactNumber: z.string().trim().min(7).max(30),
  latitude: z.coerce.number().min(-90).max(90),
  longitude: z.coerce.number().min(-180).max(180),
  locationLabel: z.string().trim().min(3).max(200),
  addressDetails: z.string().trim().max(300).nullish(),
  peopleCount: z.coerce.number().int().min(1).max(500),
  emergencyType: z.enum(EMERGENCY_TYPES),
  severity: z.enum(SEVERITIES),
  details: z.string().trim().max(1200).nullish(),
  needsChildren: z.boolean().optional(),
  needsElderly: z.boolean().optional(),
  needsPregnant: z.boolean().optional(),
  needsDisability: z.boolean().optional(),
});

router.post('/sos', (req, res) => {
  if (!sosAllowed(req.ip)) {
    return res.status(429).json({
      error: 'Too many emergency requests from this connection. Call 112 or 999 if you are in immediate danger.',
    });
  }
  const parsed = sosSchema.safeParse(req.body || {});
  if (!parsed.success) {
    return res.status(400).json({
      error: 'Please complete the required emergency details.',
      details: parsed.error.flatten(),
    });
  }

  const input = parsed.data;
  const id = uid('req_');
  const requestCode = uniqueCode(db, 'rescue_requests', 'request_code', 'FR', 7);
  const accessPin = String(crypto.randomInt(100000, 1000000));
  const createdAt = nowIso();
  const urgent = input.severity === 'Critical';

  const transaction = db.transaction(() => {
    db.prepare(`
      INSERT INTO rescue_requests
        (id, request_code, citizen_id, citizen_name, contact_number, latitude, longitude,
         location_label, address_details, people_count, emergency_type, severity, details,
         needs_children, needs_elderly, needs_pregnant, needs_disability, image_path,
         access_pin, is_guest, claimed_at, status, priority, cluster_id, created_at, updated_at, is_demo)
      VALUES (?, ?, NULL, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, ?, 1, NULL,
              'Submitted', ?, NULL, ?, ?, 0)
    `).run(
      id,
      requestCode,
      input.citizenName,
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
      accessPin,
      urgent ? 'Urgent' : 'Normal',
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
      urgent
        ? 'Emergency SOS submitted without an account. Operators were alerted immediately.'
        : 'Rescue request submitted without an account.',
      input.citizenName,
      createdAt,
    );
  });
  transaction();

  notifyOperatorActivity({
    type: 'new_request',
    requestId: id,
    requestCode,
    severity: input.severity,
    isSos: urgent,
    guest: true,
  });

  res.status(201).json({
    demoMode: isDemoMode(),
    requiresPin: true,
    request: {
      id,
      requestCode,
      accessPin,
      status: 'Submitted',
      stage: 'Pending',
      severity: input.severity,
      createdAt,
      waitingMinutes: 0,
      expectedResponse: expectedResponse(input.severity),
    },
  });
});

const checkinSchema = z.object({
  fullName: z.string().trim().min(2).max(100),
  phone: z.string().trim().max(30).nullish(),
  latitude: z.coerce.number().min(-90).max(90).nullish(),
  longitude: z.coerce.number().min(-180).max(180).nullish(),
  locationLabel: z.string().trim().max(200).nullish(),
  status: z.enum(['safe', 'evacuating', 'need_help']),
  note: z.string().trim().max(500).nullish(),
});

router.post('/safe-checkin', (req, res) => {
  const parsed = checkinSchema.safeParse(req.body || {});
  if (!parsed.success) {
    return res.status(400).json({ error: 'Enter your name and select a safety status.' });
  }
  const input = parsed.data;
  const reference = uniqueCode(db, 'safety_checks', 'reference', 'SF', 6);
  const createdAt = nowIso();
  db.prepare(`
    INSERT INTO safety_checks
      (id, full_name, phone, latitude, longitude, location_label, status, note, reference, created_at, is_demo)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0)
  `).run(
    uid('safe_'),
    input.fullName,
    input.phone || null,
    input.latitude ?? null,
    input.longitude ?? null,
    input.locationLabel || null,
    input.status,
    input.note || null,
    reference,
    createdAt,
  );

  res.status(201).json({
    reference,
    status: input.status,
    createdAt,
    message:
      input.status === 'need_help'
        ? 'Your status is recorded. For immediate danger call 112 or 999, or submit an SOS request.'
        : 'Your safety status is recorded for this demonstration. Tell your family your reference code.',
  });
});

module.exports = router;
