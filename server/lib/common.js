const crypto = require('crypto');

const SEVERITIES = ['Critical', 'High', 'Medium', 'Low'];
const SEVERITY_WEIGHT = { Critical: 4, High: 3, Medium: 2, Low: 1 };
const EMERGENCY_TYPES = [
  'Trapped in a building',
  'Medical emergency',
  'Flooded house',
  'Elderly or disabled person requiring assistance',
  'Family stranded',
  'Food and water shortage',
  'Other emergency',
];
const REQUEST_STATUSES = [
  'Submitted',
  'Verified',
  'Clustered',
  'Assigned',
  'Rescue In Progress',
  'Rescued',
  'Closed',
  'Rejected',
];
const OPEN_STATUSES = ['Submitted', 'Verified', 'Clustered', 'Assigned', 'Rescue In Progress'];
const TEAM_STATUSES = ['Available', 'Assigned', 'On Mission', 'Off Duty'];
const MISSION_STATUSES = ['Approved', 'En Route', 'On Scene', 'In Progress', 'Completed', 'Cancelled'];

function nowIso() {
  return new Date().toISOString();
}

function uid(prefix = '') {
  return `${prefix}${crypto.randomUUID()}`;
}

function randomCode(prefix, length = 6) {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let out = '';
  for (let i = 0; i < length; i += 1) {
    out += alphabet[crypto.randomInt(0, alphabet.length)];
  }
  return `${prefix}-${out}`;
}

function uniqueCode(db, table, column, prefix, length = 6) {
  for (let i = 0; i < 20; i += 1) {
    const code = randomCode(prefix, length);
    const exists = db.prepare(`SELECT 1 FROM ${table} WHERE ${column} = ?`).get(code);
    if (!exists) return code;
  }
  return `${prefix}-${Date.now().toString(36).toUpperCase()}`;
}

function camelKey(key) {
  return key.replace(/_([a-z])/g, (_, c) => c.toUpperCase());
}

function camelizeRow(row) {
  if (row == null) return row;
  if (Array.isArray(row)) return row.map(camelizeRow);
  const out = {};
  for (const [key, value] of Object.entries(row)) {
    let converted = value;
    if (key.startsWith('is_') || key.startsWith('needs_') || key.startsWith('has_')) {
      converted = Boolean(value);
    }
    if (
      (key.endsWith('_json') || key === 'skills') &&
      typeof value === 'string' &&
      value.trim().startsWith('[')
    ) {
      try {
        converted = JSON.parse(value);
      } catch {
        converted = value;
      }
    }
    if (key.endsWith('_json') || (key === 'skills' && typeof converted === 'string')) {
      if (typeof converted === 'string') {
        converted = converted
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean);
      }
    }
    out[camelKey(key)] = converted;
  }
  return out;
}

function severityWeight(severity) {
  return SEVERITY_WEIGHT[severity] || 0;
}

function distanceKm(lat1, lng1, lat2, lng2) {
  const R = 6371.0088;
  const toRad = (deg) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(a));
}

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function round(value, places = 2) {
  const factor = 10 ** places;
  return Math.round(value * factor) / factor;
}

function safeJson(value) {
  if (value == null) return [];
  if (typeof value === 'object') return value;
  try {
    return JSON.parse(value);
  } catch {
    return [];
  }
}

function isOpenStatus(status) {
  return OPEN_STATUSES.includes(status);
}

function likelyNeedsBoat(requests) {
  return requests.some((r) =>
    ['Trapped in a building', 'Flooded house', 'Family stranded'].includes(r.emergency_type || r.emergencyType),
  );
}

function requiredResourcesForTarget(requests) {
  const totalPeople = requests.reduce((sum, r) => sum + Number(r.people_count ?? r.peopleCount ?? 0), 0);
  const critical = requests.filter((r) => (r.severity || '') === 'Critical').length;
  const medical = requests.filter((r) => (r.emergency_type || r.emergencyType) === 'Medical emergency').length;
  const vulnerableRequests = requests.filter(
    (r) => r.needs_elderly || r.needs_pregnant || r.needs_disability || r.needs_children,
  ).length;
  return {
    boats: Math.max(1, Math.ceil(totalPeople / 14)),
    personnel: Math.max(2, Math.ceil(totalPeople / 4)),
    medicalKits: Math.max(2, critical * 4 + medical * 3 + Math.ceil(totalPeople / 18)),
    waterPacks: Math.max(6, totalPeople * 3),
    foodPacks: Math.max(4, totalPeople * 2),
    blankets: Math.max(2, Math.ceil(totalPeople / 2)),
    vulnerableRequests,
  };
}

module.exports = {
  SEVERITIES,
  SEVERITY_WEIGHT,
  EMERGENCY_TYPES,
  REQUEST_STATUSES,
  OPEN_STATUSES,
  TEAM_STATUSES,
  MISSION_STATUSES,
  nowIso,
  uid,
  randomCode,
  uniqueCode,
  camelizeRow,
  severityWeight,
  distanceKm,
  clamp,
  round,
  safeJson,
  isOpenStatus,
  likelyNeedsBoat,
  requiredResourcesForTarget,
};
