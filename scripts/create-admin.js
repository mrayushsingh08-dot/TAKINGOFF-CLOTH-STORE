'use strict';
/**
 * Creates (or resets the password of) the shop owner's admin account.
 *   npm run create-admin                      -> asks for username and password
 *   npm run create-admin -- owner "MyLongPassword"   -> non-interactive
 * The password is stored as a salted scrypt hash, never in plain text.
 */
const readline = require('readline');
const { getDb, closeDb } = require('../src/database/connection');
const { hashPassword, passwordProblem } = require('../src/services/password');

function ask(question, { hidden = false } = {}) {
  return new Promise((resolve) => {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: true });
    if (hidden) {
      rl._writeToOutput = (text) => {
        if (text.includes(question)) process.stdout.write(question);
        else if (text === '\r\n' || text === '\n') process.stdout.write('\n');
      };
    }
    rl.question(question, (answer) => {
      rl.close();
      resolve(answer);
    });
  });
}

async function main() {
  let [username, password] = process.argv.slice(2);
  if (!username) username = (await ask('Admin username: ')).trim();
  if (!username || username.length < 3 || username.length > 40 || !/^[A-Za-z0-9._-]+$/.test(username)) {
    throw new Error('Username must be 3-40 characters: letters, numbers, dot, dash or underscore.');
  }
  if (!password) {
    password = await ask('Admin password (min 8 characters): ', { hidden: true });
    const again = await ask('Repeat password: ', { hidden: true });
    if (password !== again) throw new Error('Passwords do not match.');
  }
  const problem = passwordProblem(password);
  if (problem) throw new Error(problem);

  const db = await getDb();
  const hash = await hashPassword(password);
  const existing = await db.get('SELECT id FROM admin WHERE lower(username) = lower(?)', [username]);
  if (existing) {
    await db.run('UPDATE admin SET password_hash = ? WHERE id = ?', [hash, existing.id]);
    await db.run('DELETE FROM sessions WHERE admin_id = ?', [existing.id]);
    console.log(`Password updated for admin "${username}".`);
  } else {
    await db.run('INSERT INTO admin (username, password_hash) VALUES (?, ?)', [username, hash]);
    console.log(`Admin "${username}" created. Log in at /admin`);
  }
  await closeDb();
}

main().catch(async (err) => {
  console.error(`Error: ${err.message}`);
  await closeDb().catch(() => {});
  process.exit(1);
});
