const Database = require('better-sqlite3');
const mongoose = require('mongoose');

// SQLite is an in-memory query engine for the existing synchronous workflows.
// MongoDB is the durable source of truth; every table is stored as a collection.
const db = new Database(':memory:');
db.pragma('foreign_keys = ON');

const collections = [
  'citizens', 'operators', 'emergency_clusters', 'rescue_teams', 'team_members',
  'vehicles', 'resource_centers', 'resources', 'shelters', 'rescue_requests',
  'rescue_missions', 'mission_requests', 'resource_allocations', 'recommendations',
  'notifications', 'request_status_history', 'alerts', 'safety_checks',
];

let mongoDb = null;
let persistenceQueue = Promise.resolve();

function docId(row, table) {
  return row.id || `${row.mission_id}:${row.request_id}`;
}

async function connectMongoAndHydrate() {
  const uri = process.env.MONGO_URI;
  if (!uri) throw new Error('MONGO_URI is required. Set it in your local .env file.');
  await mongoose.connect(uri, { serverSelectionTimeoutMS: 10000 });
  mongoDb = mongoose.connection.db;
  const insertionOrder = collections;
  for (const table of insertionOrder) {
    const docs = await mongoDb.collection(table).find({}).toArray();
    if (!docs.length) continue;
    const columns = db.prepare(`PRAGMA table_info(${table})`).all().map((column) => column.name);
    const insert = db.prepare(`INSERT OR REPLACE INTO ${table} (${columns.join(',')}) VALUES (${columns.map(() => '?').join(',')})`);
    const insertRows = db.transaction((rows) => {
      for (const doc of rows) {
        const row = { ...doc };
        delete row._id;
        const values = columns.map((column) => {
          let value = row[column] ?? null;
          if (value !== null && typeof value === 'object') value = JSON.stringify(value);
          return value;
        });
        insert.run(...values);
      }
    });
    insertRows(docs);
  }
  await ensureMongoIndexes();
}

async function ensureMongoIndexes() {
  const uniqueIndexes = {
    citizens: ['email'], operators: ['email'], emergency_clusters: ['cluster_code'],
    rescue_requests: ['request_code'], rescue_teams: ['team_code'], vehicles: ['vehicle_code'],
    resource_centers: ['center_code'], shelters: ['shelter_code'],
  };
  for (const [table, fields] of Object.entries(uniqueIndexes)) {
    for (const field of fields) {
      await mongoDb.collection(table).createIndex({ [field]: 1 }, { unique: true, sparse: true });
    }
  }
}

function mongoStatus() {
  const states = ['disconnected', 'connected', 'connecting', 'disconnecting'];
  // Hostname only — never the URI, so credentials cannot leak through /api/health.
  const host = mongoose.connection.host || null;
  return {
    connected: Boolean(mongoDb),
    state: states[mongoose.connection.readyState] || 'unknown',
    database: mongoDb ? mongoDb.databaseName : null,
    host,
    provider: host && host.endsWith('.mongodb.net') ? 'MongoDB Atlas' : 'self-hosted MongoDB',
  };
}

function persistAll() {
  if (!mongoDb) return Promise.reject(new Error('MongoDB is not connected.'));
  persistenceQueue = persistenceQueue.then(async () => {
    for (const table of collections) {
      const rows = db.prepare(`SELECT * FROM ${table}`).all();
      const collection = mongoDb.collection(table);
      const ids = rows.map((row) => docId(row, table));
      if (rows.length) {
        const writes = rows.map((row) => {
          const document = { ...row, _id: docId(row, table) };
          return { replaceOne: { filter: { _id: document._id }, replacement: document, upsert: true } };
        });
        await collection.bulkWrite(writes, { ordered: true });
        await collection.deleteMany({ _id: { $nin: ids } });
      } else {
        await collection.deleteMany({});
      }
    }
  });
  return persistenceQueue;
}

function initializeSchema() {
  db.exec(`
    CREATE TABLE IF NOT EXISTS citizens (
      id TEXT PRIMARY KEY,
      full_name TEXT NOT NULL,
      email TEXT NOT NULL UNIQUE,
      phone TEXT NOT NULL,
      password_hash TEXT NOT NULL,
      created_at TEXT NOT NULL,
      is_demo INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS operators (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      email TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'Operator',
      created_at TEXT NOT NULL,
      is_demo INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS emergency_clusters (
      id TEXT PRIMARY KEY,
      cluster_code TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      center_lat REAL NOT NULL,
      center_lng REAL NOT NULL,
      radius_km REAL NOT NULL DEFAULT 0,
      request_count INTEGER NOT NULL DEFAULT 0,
      total_people INTEGER NOT NULL DEFAULT 0,
      critical_count INTEGER NOT NULL DEFAULT 0,
      high_count INTEGER NOT NULL DEFAULT 0,
      medical_count INTEGER NOT NULL DEFAULT 0,
      avg_severity REAL NOT NULL DEFAULT 0,
      max_severity TEXT,
      score REAL NOT NULL DEFAULT 0,
      config_radius_km REAL,
      config_min_points INTEGER,
      clustering_method TEXT NOT NULL DEFAULT 'DBSCAN',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      is_demo INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS rescue_requests (
      id TEXT PRIMARY KEY,
      request_code TEXT NOT NULL UNIQUE,
      citizen_id TEXT REFERENCES citizens(id),
      citizen_name TEXT NOT NULL,
      contact_number TEXT NOT NULL,
      latitude REAL NOT NULL,
      longitude REAL NOT NULL,
      location_label TEXT NOT NULL,
      address_details TEXT,
      people_count INTEGER NOT NULL,
      emergency_type TEXT NOT NULL,
      severity TEXT NOT NULL,
      details TEXT,
      needs_children INTEGER NOT NULL DEFAULT 0,
      needs_elderly INTEGER NOT NULL DEFAULT 0,
      needs_pregnant INTEGER NOT NULL DEFAULT 0,
      needs_disability INTEGER NOT NULL DEFAULT 0,
      image_path TEXT,
      access_pin TEXT,
      is_guest INTEGER DEFAULT 0,
      claimed_at TEXT,
      status TEXT NOT NULL DEFAULT 'Submitted',
      priority TEXT NOT NULL DEFAULT 'Normal',
      cluster_id TEXT REFERENCES emergency_clusters(id) ON DELETE SET NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      is_demo INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS rescue_teams (
      id TEXT PRIMARY KEY,
      team_code TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      base_lat REAL NOT NULL,
      base_lng REAL NOT NULL,
      capacity INTEGER NOT NULL,
      status TEXT NOT NULL DEFAULT 'Available',
      contact TEXT,
      skills TEXT,
      created_at TEXT NOT NULL,
      is_demo INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS team_members (
      id TEXT PRIMARY KEY,
      team_id TEXT NOT NULL REFERENCES rescue_teams(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      role TEXT NOT NULL,
      phone TEXT,
      skills TEXT,
      is_demo INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS vehicles (
      id TEXT PRIMARY KEY,
      vehicle_code TEXT NOT NULL UNIQUE,
      team_id TEXT REFERENCES rescue_teams(id) ON DELETE SET NULL,
      type TEXT NOT NULL,
      name TEXT NOT NULL,
      registration TEXT,
      capacity INTEGER NOT NULL,
      status TEXT NOT NULL DEFAULT 'Available',
      created_at TEXT NOT NULL,
      is_demo INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS resource_centers (
      id TEXT PRIMARY KEY,
      center_code TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      latitude REAL NOT NULL,
      longitude REAL NOT NULL,
      address TEXT,
      contact TEXT,
      status TEXT NOT NULL DEFAULT 'Operational',
      created_at TEXT NOT NULL,
      is_demo INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS resources (
      id TEXT PRIMARY KEY,
      center_id TEXT NOT NULL REFERENCES resource_centers(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      category TEXT NOT NULL,
      quantity REAL NOT NULL DEFAULT 0,
      unit TEXT NOT NULL,
      min_threshold REAL NOT NULL DEFAULT 0,
      updated_at TEXT NOT NULL,
      is_demo INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS shelters (
      id TEXT PRIMARY KEY,
      shelter_code TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      latitude REAL NOT NULL,
      longitude REAL NOT NULL,
      address TEXT,
      capacity INTEGER NOT NULL,
      occupancy INTEGER NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'Open',
      contact TEXT,
      created_at TEXT NOT NULL,
      is_demo INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS rescue_missions (
      id TEXT PRIMARY KEY,
      mission_code TEXT NOT NULL UNIQUE,
      cluster_id TEXT REFERENCES emergency_clusters(id) ON DELETE SET NULL,
      team_id TEXT NOT NULL REFERENCES rescue_teams(id),
      vehicle_id TEXT REFERENCES vehicles(id) ON DELETE SET NULL,
      recommendation_id TEXT,
      status TEXT NOT NULL DEFAULT 'Approved',
      notes TEXT,
      target_people INTEGER NOT NULL DEFAULT 0,
      people_rescued INTEGER NOT NULL DEFAULT 0,
      started_at TEXT,
      completed_at TEXT,
      created_by TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      is_demo INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS mission_requests (
      mission_id TEXT NOT NULL REFERENCES rescue_missions(id) ON DELETE CASCADE,
      request_id TEXT NOT NULL REFERENCES rescue_requests(id) ON DELETE CASCADE,
      PRIMARY KEY (mission_id, request_id)
    );

    CREATE TABLE IF NOT EXISTS resource_allocations (
      id TEXT PRIMARY KEY,
      mission_id TEXT NOT NULL REFERENCES rescue_missions(id) ON DELETE CASCADE,
      resource_id TEXT NOT NULL REFERENCES resources(id),
      quantity REAL NOT NULL,
      status TEXT NOT NULL DEFAULT 'Allocated',
      created_at TEXT NOT NULL,
      is_demo INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS recommendations (
      id TEXT PRIMARY KEY,
      target_type TEXT NOT NULL,
      target_id TEXT NOT NULL,
      cluster_id TEXT REFERENCES emergency_clusters(id) ON DELETE SET NULL,
      request_id TEXT REFERENCES rescue_requests(id) ON DELETE SET NULL,
      rank INTEGER NOT NULL,
      score REAL NOT NULL,
      recommended_team_id TEXT REFERENCES rescue_teams(id) ON DELETE SET NULL,
      recommended_vehicle_id TEXT REFERENCES vehicles(id) ON DELETE SET NULL,
      resource_center_id TEXT REFERENCES resource_centers(id) ON DELETE SET NULL,
      predicted_people INTEGER NOT NULL DEFAULT 0,
      rationale TEXT,
      allocations_json TEXT NOT NULL DEFAULT '[]',
      unmet_json TEXT NOT NULL DEFAULT '[]',
      status TEXT NOT NULL DEFAULT 'Proposed',
      decided_by TEXT,
      decided_at TEXT,
      rejection_reason TEXT,
      created_at TEXT NOT NULL,
      is_demo INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS notifications (
      id TEXT PRIMARY KEY,
      citizen_id TEXT REFERENCES citizens(id) ON DELETE CASCADE,
      operator_id TEXT REFERENCES operators(id) ON DELETE CASCADE,
      request_id TEXT REFERENCES rescue_requests(id) ON DELETE CASCADE,
      mission_id TEXT REFERENCES rescue_missions(id) ON DELETE SET NULL,
      title TEXT NOT NULL,
      message TEXT NOT NULL,
      is_read INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      is_demo INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS request_status_history (
      id TEXT PRIMARY KEY,
      request_id TEXT NOT NULL REFERENCES rescue_requests(id) ON DELETE CASCADE,
      status TEXT NOT NULL,
      note TEXT,
      changed_by_type TEXT NOT NULL DEFAULT 'System',
      changed_by TEXT,
      created_at TEXT NOT NULL,
      is_demo INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS alerts (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      level TEXT NOT NULL,
      region TEXT NOT NULL,
      message TEXT NOT NULL,
      action TEXT,
      source TEXT,
      starts_at TEXT NOT NULL,
      ends_at TEXT,
      is_active INTEGER DEFAULT 1,
      created_at TEXT NOT NULL,
      is_demo INTEGER DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS safety_checks (
      id TEXT PRIMARY KEY,
      full_name TEXT NOT NULL,
      phone TEXT,
      latitude REAL,
      longitude REAL,
      location_label TEXT,
      status TEXT NOT NULL,
      note TEXT,
      reference TEXT NOT NULL UNIQUE,
      created_at TEXT NOT NULL,
      is_demo INTEGER DEFAULT 0
    );

    CREATE INDEX IF NOT EXISTS idx_alerts_active ON alerts(is_active, level);
    CREATE INDEX IF NOT EXISTS idx_safety_reference ON safety_checks(reference);
    CREATE INDEX IF NOT EXISTS idx_requests_status ON rescue_requests(status);
    CREATE INDEX IF NOT EXISTS idx_requests_cluster ON rescue_requests(cluster_id);
    CREATE INDEX IF NOT EXISTS idx_requests_citizen ON rescue_requests(citizen_id);
    CREATE INDEX IF NOT EXISTS idx_requests_coords ON rescue_requests(latitude, longitude);
    CREATE INDEX IF NOT EXISTS idx_history_request ON request_status_history(request_id);
    CREATE INDEX IF NOT EXISTS idx_notifications_citizen ON notifications(citizen_id);
    CREATE INDEX IF NOT EXISTS idx_mission_requests_mission ON mission_requests(mission_id);
    CREATE INDEX IF NOT EXISTS idx_allocations_mission ON resource_allocations(mission_id);
  `);
}

function resetDatabase() {
  db.exec(`
    PRAGMA foreign_keys = OFF;
    DROP TABLE IF EXISTS safety_checks;
    DROP TABLE IF EXISTS alerts;
    DROP TABLE IF EXISTS request_status_history;
    DROP TABLE IF EXISTS notifications;
    DROP TABLE IF EXISTS resource_allocations;
    DROP TABLE IF EXISTS mission_requests;
    DROP TABLE IF EXISTS rescue_missions;
    DROP TABLE IF EXISTS recommendations;
    DROP TABLE IF EXISTS rescue_requests;
    DROP TABLE IF EXISTS emergency_clusters;
    DROP TABLE IF EXISTS team_members;
    DROP TABLE IF EXISTS vehicles;
    DROP TABLE IF EXISTS rescue_teams;
    DROP TABLE IF EXISTS resources;
    DROP TABLE IF EXISTS resource_centers;
    DROP TABLE IF EXISTS shelters;
    DROP TABLE IF EXISTS citizens;
    DROP TABLE IF EXISTS operators;
    PRAGMA foreign_keys = ON;
  `);
  initializeSchema();
}

module.exports = { db, initializeSchema, resetDatabase, connectMongoAndHydrate, persistAll, mongoStatus };
