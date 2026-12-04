'use strict';
/**
 * One-time start-up work shared by the normal server (server.js) and Vercel (src/serverless.js):
 * open the database (creating tables if needed), clear old sessions, create the first admin.
 */
const config = require('./config');
const { getDb } = require('./database/connection');
const { purgeExpiredSessions } = require('./middleware/session');
const { hashPassword, passwordProblem } = require('./services/password');

async function bootstrapAdmin(db) {
  const { n } = await db.get('SELECT COUNT(*) AS n FROM admin');
  if (n > 0) return;
  const { username, password } = config.bootstrapAdmin;
  if (username && password) {
    const problem = passwordProblem(password);
    if (problem) {
      console.warn(`ADMIN_PASSWORD ignored: ${problem}`);
    } else {
      await db.run('INSERT INTO admin (username, password_hash) VALUES (?, ?)', [username, await hashPassword(password)]);
      console.log(`Admin account "${username}" created from environment variables. Remove ADMIN_PASSWORD from your settings now.`);
      return;
    }
  }
  console.warn('\n  No admin account yet. Create one with:  npm run create-admin\n');
}

async function initialize() {
  const db = await getDb(); // opens the database and creates tables if needed
  await purgeExpiredSessions();
  await bootstrapAdmin(db);
}

module.exports = { initialize };
