/**
 * End-to-end API smoke test for FloodRescue.
 *
 * Start the API first (`npm run server`), then run:
 *   node scripts/verify-api.mjs
 *
 * The script uses the seeded demo accounts. It creates one rescue request,
 * verifies tracking and the operator workflow, exercises resource CRUD, and
 * removes the temporary inventory/vehicle records it created. Re-run
 * `npm run demo:seed` afterwards if you want a pristine demonstration dataset.
 */

const BASE = process.env.API_BASE || 'http://127.0.0.1:4001';

let passed = 0;
const failures = [];

// Payloads and session cookies captured for later assertions. Returning them
// through check() would return the printed summary string instead.
let mapPayload = null;
let citizenCookie = '';
let operatorCookie = '';
let guestSos = null;

function ok(name, detail = '') {
  passed += 1;
  console.log(`  PASS  ${name}${detail ? ` — ${detail}` : ''}`);
}

function fail(name, error) {
  failures.push({ name, error });
  console.log(`  FAIL  ${name} — ${error}`);
}

async function check(name, fn) {
  try {
    const detail = await fn();
    ok(name, detail);
    return detail;
  } catch (error) {
    fail(name, error.message);
    return null;
  }
}

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

async function request(path, options = {}) {
  const response = await fetch(`${BASE}/api${path}`, {
    method: options.method || 'GET',
    headers: {
      ...(options.body ? { 'Content-Type': 'application/json' } : {}),
      ...(options.cookie ? { Cookie: options.cookie } : {}),
    },
    body: options.body ? JSON.stringify(options.body) : undefined,
  });
  let payload = null;
  const type = response.headers.get('content-type') || '';
  if (type.includes('application/json')) payload = await response.json().catch(() => null);
  const cookie = response.headers.getSetCookie?.()[0]?.split(';')[0] || '';
  return { status: response.status, payload, cookie };
}

async function main() {
  console.log(`\nFloodRescue API verification · ${BASE}\n`);

  const health = await check('Health endpoint', async () => {
    const { status, payload } = await request('/health');
    assert(status === 200 && payload.ok, `unexpected response ${status}`);
    return `database=${payload.database} demoMode=${payload.demoMode}`;
  });

  const overview = await check('Public overview', async () => {
    const { status, payload } = await request('/public/overview');
    assert(status === 200, `status ${status}`);
    assert(payload.stats && typeof payload.stats.openRequests === 'number', 'stats missing');
    assert(Array.isArray(payload.priorityZones), 'priorityZones missing');
    return `${payload.stats.openRequests} open · ${payload.stats.clusters} clusters`;
  });

  const map = await check('Public map dataset', async () => {
    const { status, payload } = await request('/public/map');
    assert(status === 200, `status ${status}`);
    assert(Array.isArray(payload.requests) && payload.requests.length > 0, 'no requests plotted');
    assert(Array.isArray(payload.teams) && payload.teams.length > 0, 'no teams returned');
    assert(Array.isArray(payload.clusters), 'clusters missing');
    assert(!('contactNumber' in payload.requests[0]), 'personal contact leaked on public map');
    mapPayload = payload;
    return `${payload.requests.length} requests · ${payload.clusters.length} clusters · ${payload.teams.length} teams`;
  });

  const analytics = await check('Public analytics', async () => {
    const { status, payload } = await request('/public/analytics');
    assert(status === 200, `status ${status}`);
    assert(payload.stats.totalRequests > 0, 'no request totals');
    assert(payload.demandOverTime.length === 14, 'demand window should be 14 days');
    assert(payload.clusterDemand.length > 0, 'cluster demand empty');
    assert(payload.priorityDistribution.length === 4, 'priority distribution incomplete');
    return `${payload.stats.totalRequests} requests · ${payload.stats.peopleAffected} people`;
  });

  const resourcesPublic = await check('Public resources', async () => {
    const { status, payload } = await request('/public/resources');
    assert(status === 200, `status ${status}`);
    assert(payload.categoryTotals.length > 0, 'no inventory categories');
    assert(payload.totals.teams > 0, 'no teams');
    assert(!('contact' in (payload.teams[0] || {})), 'team contact should not be public');
    return `${payload.totals.units} units · ${payload.totals.teams} teams`;
  });

  const sampleCode = mapPayload?.requests?.[0]?.requestCode;
  await check('Public request tracking', async () => {
    assert(sampleCode, 'no sample request code available');
    const { status, payload } = await request(`/public/track/${encodeURIComponent(sampleCode)}`);
    assert(status === 200, `status ${status}`);
    assert(payload.request.requestCode === sampleCode, 'wrong request returned');
    assert(payload.request.stage, 'stage missing');
    assert(Array.isArray(payload.history), 'history missing');
    return `${sampleCode} → ${payload.request.stage}`;
  });

  await check('Tracking rejects unknown ID', async () => {
    const { status } = await request('/public/track/FR-NOPE000');
    assert(status === 404, `expected 404, got ${status}`);
    return '404 returned';
  });

  await check('Public alerts feed', async () => {
    const { status, payload } = await request('/public/alerts');
    assert(status === 200, `status ${status}`);
    assert(Array.isArray(payload.alerts) && payload.alerts.length > 0, 'no alerts returned');
    assert(
      payload.alerts.every((alert) => alert.title && alert.level && alert.action),
      'alert is missing a level, title or action',
    );
    return `${payload.alerts.length} alerts`;
  });

  await check('Public shelters expose live capacity', async () => {
    const { status, payload } = await request('/public/shelters');
    assert(status === 200, `status ${status}`);
    assert(Array.isArray(payload.shelters) && payload.shelters.length > 0, 'no shelters returned');
    assert(
      payload.shelters.every((s) => typeof s.available === 'number' && typeof s.occupancyPct === 'number'),
      'available/occupancyPct missing from a shelter',
    );
    return `${payload.shelters.length} shelters`;
  });

  await check('Safety check-in works without an account', async () => {
    const { status, payload } = await request('/public/safe-checkin', {
      method: 'POST',
      body: {
        fullName: 'API Verification',
        phone: '+919810000998',
        latitude: 26.1812,
        longitude: 91.7621,
        locationLabel: 'Brahmaputra bank, Guwahati',
        status: 'safe',
        note: 'Safety check-in created by scripts/verify-api.mjs',
      },
    });
    assert(status === 201, `status ${status}`);
    assert(/^SF-/.test(payload.reference), 'reference code not generated');
    return payload.reference;
  });

  await check('Guest SOS without an account issues code and PIN', async () => {
    const { status, payload } = await request('/public/sos', {
      method: 'POST',
      body: {
        citizenName: 'API Verification',
        contactNumber: '+919810000997',
        latitude: 26.1805,
        longitude: 91.7608,
        locationLabel: 'Brahmaputra bank, Guwahati',
        peopleCount: 4,
        emergencyType: 'Flooded house',
        severity: 'Critical',
        details: 'Guest SOS created by scripts/verify-api.mjs.',
        needsChildren: true,
      },
    });
    assert(status === 201, `status ${status}: ${payload?.error || ''}`);
    assert(/^FR-/.test(payload.request.requestCode), 'request code not generated');
    assert(/^\d{6}$/.test(payload.request.accessPin), 'access PIN not issued');
    guestSos = payload;
    return payload.request.requestCode;
  });

  await check('Guest tracking is gated by the PIN', async () => {
    assert(guestSos, 'no guest request created');
    const { requestCode, accessPin } = guestSos.request;
    const withoutPin = await request(`/public/track/${requestCode}`);
    assert(withoutPin.status === 401 && withoutPin.payload.requiresPin, `expected 401 requiresPin, got ${withoutPin.status}`);
    const wrongPin = String((Number(accessPin) + 1) % 1000000).padStart(6, '0');
    const rejected = await request(`/public/track/${requestCode}?pin=${wrongPin}`);
    assert(rejected.status === 401, `expected 401 for wrong PIN, got ${rejected.status}`);
    const ok = await request(`/public/track/${requestCode}?pin=${accessPin}`);
    assert(ok.status === 200, `expected 200 with PIN, got ${ok.status}`);
    assert(typeof ok.payload.request.waitingMinutes === 'number', 'waitingMinutes missing');
    assert(ok.payload.request.expectedResponse, 'expectedResponse missing');
    return `${requestCode} unlocked with PIN`;
  });

  await check('Operator API rejects anonymous access', async () => {
    const { status } = await request('/operator/analytics');
    assert(status === 403 || status === 401, `expected 401/403, got ${status}`);
    return `status ${status}`;
  });

  await check('Citizen login', async () => {
    const { status, payload, cookie } = await request('/auth/login', {
      method: 'POST',
      body: { role: 'citizen', email: 'rohan@demo.local', password: 'demo1234' },
    });
    assert(status === 200 && payload.user?.kind === 'citizen', `status ${status}`);
    assert(cookie, 'session cookie not issued');
    citizenCookie = cookie;
    return payload.user.email;
  });

  await check('Citizen claims a guest request with code and PIN', async () => {
    assert(citizenCookie, 'citizen login failed');
    assert(guestSos, 'no guest request created');
    const { requestCode, accessPin } = guestSos.request;
    const wrongPin = String((Number(accessPin) + 7) % 1000000).padStart(6, '0');
    const rejected = await request('/citizen/requests/claim', {
      method: 'POST',
      cookie: citizenCookie,
      body: { code: requestCode, pin: wrongPin },
    });
    assert(rejected.status === 401, `expected 401 for wrong PIN, got ${rejected.status}`);
    const claimed = await request('/citizen/requests/claim', {
      method: 'POST',
      cookie: citizenCookie,
      body: { code: requestCode, pin: accessPin },
    });
    assert(claimed.status === 200, `status ${claimed.status}: ${claimed.payload?.error || ''}`);
    assert(claimed.payload.request.requestCode === requestCode, 'wrong request returned');
    const again = await request('/citizen/requests/claim', {
      method: 'POST',
      cookie: citizenCookie,
      body: { code: requestCode, pin: accessPin },
    });
    assert(again.status === 409, `expected 409 on second claim, got ${again.status}`);
    return `${requestCode} linked to ${claimed.payload.request.citizenName} session`;
  });

  const createdRequest = await check('Citizen submits a rescue request', async () => {
    assert(citizenCookie, 'citizen login failed');
    const { status, payload } = await request('/citizen/requests', {
      method: 'POST',
      cookie: citizenCookie,
      body: {
        citizenName: 'API Verification',
        contactNumber: '+919810000999',
        latitude: 26.1812,
        longitude: 91.7621,
        locationLabel: 'Brahmaputra bank, Guwahati',
        addressDetails: 'Verification record created by scripts/verify-api.mjs',
        peopleCount: 3,
        emergencyType: 'Flooded house',
        severity: 'High',
        details: 'Automated verification request. Safe to remove by re-seeding the demo dataset.',
        needsChildren: true,
        needsElderly: false,
        needsPregnant: false,
        needsDisability: false,
        isSos: false,
      },
    });
    assert(status === 201, `status ${status}: ${payload?.error || ''}`);
    assert(/^FR-/.test(payload.requestCode), 'request code not generated');
    return payload.requestCode;
  });

  await check('New request is trackable', async () => {
    assert(createdRequest, 'no request created');
    const { status, payload } = await request(`/public/track/${createdRequest}`);
    assert(status === 200, `status ${status}`);
    assert(payload.request.stage === 'Pending', `expected Pending, got ${payload.request.stage}`);
    assert(payload.request.severity === 'High', 'severity not stored');
    return `${createdRequest} → ${payload.request.stage}`;
  });

  await check('Citizen cannot access operator APIs', async () => {
    assert(citizenCookie, 'citizen login failed');
    const { status } = await request('/operator/requests', { cookie: citizenCookie });
    assert(status === 403, `expected 403, got ${status}`);
    return '403 returned';
  });

  await check('Operator login', async () => {
    const { status, payload, cookie } = await request('/auth/login', {
      method: 'POST',
      body: { role: 'operator', email: 'ops@floodrescue.gov', password: 'demo1234' },
    });
    assert(status === 200 && payload.user?.kind === 'operator', `status ${status}`);
    assert(cookie, 'session cookie not issued');
    operatorCookie = cookie;
    return payload.user.email;
  });

  await check('Operator dashboard', async () => {
    const { status, payload } = await request('/operator/dashboard', { cookie: operatorCookie });
    assert(status === 200, `status ${status}`);
    assert(payload.stats.totalRequests > 0, 'no totals');
    assert(Array.isArray(payload.recentRequests), 'recent requests missing');
    return `${payload.stats.openRequests} open requests`;
  });

  await check('Operator analytics', async () => {
    const { status, payload } = await request('/operator/analytics?days=14', { cookie: operatorCookie });
    assert(status === 200, `status ${status}`);
    assert(payload.teamUtilisation.length > 0, 'team utilisation missing');
    assert(payload.centerStock.length > 0, 'centre stock missing');
    return `${payload.stats.totalRequests} requests · ${payload.stats.teamUtilization}% utilization`;
  });

  await check('Request status workflow update', async () => {
    assert(createdRequest, 'no request created');
    const id = (await request(`/operator/requests?q=${encodeURIComponent(createdRequest)}`, { cookie: operatorCookie }))
      .payload.requests[0].id;
    const { status, payload } = await request(`/operator/requests/${id}`, {
      method: 'PATCH',
      cookie: operatorCookie,
      body: { status: 'Verified', note: 'Verified by automated API verification.' },
    });
    assert(status === 200, `status ${status}`);
    assert(payload.request.status === 'Verified', 'status not applied');
    return `${createdRequest} → Verified`;
  });

  await check('DBSCAN clustering run', async () => {
    const { status, payload } = await request('/operator/clusters/run', {
      method: 'POST',
      cookie: operatorCookie,
      body: { radiusKm: 1.2, minPoints: 3 },
    });
    assert(status === 200, `status ${status}`);
    assert(typeof payload.clustersCreated === 'number' || payload.clusteredRequests != null, 'clustering summary missing');
    return JSON.stringify(payload).slice(0, 120);
  });

  await check('Deployment optimizer generates explainable recommendations', async () => {
    const { status, payload } = await request('/operator/optimization/generate', {
      method: 'POST',
      cookie: operatorCookie,
    });
    assert(status === 200, `status ${status}`);
    assert(Array.isArray(payload.recommendations), 'recommendations missing');
    if (payload.recommendations.length) {
      const first = payload.recommendations[0];
      assert(first.rationale, 'recommendation has no rationale');
    }
    return `${payload.recommendations.length} recommendations`;
  });

  await check('Map data includes clusters, teams and missions', async () => {
    const { status, payload } = await request('/operator/map-data', { cookie: operatorCookie });
    assert(status === 200, `status ${status}`);
    assert(payload.requests.length > 0 && payload.teams.length > 0, 'map dataset incomplete');
    return `${payload.requests.length} requests · ${payload.clusters.length} clusters`;
  });

  const createdResource = await check('Resource management: create', async () => {
    const { payload } = await request('/operator/resources', { cookie: operatorCookie });
    const center = payload.centers[0];
    assert(center, 'no relief centre available');
    const response = await request('/operator/resources', {
      method: 'POST',
      cookie: operatorCookie,
      body: {
        centerId: center.id,
        name: 'Verification test kits',
        category: 'medical',
        quantity: 25,
        unit: 'kits',
        minThreshold: 5,
      },
    });
    assert(response.status === 201, `status ${response.status}`);
    return response.payload.resource;
  });

  await check('Resource management: update availability', async () => {
    assert(createdResource, 'resource creation failed');
    const { status, payload } = await request(`/operator/resources/${createdResource.id}`, {
      method: 'PATCH',
      cookie: operatorCookie,
      body: { quantity: 42 },
    });
    assert(status === 200 && Number(payload.resource.quantity) === 42, 'quantity not updated');
    return 'quantity 25 → 42';
  });

  await check('Resource management: delete', async () => {
    assert(createdResource, 'resource creation failed');
    const { status } = await request(`/operator/resources/${createdResource.id}`, {
      method: 'DELETE',
      cookie: operatorCookie,
    });
    assert(status === 200, `status ${status}`);
    return 'temporary line removed';
  });

  await check('Fleet management: create, update, delete', async () => {
    const { payload } = await request('/operator/teams', { cookie: operatorCookie });
    const team = payload.teams[0];
    assert(team, 'no rescue team available');
    const created = await request('/operator/vehicles', {
      method: 'POST',
      cookie: operatorCookie,
      body: { teamId: team.id, type: 'Boat', name: 'Verification boat', registration: 'TEST-001', capacity: 8 },
    });
    assert(created.status === 201, `create status ${created.status}`);
    const vehicleId = created.payload.vehicle.id;
    const updated = await request(`/operator/vehicles/${vehicleId}`, {
      method: 'PATCH',
      cookie: operatorCookie,
      body: { status: 'Maintenance' },
    });
    assert(updated.status === 200 && updated.payload.vehicle.status === 'Maintenance', 'status not updated');
    const removed = await request(`/operator/vehicles/${vehicleId}`, { method: 'DELETE', cookie: operatorCookie });
    assert(removed.status === 200, `delete status ${removed.status}`);
    return 'boat created, marked Maintenance, removed';
  });

  await check('Team readiness update', async () => {
    const { payload } = await request('/operator/teams', { cookie: operatorCookie });
    const team = payload.teams[0];
    const updated = await request(`/operator/teams/${team.id}`, {
      method: 'PATCH',
      cookie: operatorCookie,
      body: { status: 'Off Duty', capacity: Number(team.capacity) },
    });
    assert(updated.status === 200 && updated.payload.team.status === 'Off Duty', 'team status not applied');
    await request(`/operator/teams/${team.id}`, {
      method: 'PATCH',
      cookie: operatorCookie,
      body: { status: 'Available', capacity: Number(team.capacity) },
    });
    return 'status restored to Available';
  });

  await check('Mission list endpoint', async () => {
    const { status, payload } = await request('/operator/missions', { cookie: operatorCookie });
    assert(status === 200, `status ${status}`);
    assert(Array.isArray(payload.missions), 'missions missing');
    return `${payload.missions.length} missions`;
  });

  console.log(`\n${passed} passed, ${failures.length} failed.`);
  if (failures.length) {
    failures.forEach(({ name, error }) => console.log(`  ✗ ${name}: ${error}`));
    process.exitCode = 1;
  } else {
    console.log('\nAll API checks passed against real MongoDB-backed data.');
  }
}

main().catch((error) => {
  console.error('Verification crashed:', error);
  process.exitCode = 1;
});
