'use strict';
/**
 * Database access for BOTH engines, behind one small async API:
 *   - SQLite (node:sqlite)  -> your own computer (default, nothing changes for you)
 *   - PostgreSQL (pg/Neon)  -> Vercel production
 *
 * Every call is async (PostgreSQL has no synchronous API), and SQL is written once with
 * `?` placeholders; they are turned into $1, $2... for PostgreSQL automatically.
 *
 *   const db = await getDb();
 *   await db.get(sql, [params])      -> first row or undefined
 *   await db.all(sql, [params])      -> array of rows
 *   await db.run(sql, [params])      -> { changes }
 *   await db.insert(sql, [params])   -> id of the new row (INSERT ... only)
 *   await db.exec(sql)               -> run one or more statements, no parameters
 *   await db.transaction(async (tx) => { ... })   (tx has the same methods; use ONLY tx inside)
 *
 * Small dialect helpers so the SQL in the services stays identical for both engines:
 *   db.now   -> SQL for "current UTC time"       db.like -> 'LIKE' (SQLite) / 'ILIKE' (PostgreSQL)
 *   db.ts(d) -> a Date as a value to store       db.dialect -> 'sqlite' | 'postgres'
 */
const config = require('../config');

let pending = null; // Promise of the opened database (shared by every request / cold start)

/* ----------------------------- SQLite (local) ----------------------------- */

function openSqlite() {
  if (config.isServerless) {
    throw new Error(
      'This is a Vercel deployment but no PostgreSQL database is configured. ' +
        'Add the DATABASE_URL environment variable (your Neon connection string) in Vercel > Settings > Environment Variables, then redeploy. ' +
        'SQLite cannot be used on Vercel because its disk is read-only and temporary.'
    );
  }
  const fs = require('fs');
  const path = require('path');
  const { DatabaseSync } = require('node:sqlite'); // loaded only when SQLite is really used
  const SCHEMA = require('./schema');

  fs.mkdirSync(path.dirname(config.dbPath), { recursive: true });
  const raw = new DatabaseSync(config.dbPath);
  raw.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000; PRAGMA synchronous = NORMAL;');
  raw.exec(SCHEMA);

  const methods = {
    dialect: 'sqlite',
    now: "datetime('now')",
    like: 'LIKE',
    ts: (date) => date.toISOString().slice(0, 19).replace('T', ' '), // 'YYYY-MM-DD HH:MM:SS' (UTC)
    get: async (sql, params = []) => raw.prepare(sql).get(...params),
    all: async (sql, params = []) => raw.prepare(sql).all(...params),
    run: async (sql, params = []) => ({ changes: Number(raw.prepare(sql).run(...params).changes) }),
    insert: async (sql, params = []) => Number(raw.prepare(sql).run(...params).lastInsertRowid),
    exec: async (sql) => {
      raw.exec(sql);
    },
  };

  // One connection serves every request, and transactions now span several awaits.
  // This queue guarantees no other statement can sneak into someone else's transaction.
  let queue = Promise.resolve();
  const exclusive = (fn) => {
    const result = queue.then(fn);
    queue = result.catch(() => {});
    return result;
  };
  const guarded = {};
  for (const name of ['get', 'all', 'run', 'insert', 'exec']) {
    guarded[name] = (...args) => exclusive(() => methods[name](...args));
  }

  /**
   * IMMEDIATE transaction: takes the write lock up-front, so two customers can never both
   * read "1 left" and both buy it. Rolls back on any error.
   */
  const transaction = (fn) =>
    exclusive(async () => {
      raw.exec('BEGIN IMMEDIATE');
      try {
        const result = await fn(methods);
        raw.exec('COMMIT');
        return result;
      } catch (err) {
        try {
          raw.exec('ROLLBACK');
        } catch {
          /* already rolled back */
        }
        throw err;
      }
    });

  return {
    ...methods,
    ...guarded,
    transaction,
    close: async () => raw.close(),
    raw,
  };
}

/* --------------------------- PostgreSQL (Neon) --------------------------- */

const pgSqlCache = new Map();

/** '?' placeholders -> $1, $2, ... (question marks inside 'quoted text' are left alone). */
function toPgSql(sql) {
  let cached = pgSqlCache.get(sql);
  if (cached) return cached;
  let n = 0;
  let inQuote = false;
  let out = '';
  for (const ch of sql) {
    if (ch === "'") inQuote = !inQuote;
    out += ch === '?' && !inQuote ? `$${(n += 1)}` : ch;
  }
  cached = out;
  pgSqlCache.set(sql, cached);
  return cached;
}

async function openPostgres() {
  if (!config.db.url) {
    throw new Error('DATABASE_URL is not set. Add your Neon connection string as the DATABASE_URL environment variable.');
  }
  const { Pool, types } = require('pg'); // loaded only when PostgreSQL is really used
  // COUNT(*) and BIGINT columns come back as strings by default; the app expects numbers.
  types.setTypeParser(20, (value) => parseInt(value, 10));

  const schemaName = config.db.schema;
  if (schemaName && !/^[a-z_][a-z0-9_]*$/.test(schemaName)) throw new Error('PG_SCHEMA may only contain a-z, 0-9 and _.');

  const pool = new Pool({
    connectionString: config.db.url,
    max: config.db.poolMax,
    idleTimeoutMillis: 10000,
    connectionTimeoutMillis: 10000,
  });
  // Without this handler an idle-connection error (e.g. Neon closing it) would crash the process.
  pool.on('error', (err) => console.error('PostgreSQL pool error (ignored):', err.message));
  if (schemaName) pool.on('connect', (client) => client.query(`SET search_path TO "${schemaName}"`));

  const wrap = (q) => ({
    dialect: 'postgres',
    now: 'NOW()',
    like: 'ILIKE', // SQLite's LIKE ignores upper/lower case; PostgreSQL needs ILIKE for the same behaviour
    ts: (date) => date,
    get: async (sql, params = []) => (await q.query(toPgSql(sql), params)).rows[0],
    all: async (sql, params = []) => (await q.query(toPgSql(sql), params)).rows,
    run: async (sql, params = []) => ({ changes: (await q.query(toPgSql(sql), params)).rowCount }),
    insert: async (sql, params = []) => (await q.query(`${toPgSql(sql)} RETURNING id`, params)).rows[0].id,
    exec: async (sql) => {
      await q.query(sql);
    },
  });

  const transaction = async (fn) => {
    const client = await pool.connect();
    let broken = false;
    try {
      await client.query('BEGIN');
      const result = await fn(wrap(client));
      await client.query('COMMIT');
      return result;
    } catch (err) {
      try {
        await client.query('ROLLBACK');
      } catch {
        broken = true; // connection is unusable: tell the pool to throw it away
      }
      throw err;
    } finally {
      client.release(broken);
    }
  };

  const db = { ...wrap(pool), transaction, close: () => pool.end(), pool };

  // Create the tables on first use. One quick check on every cold start; the advisory lock
  // stops two simultaneous cold starts from creating the tables at the same time.
  if (schemaName) await pool.query(`CREATE SCHEMA IF NOT EXISTS "${schemaName}"`);
  const ready = await db.get("SELECT to_regclass('idx_items_order') AS marker");
  if (!ready || !ready.marker) {
    const SCHEMA = require('./schema.pg');
    await transaction(async (tx) => {
      await tx.exec('SELECT pg_advisory_xact_lock(727401)');
      await tx.exec(SCHEMA);
    });
  }
  return db;
}

/* --------------------------------- API --------------------------------- */

/** Opens the database once (cached). If opening fails, the next call tries again. */
function getDb() {
  if (!pending) {
    pending = (config.db.driver === 'postgres' ? openPostgres() : Promise.resolve().then(openSqlite)).catch((err) => {
      pending = null;
      throw err;
    });
  }
  return pending;
}

async function transaction(fn) {
  return (await getDb()).transaction(fn);
}

async function closeDb() {
  if (!pending) return;
  const db = await pending.catch(() => null);
  pending = null;
  if (db) await db.close();
}

/** SQLite gives 'YYYY-MM-DD HH:MM:SS' (UTC) text, PostgreSQL gives Date objects. Return ISO text for browsers. */
const iso = (value) => {
  if (!value) return null;
  if (value instanceof Date) return value.toISOString();
  return `${String(value).replace(' ', 'T')}Z`;
};

module.exports = { getDb, transaction, closeDb, iso };
