const { db } = require('../db');
const {
  distanceKm,
  severityWeight,
  uid,
  uniqueCode,
  nowIso,
  round,
  camelizeRow,
} = require('../lib/common');

/**
 * Classic DBSCAN using Haversine distance in kilometres.
 * Points: [{ id, latitude, longitude }]
 * Returns { clusters: number[][], noise: number[] } where arrays contain point indices.
 */
function dbscan(points, epsKm, minPts) {
  const labels = new Array(points.length).fill(undefined);
  let clusterIndex = -1;

  const regionQuery = (index) => {
    const neighbors = [];
    for (let i = 0; i < points.length; i += 1) {
      if (
        distanceKm(
          points[index].latitude,
          points[index].longitude,
          points[i].latitude,
          points[i].longitude,
        ) <= epsKm
      ) {
        neighbors.push(i);
      }
    }
    return neighbors;
  };

  for (let i = 0; i < points.length; i += 1) {
    if (labels[i] !== undefined) continue;
    const neighbors = regionQuery(i);
    if (neighbors.length < minPts) {
      labels[i] = -1;
      continue;
    }
    clusterIndex += 1;
    labels[i] = clusterIndex;
    const seedSet = new Set(neighbors);
    const queue = [...neighbors];
    while (queue.length) {
      const current = queue.shift();
      if (labels[current] === -1) labels[current] = clusterIndex;
      if (labels[current] !== undefined) continue;
      labels[current] = clusterIndex;
      const currentNeighbors = regionQuery(current);
      if (currentNeighbors.length >= minPts) {
        for (const neighbor of currentNeighbors) seedSet.add(neighbor);
      }
    }
    for (const seed of seedSet) {
      if (labels[seed] === -1 || labels[seed] === undefined) labels[seed] = clusterIndex;
    }
  }

  const clusters = [];
  const noise = [];
  for (let i = 0; i < labels.length; i += 1) {
    if (labels[i] === -1) noise.push(i);
    else {
      if (!clusters[labels[i]]) clusters[labels[i]] = [];
      clusters[labels[i]].push(i);
    }
  }
  return { clusters: clusters.filter(Boolean), noise };
}

function centroid(requests) {
  const lat = requests.reduce((sum, r) => sum + r.latitude, 0) / requests.length;
  const lng = requests.reduce((sum, r) => sum + r.longitude, 0) / requests.length;
  return { lat, lng };
}

function computeClusterMetrics(requests) {
  const center = centroid(requests);
  let radius = 0;
  for (const request of requests) {
    radius = Math.max(radius, distanceKm(center.lat, center.lng, request.latitude, request.longitude));
  }
  const totalPeople = requests.reduce((sum, r) => sum + r.people_count, 0);
  const criticalCount = requests.filter((r) => r.severity === 'Critical').length;
  const highCount = requests.filter((r) => r.severity === 'High').length;
  const medicalCount = requests.filter((r) => r.emergency_type === 'Medical emergency').length;
  const severitySum = requests.reduce((sum, r) => sum + severityWeight(r.severity), 0);
  const maxSeverity = requests.reduce(
    (best, r) => (severityWeight(r.severity) > severityWeight(best) ? r.severity : best),
    'Low',
  );
  return {
    centerLat: round(center.lat, 6),
    centerLng: round(center.lng, 6),
    radiusKm: round(Math.max(0.12, radius * 1.12), 3),
    requestCount: requests.length,
    totalPeople,
    criticalCount,
    highCount,
    medicalCount,
    avgSeverity: round(severitySum / requests.length, 2),
    maxSeverity,
  };
}

function areaName(requests, index = 0) {
  const counts = new Map();
  for (const request of requests) {
    const [area, city] = String(request.location_label || '')
      .split(',')
      .map((part) => part.trim());
    if (!area) continue;
    const label = city ? `${area} · ${city}` : area;
    counts.set(label, (counts.get(label) || 0) + 1);
  }
  const top = [...counts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0];
  if (top) return top;
  return `Operational sector ${String.fromCharCode(65 + (index % 26))}`;
}

function insertHistory(requestId, status, note, changedBy = 'DBSCAN clustering engine') {
  db.prepare(`
    INSERT INTO request_status_history
      (id, request_id, status, note, changed_by_type, changed_by, created_at, is_demo)
    VALUES (?, ?, ?, ?, 'System', ?, ?, 0)
  `).run(uid('hist_'), requestId, status, note, changedBy, nowIso());
}

function runClustering({ radiusKm = 1.2, minPoints = 3 } = {}) {
  const startedAt = Date.now();
  const epsKm = Math.max(0.1, Math.min(25, Number(radiusKm) || 1.2));
  const minPts = Math.max(2, Math.min(20, Math.floor(Number(minPoints) || 3)));

  const eligible = db
    .prepare(
      `SELECT * FROM rescue_requests
       WHERE status IN ('Submitted', 'Verified', 'Clustered')
       ORDER BY created_at ASC`,
    )
    .all();

  const oldClusterIds = [
    ...new Set(eligible.filter((r) => r.cluster_id).map((r) => r.cluster_id)),
  ];

  const transaction = db.transaction(() => {
    if (eligible.length) {
      db.prepare(
        `UPDATE rescue_requests SET cluster_id = NULL, updated_at = ? WHERE id IN (${eligible
          .map(() => '?')
          .join(',')})`,
      ).run(nowIso(), ...eligible.map((r) => r.id));
    }

    for (const clusterId of oldClusterIds) {
      const missionCount = db
        .prepare('SELECT COUNT(*) AS count FROM rescue_missions WHERE cluster_id = ?')
        .get(clusterId).count;
      const requestCount = db
        .prepare('SELECT COUNT(*) AS count FROM rescue_requests WHERE cluster_id = ?')
        .get(clusterId).count;
      if (missionCount === 0 && requestCount === 0) {
        db.prepare('DELETE FROM emergency_clusters WHERE id = ?').run(clusterId);
      } else {
        refreshClusterStats(clusterId);
      }
    }

    if (!eligible.length) return [];

    const points = eligible.map((r) => ({
      id: r.id,
      latitude: r.latitude,
      longitude: r.longitude,
    }));
    const result = dbscan(points, epsKm, minPts);
    const created = [];

    result.clusters.forEach((indices, index) => {
      const requests = indices.map((i) => eligible[i]);
      const metrics = computeClusterMetrics(requests);
      const clusterId = uid('clu_');
      const clusterCode = uniqueCode(db, 'emergency_clusters', 'cluster_code', 'CL', 5);
      const name = areaName(requests, index);
      const createdAt = nowIso();
      db.prepare(`
        INSERT INTO emergency_clusters
          (id, cluster_code, name, center_lat, center_lng, radius_km, request_count, total_people,
           critical_count, high_count, medical_count, avg_severity, max_severity, score,
           config_radius_km, config_min_points, clustering_method, created_at, updated_at, is_demo)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, 'DBSCAN', ?, ?, 0)
      `).run(
        clusterId,
        clusterCode,
        name,
        metrics.centerLat,
        metrics.centerLng,
        metrics.radiusKm,
        metrics.requestCount,
        metrics.totalPeople,
        metrics.criticalCount,
        metrics.highCount,
        metrics.medicalCount,
        metrics.avgSeverity,
        metrics.maxSeverity,
        epsKm,
        minPts,
        createdAt,
        createdAt,
      );

      const updateRequest = db.prepare(
        `UPDATE rescue_requests
         SET cluster_id = ?, status = 'Clustered', updated_at = ?
         WHERE id = ?`,
      );
      for (const request of requests) {
        updateRequest.run(clusterId, createdAt, request.id);
        insertHistory(
          request.id,
          'Clustered',
          `Assigned to ${clusterCode} · ${name} by density-based clustering (${epsKm} km radius, min ${minPts}).`,
        );
      }
      created.push(clusterId);
    });

    return created;
  });

  const clusterIds = transaction();
  const clusters = clusterIds.map((id) => camelizeRow(db.prepare('SELECT * FROM emergency_clusters WHERE id = ?').get(id)));
  const noiseIds = eligible
    .filter((r) => {
      const current = db.prepare('SELECT cluster_id FROM rescue_requests WHERE id = ?').get(r.id);
      return !current.cluster_id;
    })
    .map((r) => r.id);

  return {
    clusters,
    clusteredRequests: eligible.length - noiseIds.length,
    isolatedRequests: noiseIds.length,
    elapsedMs: Date.now() - startedAt,
    params: { radiusKm: epsKm, minPoints: minPts, algorithm: 'DBSCAN · Haversine distance' },
  };
}

function refreshClusterStats(clusterId) {
  const cluster = db.prepare('SELECT * FROM emergency_clusters WHERE id = ?').get(clusterId);
  if (!cluster) return null;
  const requests = db.prepare('SELECT * FROM rescue_requests WHERE cluster_id = ?').all(clusterId);
  if (!requests.length) {
    db.prepare('UPDATE emergency_clusters SET request_count = 0, total_people = 0, updated_at = ? WHERE id = ?').run(
      nowIso(),
      clusterId,
    );
    return camelizeRow(db.prepare('SELECT * FROM emergency_clusters WHERE id = ?').get(clusterId));
  }
  const metrics = computeClusterMetrics(requests);
  db.prepare(`
    UPDATE emergency_clusters SET
      center_lat = @centerLat, center_lng = @centerLng, radius_km = @radiusKm,
      request_count = @requestCount, total_people = @totalPeople,
      critical_count = @criticalCount, high_count = @highCount, medical_count = @medicalCount,
      avg_severity = @avgSeverity, max_severity = @maxSeverity, updated_at = @updatedAt
    WHERE id = @id
  `).run({ ...metrics, id: clusterId, updatedAt: nowIso() });
  return camelizeRow(db.prepare('SELECT * FROM emergency_clusters WHERE id = ?').get(clusterId));
}

function createManualCluster(requestIds, name) {
  const uniqueIds = [...new Set(requestIds)];
  if (uniqueIds.length < 2) throw new Error('Select at least two requests to merge into a cluster.');
  const requests = db
    .prepare(
      `SELECT r.* FROM rescue_requests r
       WHERE r.id IN (${uniqueIds.map(() => '?').join(',')})
         AND r.status NOT IN ('Assigned', 'Rescue In Progress', 'Rescued', 'Closed', 'Rejected')`,
    )
    .all(...uniqueIds);
  if (requests.length !== uniqueIds.length) {
    throw new Error('One or more selected requests are already assigned or closed.');
  }

  const metrics = computeClusterMetrics(requests);
  const clusterId = uid('clu_');
  const clusterCode = uniqueCode(db, 'emergency_clusters', 'cluster_code', 'CL', 5);
  const createdAt = nowIso();
  const clusterName = String(name || '').trim() || `${areaName(requests)} · manual group`;

  const transaction = db.transaction(() => {
    const oldClusters = [...new Set(requests.map((r) => r.cluster_id).filter(Boolean))];
    db.prepare(`
      INSERT INTO emergency_clusters
        (id, cluster_code, name, center_lat, center_lng, radius_km, request_count, total_people,
         critical_count, high_count, medical_count, avg_severity, max_severity, score,
         config_radius_km, config_min_points, clustering_method, created_at, updated_at, is_demo)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, NULL, NULL, 'Manual merge', ?, ?, 0)
    `).run(
      clusterId,
      clusterCode,
      clusterName,
      metrics.centerLat,
      metrics.centerLng,
      metrics.radiusKm,
      metrics.requestCount,
      metrics.totalPeople,
      metrics.criticalCount,
      metrics.highCount,
      metrics.medicalCount,
      metrics.avgSeverity,
      metrics.maxSeverity,
      createdAt,
      createdAt,
    );
    for (const request of requests) {
      db.prepare(
        `UPDATE rescue_requests SET cluster_id = ?, status = 'Clustered', updated_at = ? WHERE id = ?`,
      ).run(clusterId, createdAt, request.id);
      insertHistory(
        request.id,
        'Clustered',
        `Merged into ${clusterCode} · ${clusterName} by an operator.`,
        'Operator',
      );
    }
    for (const oldId of oldClusters) refreshClusterStats(oldId);
  });
  transaction();
  return camelizeRow(db.prepare('SELECT * FROM emergency_clusters WHERE id = ?').get(clusterId));
}

module.exports = {
  dbscan,
  computeClusterMetrics,
  runClustering,
  refreshClusterStats,
  createManualCluster,
};
