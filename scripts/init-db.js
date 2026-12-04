'use strict';
/**
 * Creates the database and all tables (SQLite on your computer, PostgreSQL when DB_DRIVER=postgres).
 *   npm run init-db          -> empty shop
 *   npm run seed             -> empty shop + demo products (only if there are no products yet)
 *   npm run init-db:neon     -> same, but on the online Neon database (DATABASE_URL)
 */
const config = require('../src/config');
const { getDb, closeDb } = require('../src/database/connection');
const { seedSamples } = require('../src/database/seed');

async function main() {
  const db = await getDb();
  const tables =
    db.dialect === 'sqlite'
      ? await db.all("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name")
      : await db.all('SELECT table_name AS name FROM information_schema.tables WHERE table_schema = current_schema() ORDER BY table_name');
  console.log(`Database ready: ${db.dialect === 'sqlite' ? config.dbPath : 'PostgreSQL (DATABASE_URL)'}`);
  console.log(`Tables: ${tables.map((t) => t.name).join(', ')}`);

  if (process.argv.includes('--seed')) {
    const added = await seedSamples();
    console.log(added ? `Added ${added} demo products.` : 'Demo products skipped (the shop already has products).');
  }
}

main()
  .catch((err) => {
    console.error(`Error: ${err.message}`);
    process.exitCode = 1;
  })
  .finally(() => closeDb());
