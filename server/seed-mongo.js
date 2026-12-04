// Seeds the demonstration scenario and writes it into MongoDB.
//
// `server/seed.js` builds the scenario in the in-memory query layer used by the
// application. Running that file directly only fills memory and the process then
// exits, so nothing would survive a restart. This wrapper connects to MongoDB
// first, clears the previous collections, seeds, and flushes every table to the
// database before disconnecting.
require('dotenv').config();
const mongoose = require('mongoose');
const { initializeSchema, connectMongoAndHydrate, persistAll } = require('./db');
const { seedDatabase, printSummary } = require('./seed');

const collections = [
  'citizens', 'operators', 'emergency_clusters', 'rescue_teams', 'team_members',
  'vehicles', 'resource_centers', 'resources', 'shelters', 'rescue_requests',
  'rescue_missions', 'mission_requests', 'resource_allocations', 'recommendations',
  'notifications', 'request_status_history',
];

async function main() {
  if (!process.env.MONGO_URI) {
    console.error('MONGO_URI is not set. Configure it in .env before seeding.');
    process.exitCode = 1;
    return;
  }

  // The in-memory query layer needs its tables before hydrateMongo copies rows
  // into them; without this the INSERT statements have no columns.
  initializeSchema();

  console.log('Connecting to MongoDB…');
  await connectMongoAndHydrate();

  console.log('Clearing previous demo collections…');
  for (const name of collections) {
    await mongoose.connection.db.collection(name).deleteMany({});
  }

  console.log('Building the demonstration scenario…');
  const counts = seedDatabase({ reset: true, force: true });
  await persistAll();

  const stored = await mongoose.connection.db.collection('rescue_requests').countDocuments();
  console.log(`Persisted ${stored} rescue requests to MongoDB.`);
  printSummary(counts);
  await mongoose.disconnect();
}

main().catch(async (error) => {
  console.error(`Demo seeding failed: ${error.message}`);
  await mongoose.disconnect().catch(() => {});
  process.exitCode = 1;
});
