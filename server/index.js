require('dotenv').config();
const path = require('path');
const fs = require('fs');
const express = require('express');
const cookieParser = require('cookie-parser');
const { db, initializeSchema, connectMongoAndHydrate, persistAll, mongoStatus } = require('./db');
const { optionalAuth } = require('./lib/auth');
const { subscribe } = require('./lib/realtime');
const { isMailConfigured } = require('./lib/mailer');
const { camelizeRow } = require('./lib/common');
const authRoutes = require('./routes/auth');
const citizenRoutes = require('./routes/citizen');
const operatorRoutes = require('./routes/operator');
const publicRoutes = require('./routes/public');

initializeSchema();

const app = express();
const PORT = Number(process.env.PORT) || 4001;

app.disable('x-powered-by');
// Behind a tunnel, reverse proxy or load balancer every request arrives from
// the proxy address. Without this the per-IP SOS rate limit sees one client.
if (process.env.TRUST_PROXY === 'true') app.set('trust proxy', 1);
app.use(express.json({ limit: '2mb' }));
app.use(express.urlencoded({ extended: true }));
app.use(cookieParser());
app.use(optionalAuth);

// Persist every write request to MongoDB before returning its response.
app.use((req, res, next) => {
  if (!['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method)) return next();
  const sendJson = res.json.bind(res);
  res.json = (body) => persistAll()
    .then(() => sendJson(body))
    .catch((error) => {
      console.error('MongoDB persistence failed:', error);
      if (res.headersSent) return undefined;
      res.status(500);
      return sendJson({ error: 'Could not save records to MongoDB.' });
    });
  next();
});

app.use('/uploads', express.static(path.join(__dirname, '..', 'uploads'), { maxAge: '7d' }));

app.get('/api/health', (_req, res) => {
  const mongo = mongoStatus();
  res.status(mongo.connected ? 200 : 503).json({
    ok: mongo.connected,
    service: 'Flood Rescue Optimization Platform',
    database: 'MongoDB',
    mongo,
    uptimeSeconds: Math.round(process.uptime()),
    time: new Date().toISOString(),
    demoMode: db.prepare('SELECT COUNT(*) AS c FROM rescue_requests WHERE is_demo = 1').get().c > 0,
  });
});

app.get('/api/public/overview', (_req, res) => {
  const requests = db
    .prepare("SELECT * FROM rescue_requests WHERE status NOT IN ('Closed','Rejected')")
    .all();
  const clusters = db
    .prepare(
      `SELECT cluster_code, name, total_people, critical_count, request_count, score, center_lat, center_lng
       FROM emergency_clusters ORDER BY score DESC`,
    )
    .all();
  const shelters = db.prepare("SELECT * FROM shelters WHERE status = 'Open'").all();
  const missions = db
    .prepare("SELECT COUNT(*) AS count FROM rescue_missions WHERE status NOT IN ('Completed','Cancelled')")
    .get().count;
  const teamsAvailable = db
    .prepare("SELECT COUNT(*) AS count FROM rescue_teams WHERE status = 'Available'")
    .get().count;
  const rescued = db
    .prepare(
      `SELECT COALESCE(SUM(people_rescued), 0) AS people,
              COUNT(*) AS missions
       FROM rescue_missions WHERE status = 'Completed'`,
    )
    .get();
  const demoMode = db.prepare('SELECT COUNT(*) AS c FROM rescue_requests WHERE is_demo = 1').get().c > 0;
  res.json({
    demoMode,
    stats: {
      openRequests: requests.length,
      peopleAwaiting: requests.reduce((sum, r) => sum + r.people_count, 0),
      criticalOpen: requests.filter((r) => r.severity === 'Critical').length,
      clusters: clusters.length,
      activeMissions: missions,
      teamsAvailable,
      peopleRescued: rescued.people,
      completedMissions: rescued.missions,
      shelterCapacity: shelters.reduce((sum, s) => sum + s.capacity, 0),
      shelterOccupancy: shelters.reduce((sum, s) => sum + s.occupancy, 0),
    },
    priorityZones: camelizeRow(clusters.slice(0, 4)),
    shelters: camelizeRow(
      shelters.map((s) => ({
        id: s.id,
        name: s.name,
        capacity: s.capacity,
        occupancy: s.occupancy,
        status: s.status,
      })),
    ),
    generatedAt: new Date().toISOString(),
  });
});

// Public site APIs (tracking, live map, analytics, relief resources). Mounted
// after the overview route so /api/public/overview keeps its original payload.
app.use('/api/public', publicRoutes);

app.get('/api/events', (req, res) => {
  if (!req.user) return res.status(401).json({ error: 'Authentication required.' });
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  res.flushHeaders?.();
  res.write(`event: connected\ndata: ${JSON.stringify({ at: new Date().toISOString() })}\n\n`);
  const unsubscribe = subscribe(res, { kind: req.user.kind, id: req.user.id });
  req.on('close', unsubscribe);
});

app.use('/api/auth', authRoutes);
app.use('/api/citizen', citizenRoutes);
app.use('/api/operator', operatorRoutes);

app.use('/api', (_req, res) => {
  res.status(404).json({ error: 'API endpoint not found.' });
});

const distDir = path.join(__dirname, '..', 'dist');
if (fs.existsSync(distDir)) {
  app.use(express.static(distDir));
  app.use((req, res, next) => {
    if (req.method !== 'GET' || req.path.startsWith('/api')) return next();
    res.sendFile(path.join(distDir, 'index.html'));
  });
} else {
  app.get('/', (_req, res) => {
    res.type('text/plain').send(
      'Flood Rescue API is running. Start the Vite development server with `npm run dev`, or build the client with `npm run build`.',
    );
  });
}

app.use((err, req, res, _next) => {
  console.error(err);
  if (err.name === 'MulterError') {
    return res.status(400).json({ error: `Image upload failed: ${err.message}` });
  }
  if (err.message && /image uploads/i.test(err.message)) {
    return res.status(400).json({ error: err.message });
  }
  res.status(err.status || 500).json({
    error: err.message || 'Unexpected server error.',
    ...(err.shortages ? { shortages: err.shortages } : {}),
  });
});

// Atlas (free M0 especially) can be briefly unreachable while a host cold-starts,
// so retry a few times before giving up instead of exiting on the first error.
const MONGO_CONNECT_ATTEMPTS = 5;

async function connectMongoWithRetry() {
  let lastError;
  for (let attempt = 1; attempt <= MONGO_CONNECT_ATTEMPTS; attempt += 1) {
    try {
      await connectMongoAndHydrate();
      return;
    } catch (error) {
      lastError = error;
      console.error(
        `MongoDB connection attempt ${attempt}/${MONGO_CONNECT_ATTEMPTS} failed: ${error.message}`,
      );
      if (attempt < MONGO_CONNECT_ATTEMPTS) {
        await new Promise((resolve) => setTimeout(resolve, attempt * 3000));
      }
    }
  }
  throw lastError;
}

let server = null;
if (require.main === module) {
  connectMongoWithRetry()
    .then(() => {
      const mongo = mongoStatus();
      server = app.listen(PORT, () => {
        console.log(`\nFlood Rescue API listening on http://localhost:${PORT}`);
        console.log(
          `MongoDB ${mongo.provider} connected (${mongo.host}/${mongo.database}); demo data is not loaded.`,
        );
        console.log(
          isMailConfigured()
            ? 'Verification codes are emailed through SMTP.'
            : 'Email delivery is not configured: verification codes appear on screen. Set SMTP_USER / SMTP_PASS in .env (npm run mail:test to check).',
        );
      });
    })
    .catch((error) => {
      console.error(`MongoDB connection failed: ${error.message}`);
      process.exitCode = 1;
    });
}

module.exports = { app, server };
