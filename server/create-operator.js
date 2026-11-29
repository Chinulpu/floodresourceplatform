require('dotenv').config();
const readline = require('readline');
const bcrypt = require('bcryptjs');
const { db, initializeSchema, connectMongoAndHydrate, persistAll } = require('./db');
const { uid, nowIso } = require('./lib/common');

function ask(rl, prompt, hidden = false) {
  const originalWrite = rl._writeToOutput;
  if (hidden) {
    process.stdout.write(prompt);
    rl.stdoutMuted = true;
    rl._writeToOutput = function writeToOutput(value) {
      if (this.stdoutMuted && !/[\r\n]/.test(value)) this.output.write('*');
      else this.output.write(value);
    };
  }
  return new Promise((resolve) => rl.question(hidden ? '' : prompt, (answer) => {
    rl.stdoutMuted = false;
    rl._writeToOutput = originalWrite;
    if (hidden) process.stdout.write('\n');
    resolve(answer.trim());
  }));
}

async function main() {
  initializeSchema();
  await connectMongoAndHydrate();
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  try {
    const name = await ask(rl, 'Operator name: ');
    const email = (await ask(rl, 'Operator email: ')).toLowerCase();
    const password = await ask(rl, 'Password (minimum 8 characters): ', true);
    if (!name || !email.includes('@') || password.length < 8) {
      throw new Error('Enter a name, valid email, and password of at least 8 characters.');
    }
    const existing = db.prepare('SELECT id FROM operators WHERE lower(email) = ?').get(email);
    if (existing) throw new Error('An operator with that email already exists.');
    db.prepare(`
      INSERT INTO operators (id, name, email, password_hash, role, created_at, is_demo)
      VALUES (?, ?, ?, ?, 'Operator', ?, 0)
    `).run(uid('op_'), name, email, await bcrypt.hash(password, 12), nowIso());
    await persistAll();
    console.log(`Operator account saved to MongoDB: ${email}`);
  } finally {
    rl.close();
    const mongoose = require('mongoose');
    await mongoose.disconnect();
  }
}

main().catch((error) => {
  console.error(`Could not create operator: ${error.message}`);
  process.exitCode = 1;
});
