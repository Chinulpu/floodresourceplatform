#!/usr/bin/env node
'use strict';

/**
 * End-to-end workflow test for the FloodGrid platform.
 *
 * The test resets the database to a fresh DEMO DATA scenario, starts the Express
 * API on an ephemeral port, and drives the real HTTP endpoints exactly like the
 * browser clients do:
 *
 *   citizen register -> submit requests -> operator verify -> DBSCAN clustering
 *   -> manual merge -> priority recommendations -> operator approval -> mission
 *   lifecycle -> citizen tracking -> notifications.
 *
 * Run with: npm run test:workflow
 */

const assert = require('node:assert/strict');
const { once } = require('node:events');

const { seedDatabase } = require('../server/seed');
const { db } = require('../server/db');
const { app } = require('../server/index');

function createClient(baseUrl) {
  let cookie = '';
  return async function request(method, endpoint, body) {
    const headers = {};
    if (cookie) headers.cookie = cookie;
    let payload = body;
    if (body !== undefined && body !== null) {
      headers['content-type'] = 'application/json';
      payload = JSON.stringify(body);
    }
    const response = await fetch(`${baseUrl}${endpoint}`, { method, headers, body: payload });
    const setCookies = typeof response.headers.getSetCookie === 'function' ? response.headers.getSetCookie() : [];
    if (setCookies.length) cookie = setCookies.map((value) => value.split(';')[0]).join('; ');
    const text = await response.text();
    let json = null;
    try {
      json = text ? JSON.parse(text) : null;
    } catch {
      json = null;
    }
    return { status: response.status, body: json, text, headers: response.headers };
  };
}

function expectStatus(response, expected, label) {
  if (response.status !== expected) {
    throw new Error(
      `${label}: expected HTTP ${expected}, received ${response.status}. Body: ${response.text.slice(0, 500)}`,
    );
  }
}

function header(title) {
  console.log(`\n> ${title}`);
}

function pass(message) {
  console.log(`  [ok] ${message}`);
}

function requestPayload(spec) {
  return {
    contactNumber: '+919900000099',
    latitude: spec.latitude,
    longitude: spec.longitude,
    locationLabel: spec.locationLabel,
    addressDetails: spec.addressDetails || 'Workflow test address, Mumbai',
    peopleCount: spec.peopleCount,
    emergencyType: spec.emergencyType,
    severity: spec.severity,
    details: spec.details || 'Automated end-to-end workflow test request.',
    needsChildren: Boolean(spec.needsChildren),
    needsElderly: Boolean(spec.needsElderly),
    needsPregnant: Boolean(spec.needsPregnant),
    needsDisability: Boolean(spec.needsDisability),
    isSos: Boolean(spec.isSos),
  };
}

async function main() {
  header('Resetting database to a clean DEMO DATA scenario');
  const seeded = seedDatabase({ reset: true, force: true });
  assert.equal(seeded.requests, 42, 'demo seed should create 42 requests');
  assert.equal(seeded.clusters, 5, 'demo seed should create 5 clusters');
  assert.equal(seeded.isolated, 5, 'demo seed should leave 5 isolated requests');
  assert.equal(seeded.teams, 6, 'demo seed should create 6 teams');
  assert.equal(seeded.missions, 1, 'demo seed should create exactly 1 live mission');
  pass('42 requests, 5 clusters, 5 isolated requests, 6 teams, 1 mission');

  for (const table of [
    'emergency_clusters',
    'rescue_missions',
    'recommendations',
    'resource_allocations',
    'notifications',
    'request_status_history',
  ]) {
    const unlabeled = db.prepare(`SELECT COUNT(*) AS count FROM ${table} WHERE is_demo = 0`).get().count;
    assert.equal(unlabeled, 0, `seeded ${table} rows should all be labelled DEMO DATA`);
  }
  pass('every seeded cluster, mission, allocation, notification and history row is labelled DEMO DATA');

  const httpServer = app.listen(0);
  await once(httpServer, 'listening');
  const baseUrl = `http://127.0.0.1:${httpServer.address().port}`;
  const citizen = createClient(baseUrl);
  const operator = createClient(baseUrl);

  try {
    header('Health, public overview and citizen registration');
    const health = await citizen('GET', '/api/health');
    expectStatus(health, 200, 'health check');
    assert.equal(health.body.ok, true);
    assert.equal(health.body.demoMode, true);
    pass('API health is green and demo mode is active');

    const overview = await citizen('GET', '/api/public/overview');
    expectStatus(overview, 200, 'public overview');
    assert.ok(overview.body.stats.openRequests > 0, 'public overview should report open demand');
    assert.ok(Array.isArray(overview.body.priorityZones), 'public overview should include priority zones');
    pass(`public overview reports ${overview.body.stats.openRequests} open requests and ${overview.body.stats.clusters} clusters`);

    const email = `workflow.${Date.now()}@example.test`;
    const registration = await citizen('POST', '/api/auth/register', {
      fullName: 'Workflow Test Citizen',
      email,
      phone: '+919900000099',
      password: 'workflow1234',
    });
    expectStatus(registration, 201, 'citizen registration');
    assert.equal(registration.body.user.kind, 'citizen');
    assert.equal(registration.body.user.email, email);

    const me = await citizen('GET', '/api/auth/me');
    expectStatus(me, 200, 'citizen session');
    assert.equal(me.body.user.email, email);
    pass(`registered and authenticated ${email}`);

    const emptySummary = await citizen('GET', '/api/citizen/summary');
    expectStatus(emptySummary, 200, 'empty citizen summary');
    assert.equal(emptySummary.body.totalRequests, 0);
    pass('new citizen starts with an empty request history');

    header('Submitting rescue requests through the citizen API');
    const clusterSpecs = [
      {
        latitude: 24.965,
        longitude: 91.965,
        locationLabel: 'Workflow Test Sector A',
        peopleCount: 4,
        emergencyType: 'Medical emergency',
        severity: 'Critical',
        needsElderly: true,
        isSos: true,
      },
      {
        latitude: 24.9662,
        longitude: 91.9664,
        locationLabel: 'Workflow Test Sector A',
        peopleCount: 4,
        emergencyType: 'Trapped in a building',
        severity: 'Critical',
        needsChildren: true,
      },
      {
        latitude: 24.9641,
        longitude: 91.9668,
        locationLabel: 'Workflow Test Sector A',
        peopleCount: 4,
        emergencyType: 'Flooded house',
        severity: 'Critical',
        needsDisability: true,
      },
    ];
    const isolatedSpec = {
      latitude: 25.06,
      longitude: 91.68,
      locationLabel: 'Workflow Test Isolated Point',
      peopleCount: 2,
      emergencyType: 'Family stranded',
      severity: 'High',
    };

    const submitted = [];
    for (const spec of [...clusterSpecs, isolatedSpec]) {
      const response = await citizen('POST', '/api/citizen/requests', requestPayload(spec));
      expectStatus(response, 201, `submit request at ${spec.locationLabel}`);
      assert.match(response.body.requestCode, /^FR-/, 'request should receive a human-readable code');
      assert.equal(response.body.request.status, 'Submitted');
      submitted.push({ id: response.body.id, code: response.body.requestCode, spec });
    }
    assert.equal(new Set(submitted.map((item) => item.code)).size, 4, 'request codes should be unique');
    assert.equal(submitted[0].spec.isSos, true);
    pass(`submitted 4 requests with unique IDs: ${submitted.map((item) => item.code).join(', ')}`);

    const sosRequest = await citizen('GET', `/api/citizen/requests/${submitted[0].code}`);
    expectStatus(sosRequest, 200, 'citizen SOS request detail');
    assert.equal(sosRequest.body.request.priority, 'Urgent');
    assert.match(sosRequest.body.history[0].note, /SOS/i);
    pass('SOS request is flagged Urgent and its history records the emergency alert');

    const citizenList = await citizen('GET', '/api/citizen/requests');
    expectStatus(citizenList, 200, 'citizen request list');
    assert.equal(citizenList.body.requests.length, 4);
    const citizenSummary = await citizen('GET', '/api/citizen/summary');
    assert.equal(citizenSummary.body.activeRequests, 4);
    assert.equal(citizenSummary.body.peopleInRequests, 14);
    pass('citizen portal lists all 4 active requests and 14 people');

    header('Operator search, verification and priority controls');
    const operatorLogin = await operator('POST', '/api/auth/login', {
      email: 'ops@floodrescue.gov',
      password: 'demo1234',
      role: 'operator',
    });
    expectStatus(operatorLogin, 200, 'operator login');
    assert.equal(operatorLogin.body.user.kind, 'operator');
    assert.equal(operatorLogin.body.user.isDemo, true);
    pass('operator signed in with the demo commander account');

    const search = await operator('GET', `/api/operator/requests?q=${encodeURIComponent(submitted[0].code)}`);
    expectStatus(search, 200, 'operator request search');
    assert.equal(search.body.requests.length, 1);
    assert.equal(search.body.requests[0].id, submitted[0].id);
    pass('operator full-text search finds the new request by code');

    const criticalFilter = await operator('GET', '/api/operator/requests?severity=Critical&limit=200');
    expectStatus(criticalFilter, 200, 'operator severity filter');
    assert.ok(criticalFilter.body.requests.some((request) => request.id === submitted[0].id));
    pass('severity filtering includes the critical workflow requests');

    for (const item of submitted) {
      const verify = await operator('POST', `/api/operator/requests/${item.id}/verify`);
      expectStatus(verify, 200, `verify request ${item.code}`);
      assert.equal(verify.body.request.status, 'Verified');
    }
    const repeatVerify = await operator('POST', `/api/operator/requests/${submitted[0].id}/verify`);
    expectStatus(repeatVerify, 409, 'repeat verification should be rejected');
    pass('all 4 requests verified; repeat verification correctly returns 409');

    const priorityUpdate = await operator('PATCH', `/api/operator/requests/${submitted[1].id}`, {
      priority: 'High',
      note: 'Workflow test: priority raised after operator triage.',
    });
    expectStatus(priorityUpdate, 200, 'priority update');
    assert.equal(priorityUpdate.body.request.priority, 'High');
    const priorityDetail = await operator('GET', `/api/operator/requests/${submitted[1].id}`);
    assert.ok(
      priorityDetail.body.history.some((entry) => /Priority changed from .* to High/.test(entry.note || '')),
      'priority change should be recorded in request history',
    );
    pass('operator priority change is persisted and written to request history');

    header('DBSCAN clustering and cluster detail');
    const clustering = await operator('POST', '/api/operator/clusters/run', { radiusKm: 1.2, minPoints: 3 });
    expectStatus(clustering, 200, 'DBSCAN clustering run');
    assert.equal(clustering.body.params.algorithm, 'DBSCAN · Haversine distance');
    assert.ok(clustering.body.isolatedRequests >= 1, 'DBSCAN should report isolated requests');
    pass(
      `DBSCAN created ${clustering.body.clusters.length} clusters in ${clustering.body.elapsedMs} ms; ${clustering.body.isolatedRequests} isolated`,
    );

    const clusterIds = new Set();
    for (const item of submitted.slice(0, 3)) {
      const detail = await operator('GET', `/api/operator/requests/${item.id}`);
      expectStatus(detail, 200, `request detail ${item.code}`);
      assert.equal(detail.body.request.status, 'Clustered');
      assert.ok(detail.body.cluster, 'request should be attached to a cluster');
      clusterIds.add(detail.body.cluster.id);
    }
    assert.equal(clusterIds.size, 1, 'the 3 nearby requests should belong to one cluster');
    const newClusterId = [...clusterIds][0];

    const isolatedDetail = await operator('GET', `/api/operator/requests/${submitted[3].id}`);
    expectStatus(isolatedDetail, 200, 'isolated request detail');
    assert.equal(isolatedDetail.body.request.status, 'Verified');
    assert.equal(isolatedDetail.body.cluster, null);
    pass(`3 nearby requests clustered together; ${submitted[3].code} remains isolated`);

    const clusterDetail = await operator('GET', `/api/operator/clusters/${newClusterId}`);
    expectStatus(clusterDetail, 200, 'cluster detail');
    const cluster = clusterDetail.body.cluster;
    assert.equal(cluster.requestCount, 3);
    assert.equal(cluster.totalPeople, 12);
    assert.equal(cluster.criticalCount, 3);
    assert.equal(cluster.medicalCount, 1);
    assert.ok(cluster.requiredResources.boats >= 1, 'cluster should require a boat');
    assert.ok(cluster.requiredResources.personnel >= 3, 'cluster should require personnel');
    assert.ok(cluster.requiredResources.medicalKits >= 1, 'cluster should require medical supplies');
    assert.ok(cluster.unmetResources.boats >= 1, 'unmet boat demand should be visible before assignment');
    assert.equal(clusterDetail.body.requests.length, 3);
    assert.equal(clusterDetail.body.missions.length, 0);
    pass(
      `cluster detail: ${cluster.requestCount} requests / ${cluster.totalPeople} people / ${cluster.criticalCount} critical, boats ${cluster.requiredResources.boats}, personnel ${cluster.requiredResources.personnel}, medical kits ${cluster.requiredResources.medicalKits}`,
    );

    header('Manual merge preserving individual request identities');
    const isolatedPool = await operator('GET', '/api/operator/requests?clusterId=isolated&limit=200');
    expectStatus(isolatedPool, 200, 'isolated request pool');
    const mergePartner = isolatedPool.body.requests.find((request) => request.id !== submitted[3].id);
    assert.ok(mergePartner, 'a second isolated request should be available for merging');

    const merge = await operator('POST', '/api/operator/clusters/merge', {
      requestIds: [submitted[3].id, mergePartner.id],
      name: 'Workflow Test Manual Merge',
    });
    expectStatus(merge, 201, 'manual request merge');
    const mergedClusterId = merge.body.cluster.id;
    const mergedDetail = await operator('GET', `/api/operator/clusters/${mergedClusterId}`);
    expectStatus(mergedDetail, 200, 'merged cluster detail');
    assert.equal(mergedDetail.body.cluster.requestCount, 2);
    const mergedIds = new Set(mergedDetail.body.requests.map((request) => request.id));
    assert.deepEqual(mergedIds, new Set([submitted[3].id, mergePartner.id]));
    assert.deepEqual(
      new Set(mergedDetail.body.requests.map((request) => request.requestCode)),
      new Set([submitted[3].code, mergePartner.requestCode]),
    );
    assert.ok(mergedDetail.body.requests.every((request) => request.status === 'Clustered'));
    pass('manual merge keeps both original request IDs and codes intact inside the new cluster');

    header('Priority recommendations and operator approval gate');
    const generated = await operator('POST', '/api/operator/optimization/generate');
    expectStatus(generated, 200, 'generate recommendations');
    assert.ok(generated.body.count > 0, 'optimizer should return recommendations');

    const recommendations = generated.body.recommendations;
    for (let index = 1; index < recommendations.length; index += 1) {
      assert.ok(
        recommendations[index - 1].score >= recommendations[index].score,
        'recommendations should be ordered by descending priority score',
      );
    }
    const reservedTeams = recommendations.map((rec) => rec.recommendedTeamId).filter(Boolean);
    const reservedVehicles = recommendations.map((rec) => rec.recommendedVehicleId).filter(Boolean);
    assert.equal(new Set(reservedTeams).size, reservedTeams.length, 'each recommendation should reserve a distinct team');
    assert.equal(
      new Set(reservedVehicles).size,
      reservedVehicles.length,
      'each recommendation should reserve a distinct vehicle',
    );
    assert.ok(
      recommendations.some((rec) => rec.unmet.length > 0),
      'recommendations should expose unmet demand when teams or stock run out',
    );
    pass(
      `ranked ${recommendations.length} recommendations by score with ${reservedTeams.length} distinct teams, ${reservedVehicles.length} distinct vehicles and explicit unmet demand`,
    );

    const targetRec = recommendations.find(
      (rec) => rec.targetType === 'cluster' && rec.clusterId === newClusterId,
    );
    assert.ok(targetRec, 'the new cluster should receive a recommendation');
    assert.equal(targetRec.canApprove, true, `new cluster recommendation should be approvable: ${JSON.stringify(targetRec.unmet)}`);
    assert.ok(targetRec.recommendedTeamId, 'recommendation should name a team');
    assert.ok(targetRec.recommendedVehicleId, 'recommendation should name a vehicle');
    assert.ok(targetRec.allocations.length > 0, 'recommendation should allocate supplies');
    assert.match(targetRec.rationale, /Priority score \d+(\.\d+)?\/100/);
    assert.match(targetRec.rationale, /capacity/);
    pass(
      `recommendation #${targetRec.rank} proposes ${targetRec.teamName} + ${targetRec.vehicleName} from ${targetRec.centerName} with ${targetRec.allocations.length} supply lines`,
    );

    const preApproval = await operator('GET', `/api/operator/clusters/${newClusterId}`);
    expectStatus(preApproval, 200, 'cluster before approval');
    assert.equal(preApproval.body.cluster.activeMissionCount, 0, 'no mission should exist before approval');
    assert.ok(preApproval.body.requests.every((request) => request.status === 'Clustered'));
    pass('nothing is auto-assigned: cluster and requests remain unassigned until operator approval');

    const approval = await operator('POST', `/api/operator/optimization/${targetRec.id}/approve`);
    expectStatus(approval, 201, 'approve recommendation');
    const mission = approval.body.mission;
    assert.equal(mission.status, 'Approved');
    assert.equal(mission.clusterId, newClusterId);
    assert.equal(mission.teamId, targetRec.recommendedTeamId);
    assert.equal(mission.vehicleId, targetRec.recommendedVehicleId);
    assert.equal(mission.requests.length, 3);
    assert.equal(mission.targetPeople, 12);
    pass(`approval created mission ${mission.missionCode} for ${mission.teamName} and ${mission.requests.length} requests`);

    const assignedRequest = await operator('GET', `/api/operator/requests/${submitted[0].id}`);
    expectStatus(assignedRequest, 200, 'assigned request detail');
    assert.equal(assignedRequest.body.request.status, 'Assigned');
    assert.equal(assignedRequest.body.request.missionId, mission.id);
    assert.equal(assignedRequest.body.request.assignedTeamId, targetRec.recommendedTeamId);

    const fleet = await operator('GET', '/api/operator/teams');
    expectStatus(fleet, 200, 'team and vehicle fleet');
    const assignedTeam = fleet.body.teams.find((team) => team.id === targetRec.recommendedTeamId);
    const assignedVehicle = fleet.body.vehicles.find((vehicle) => vehicle.id === targetRec.recommendedVehicleId);
    assert.equal(assignedTeam.status, 'Assigned');
    assert.equal(assignedVehicle.status, 'In Use');
    pass('requests became Assigned and the team/vehicle were reserved in the fleet inventory');

    header('Mission lifecycle and citizen tracking');
    const invalidTransition = await operator('PATCH', `/api/operator/missions/${mission.id}/status`, {
      status: 'Completed',
      peopleRescued: 12,
    });
    expectStatus(invalidTransition, 409, 'invalid mission transition guard');
    pass('illegal Approved -> Completed transition is rejected with 409');

    const enRoute = await operator('PATCH', `/api/operator/missions/${mission.id}/status`, {
      status: 'En Route',
      note: 'Workflow test crew departed staging area.',
    });
    expectStatus(enRoute, 200, 'mission En Route');
    assert.equal(enRoute.body.mission.status, 'En Route');
    const teamEnRoute = (await operator('GET', '/api/operator/teams')).body.teams.find(
      (team) => team.id === targetRec.recommendedTeamId,
    );
    assert.equal(teamEnRoute.status, 'On Mission');
    pass('mission moved Approved -> En Route and team status is On Mission');

    const inProgress = await operator('PATCH', `/api/operator/missions/${mission.id}/status`, {
      status: 'In Progress',
      note: 'Workflow test rescue operations started.',
    });
    expectStatus(inProgress, 200, 'mission In Progress');
    const inProgressRequest = await operator('GET', `/api/operator/requests/${submitted[0].id}`);
    assert.equal(inProgressRequest.body.request.status, 'Rescue In Progress');
    assert.ok(
      inProgressRequest.body.history.some((entry) => entry.status === 'Rescue In Progress'),
      'request history should record rescue progress',
    );
    pass('mission moved to In Progress and affected requests track Rescue In Progress');

    const completed = await operator('PATCH', `/api/operator/missions/${mission.id}/status`, {
      status: 'Completed',
      peopleRescued: 12,
      note: 'Workflow test: all 12 people evacuated to dry shelter.',
    });
    expectStatus(completed, 200, 'mission Completed');
    assert.equal(completed.body.mission.status, 'Completed');
    assert.equal(completed.body.mission.peopleRescued, 12);
    assert.equal(completed.body.mission.progress, 100);
    assert.ok(completed.body.mission.completedAt, 'mission should record a completion timestamp');
    assert.ok(
      completed.body.mission.allocations.every((allocation) => allocation.status === 'Delivered'),
      'allocated supplies should be marked Delivered on completion',
    );
    pass('mission completed with 12/12 people rescued and supplies delivered');

    const fleetAfter = await operator('GET', '/api/operator/teams');
    const teamAfter = fleetAfter.body.teams.find((team) => team.id === targetRec.recommendedTeamId);
    const vehicleAfter = fleetAfter.body.vehicles.find(
      (vehicle) => vehicle.id === targetRec.recommendedVehicleId,
    );
    assert.equal(teamAfter.status, 'Available');
    assert.equal(vehicleAfter.status, 'Available');
    pass('team and vehicle were released back to Available on completion');

    const tracking = await citizen('GET', `/api/citizen/requests/${submitted[0].code}`);
    expectStatus(tracking, 200, 'citizen rescue tracking');
    assert.equal(tracking.body.request.status, 'Rescued');
    assert.equal(tracking.body.request.missionCode, mission.missionCode);
    assert.equal(tracking.body.mission.status, 'Completed');
    assert.equal(tracking.body.mission.teamName, targetRec.teamName);
    const trackedStatuses = tracking.body.history.map((entry) => entry.status);
    for (const status of ['Submitted', 'Verified', 'Clustered', 'Assigned', 'Rescue In Progress', 'Rescued']) {
      assert.ok(trackedStatuses.includes(status), `citizen history should include ${status}`);
    }
    assert.ok(tracking.body.notifications.length > 0, 'citizen should receive mission notifications');
    assert.ok(
      tracking.body.notifications.some((notification) => /rescue completed/i.test(notification.title)),
      'citizen should receive a rescue-completed notification',
    );
    pass('citizen tracking shows the full status history, mission team and completion notifications');

    const summaryAfter = await citizen('GET', '/api/citizen/summary');
    expectStatus(summaryAfter, 200, 'citizen summary after rescue');
    assert.ok(summaryAfter.body.resolvedRequests >= 1, 'resolved request count should increase');

    const notifications = await citizen('GET', '/api/citizen/notifications');
    expectStatus(notifications, 200, 'citizen notifications');
    assert.ok(notifications.body.notifications.length > 0);
    const firstNotification = notifications.body.notifications[0];
    const markRead = await citizen('POST', `/api/citizen/notifications/${firstNotification.id}/read`);
    expectStatus(markRead, 200, 'mark notification read');
    const readAll = await citizen('POST', '/api/citizen/notifications/read-all');
    expectStatus(readAll, 200, 'mark all notifications read');
    const unreadAfter = await citizen('GET', '/api/citizen/summary');
    assert.equal(unreadAfter.body.unreadNotifications, 0);
    pass('notification read state works for single and bulk actions');

    header('Operator dashboards, map, resources and shelters');
    const dashboard = await operator('GET', '/api/operator/dashboard');
    expectStatus(dashboard, 200, 'operator dashboard');
    assert.ok(dashboard.body.stats.totalRequests >= 46, 'dashboard should include seeded and workflow requests');
    assert.ok(dashboard.body.stats.rescuedPeople >= 12, 'dashboard should include completed rescues');
    assert.ok(Array.isArray(dashboard.body.trend));

    const mapData = await operator('GET', '/api/operator/map-data');
    expectStatus(mapData, 200, 'operator map data');
    for (const key of ['requests', 'clusters', 'teams', 'centers', 'shelters', 'missions']) {
      assert.ok(Array.isArray(mapData.body[key]), `map data should include ${key}`);
    }
    pass(
      `dashboard and map expose ${mapData.body.requests.length} requests, ${mapData.body.clusters.length} clusters, ${mapData.body.teams.length} teams, ${mapData.body.centers.length} centers and ${mapData.body.shelters.length} shelters`,
    );

    const resources = await operator('GET', '/api/operator/resources');
    expectStatus(resources, 200, 'resource inventory');
    assert.equal(resources.body.centers.length, 3);
    assert.equal(resources.body.teams.length, 6);
    assert.equal(resources.body.shelters.length, 5);
    assert.ok(resources.body.centers.every((center) => center.resources.length === 6));
    assert.ok(resources.body.categoryTotals.length >= 6);
    pass('resource centers, six inventory categories, six teams and five shelters are available');

    const shelters = await operator('GET', '/api/operator/shelters');
    expectStatus(shelters, 200, 'shelter list');
    assert.equal(shelters.body.shelters.length, 5);
    assert.ok(shelters.body.shelters.every((shelter) => shelter.isDemo === true));
    pass('shelter occupancy data is intact and labelled DEMO DATA');

    header('Workflow test complete');
    console.log('  All end-to-end checks passed.');
  } finally {
    await new Promise((resolve) => httpServer.close(resolve));
    db.close();
  }
}

main().catch((error) => {
  console.error('\nWorkflow test failed:');
  console.error(error.stack || error.message);
  process.exitCode = 1;
});
