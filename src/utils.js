export const SEVERITY_ORDER = ['Critical', 'High', 'Medium', 'Low'];
export const SEVERITIES = SEVERITY_ORDER;
export const STATUS_ORDER = [
  'Submitted',
  'Verified',
  'Clustered',
  'Assigned',
  'Rescue In Progress',
  'Rescued',
  'Closed',
  'Rejected',
];
export const REQUEST_STATUSES = STATUS_ORDER;
export const EMERGENCY_TYPES = [
  'Trapped in a building',
  'Medical emergency',
  'Flooded house',
  'Elderly or disabled person requiring assistance',
  'Family stranded',
  'Food and water shortage',
  'Other emergency',
];
export const MISSION_STATUS_ORDER = [
  'Approved',
  'En Route',
  'On Scene',
  'In Progress',
  'Completed',
  'Cancelled',
];

export const SEVERITY_META = {
  Critical: { label: 'Critical', tone: 'critical' },
  High: { label: 'High', tone: 'high' },
  Medium: { label: 'Medium', tone: 'medium' },
  Low: { label: 'Low', tone: 'low' },
};

export const TYPE_ICONS = {
  'Trapped in a building': 'building',
  'Medical emergency': 'medical',
  'Flooded house': 'house',
  'Elderly or disabled person requiring assistance': 'accessibility',
  'Family stranded': 'family',
  'Food and water shortage': 'food',
  'Other emergency': 'other',
};

export const TYPE_SHORT = {
  'Trapped in a building': 'Trapped',
  'Medical emergency': 'Medical',
  'Flooded house': 'Flooded house',
  'Elderly or disabled person requiring assistance': 'Vulnerable person',
  'Family stranded': 'Family stranded',
  'Food and water shortage': 'Food & water',
  'Other emergency': 'Other',
};

export const CITIZEN_STEPS = [
  { key: 'submitted', label: 'Submitted', caption: 'Request received' },
  { key: 'verified', label: 'Verified', caption: 'Reviewed by operations' },
  { key: 'assigned', label: 'Team assigned', caption: 'A rescue team is allocated' },
  { key: 'approaching', label: 'Team approaching', caption: 'Crew is en route' },
  { key: 'in-progress', label: 'Rescue in progress', caption: 'Evacuation underway' },
  { key: 'rescued', label: 'Rescued', caption: 'You are marked safe' },
  { key: 'closed', label: 'Closed', caption: 'Case completed' },
];

export function slug(value = '') {
  return String(value).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '');
}

export function severityTone(severity) {
  return slug(severity || 'Low');
}

export function statusTone(status) {
  const map = {
    Submitted: 'submitted',
    Verified: 'verified',
    Clustered: 'clustered',
    Assigned: 'assigned',
    'Rescue In Progress': 'in-progress',
    Rescued: 'rescued',
    Closed: 'closed',
    Rejected: 'rejected',
  };
  return map[status] || slug(status);
}

export function missionTone(status) {
  const map = {
    Approved: 'assigned',
    'En Route': 'approaching',
    'On Scene': 'approaching',
    'In Progress': 'in-progress',
    Completed: 'rescued',
    Cancelled: 'rejected',
  };
  return map[status] || slug(status);
}

export function relativeTime(value) {
  if (!value) return '—';
  const timestamp = new Date(value).getTime();
  if (Number.isNaN(timestamp)) return '—';
  const diffMs = timestamp - Date.now();
  const abs = Math.abs(diffMs);
  const formatter = new Intl.RelativeTimeFormat('en', { numeric: 'auto' });
  if (abs < 60 * 1000) return 'just now';
  if (abs < 60 * 60 * 1000) return formatter.format(Math.round(diffMs / 60000), 'minute');
  if (abs < 24 * 60 * 60 * 1000) return formatter.format(Math.round(diffMs / 3600000), 'hour');
  if (abs < 7 * 24 * 60 * 60 * 1000) return formatter.format(Math.round(diffMs / 86400000), 'day');
  return new Date(value).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
}

export function formatTime(value) {
  if (!value) return '—';
  return new Date(value).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
}

export function formatDateTime(value) {
  if (!value) return '—';
  return new Date(value).toLocaleString('en-GB', {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function formatNumber(value, options = {}) {
  return new Intl.NumberFormat('en-US', options).format(Number(value) || 0);
}

export function citizenStepIndex(request, mission) {
  if (!request) return 0;
  if (request.status === 'Closed') return 6;
  if (request.status === 'Rescued') return 5;
  if (request.status === 'Rescue In Progress' || mission?.status === 'In Progress') return 4;
  if (mission?.status === 'En Route' || mission?.status === 'On Scene') return 3;
  if (
    request.status === 'Assigned' ||
    mission ||
    (request.missionCode && mission?.status === 'Approved') ||
    mission?.status === 'Approved'
  ) {
    return 2;
  }
  if (request.status === 'Verified' || request.status === 'Clustered') return 1;
  return 0;
}

export function clusterScoreBand(score) {
  const value = Number(score) || 0;
  if (value >= 80) return 'Critical';
  if (value >= 65) return 'High';
  if (value >= 45) return 'Medium';
  return 'Low';
}

export function formatSkills(value, limit = 2) {
  if (Array.isArray(value)) return value.slice(0, limit).join(' · ');
  return String(value || '')
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean)
    .slice(0, limit)
    .join(' · ');
}

export const KNOWN_AREAS = [
  { name: 'Bharalumukh', city: 'Guwahati', lat: 26.156, lng: 91.735 },
  { name: 'Kankarbagh', city: 'Patna', lat: 25.6, lng: 85.17 },
  { name: 'Vyttila', city: 'Kochi', lat: 9.965, lng: 76.321 },
  { name: 'Kurla', city: 'Mumbai', lat: 19.07, lng: 72.88 },
  { name: 'Behala', city: 'Kolkata', lat: 22.498, lng: 88.313 },
  { name: 'Velachery', city: 'Chennai', lat: 12.98, lng: 80.22 },
  { name: 'Badambadi', city: 'Cuttack', lat: 20.475, lng: 85.872 },
  { name: 'Kamalabari', city: 'Majuli', lat: 26.95, lng: 94.17 },
  { name: 'Kuttanad', city: 'Alappuzha', lat: 9.4, lng: 76.4 },
  { name: 'Sundarbans', city: 'South 24 Parganas', lat: 21.95, lng: 88.9 },
];

export function nearestAreaName(lat, lng) {
  let best = null;
  for (const area of KNOWN_AREAS) {
    const d = ((area.lat - lat) * 111) ** 2 + ((area.lng - lng) * 102) ** 2;
    if (!best || d < best.d) best = { ...area, d };
  }
  if (!best) return 'India';
  return best.d < 300
    ? `${best.name}, ${best.city}`
    : `Custom location · ${Number(lat).toFixed(4)}, ${Number(lng).toFixed(4)}`;
}

export function pct(value, total) {
  if (!total) return 0;
  return Math.max(0, Math.min(100, Math.round((Number(value) / Number(total)) * 100)));
}

export function nextMissionStatuses(status) {
  const map = {
    Approved: ['En Route', 'Cancelled'],
    'En Route': ['On Scene', 'In Progress', 'Cancelled'],
    'On Scene': ['In Progress', 'Completed', 'Cancelled'],
    'In Progress': ['Completed', 'Cancelled'],
  };
  return map[status] || [];
}

export function uniqueBy(list, key) {
  const seen = new Set();
  return list.filter((item) => {
    const value = item[key];
    if (seen.has(value)) return false;
    seen.add(value);
    return true;
  });
}


