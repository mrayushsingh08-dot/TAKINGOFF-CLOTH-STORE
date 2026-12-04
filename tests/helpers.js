'use strict';
/** Test helpers: start the real server in a temp folder and talk to it over HTTP. */
const { spawn, spawnSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');

const ROOT = path.resolve(__dirname, '..');
const NODE_FLAGS = ['--disable-warning=ExperimentalWarning'];
let portCounter = 3300 + Math.floor(Math.random() * 400);

// Optional: run the very same tests against PostgreSQL instead of SQLite (see "npm run test:pg" in README).
// Every test server gets its OWN throw-away PostgreSQL schema, which is dropped afterwards,
// so real data in that database is never touched. Use a Neon *branch* or a local database anyway.
const PG_URL = process.env.TEST_DATABASE_URL || '';
const usePg = Boolean(PG_URL);
async function pgAdmin(fn) {
  const { Pool } = require('pg');
  const pool = new Pool({ connectionString: PG_URL, max: 1 });
  try {
    return await fn(pool);
  } finally {
    await pool.end();
  }
}

// 1x1 transparent PNG
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64');

async function startServer({ seed = true, env = {}, adminUser = 'owner', adminPass = 'TestPass#2026' } = {}) {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'store-test-'));
  const port = portCounter++;
  const pgSchema = usePg ? `t_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}` : '';
  const fullEnv = {
    ...process.env,
    NODE_ENV: 'test',
    DATA_DIR: dataDir,
    PORT: String(port),
    HOST: '127.0.0.1',
    CLOUDINARY_CLOUD_NAME: '',
    CLOUDINARY_API_KEY: '',
    CLOUDINARY_API_SECRET: '',
    CLOUDINARY_URL: '',
    ADMIN_USERNAME: '',
    ADMIN_PASSWORD: '',
    ORDER_LIMIT: '1000',
    ...(usePg ? { DB_DRIVER: 'postgres', DATABASE_URL: PG_URL, PG_SCHEMA: pgSchema } : { DB_DRIVER: 'sqlite' }),
    ...env,
  };
  const run = (args) => spawnSync(process.execPath, [...NODE_FLAGS, ...args], { cwd: ROOT, env: fullEnv, encoding: 'utf8' });
  const init = run(['scripts/init-db.js', ...(seed ? ['--seed'] : [])]);
  if (init.status !== 0) throw new Error(`init-db failed: ${init.stderr}`);
  const admin = run(['scripts/create-admin.js', adminUser, adminPass]);
  if (admin.status !== 0) throw new Error(`create-admin failed: ${admin.stderr}`);

  const child = spawn(process.execPath, [...NODE_FLAGS, 'server.js'], { cwd: ROOT, env: fullEnv, stdio: ['ignore', 'pipe', 'pipe'] });
  let log = '';
  child.stdout.on('data', (d) => (log += d));
  child.stderr.on('data', (d) => (log += d));

  const base = `http://127.0.0.1:${port}`;
  for (let i = 0; i < 60; i += 1) {
    try {
      const r = await fetch(`${base}/api/health`);
      if (r.ok) break;
    } catch {
      /* not up yet */
    }
    await new Promise((r) => setTimeout(r, 100));
    if (i === 59) throw new Error(`Server did not start:\n${log}`);
  }

  return {
    base,
    dataDir,
    driver: usePg ? 'postgres' : 'sqlite',
    log: () => log,
    /** The stored admin password hash, read straight from the database file / PostgreSQL schema. */
    async adminHash() {
      if (usePg) {
        return pgAdmin(async (pool) => {
          const c = await pool.connect();
          try {
            await c.query(`SET search_path TO "${pgSchema}"`);
            return (await c.query('SELECT password_hash FROM admin')).rows[0].password_hash;
          } finally {
            c.release();
          }
        });
      }
      const { DatabaseSync } = require('node:sqlite');
      const db = new DatabaseSync(`${dataDir}/store.db`, { readOnly: true });
      const row = db.prepare('SELECT password_hash FROM admin').get();
      db.close();
      return row.password_hash;
    },
    async stop() {
      child.kill('SIGTERM');
      await new Promise((r) => child.once('exit', r));
      fs.rmSync(dataDir, { recursive: true, force: true });
      if (usePg) await pgAdmin((pool) => pool.query(`DROP SCHEMA IF EXISTS "${pgSchema}" CASCADE`));
    },
  };
}

/** A tiny HTTP client that remembers the admin cookie + CSRF token. */
function client(base) {
  const state = { cookie: '', csrf: '' };
  async function request(method, url, { json, form, headers = {}, csrf = true, raw = false } = {}) {
    const h = { ...headers };
    if (state.cookie) h.Cookie = state.cookie;
    if (csrf && state.csrf && method !== 'GET') h['X-CSRF-Token'] = state.csrf;
    let body;
    if (json !== undefined) {
      h['Content-Type'] = 'application/json';
      body = JSON.stringify(json);
    } else if (form) {
      body = form;
    }
    const res = await fetch(base + url, { method, headers: h, body, redirect: 'manual' });
    if (raw) return res;
    const text = await res.text();
    let data = null;
    try {
      data = JSON.parse(text);
    } catch {
      data = text;
    }
    return { status: res.status, data, headers: res.headers };
  }
  return {
    state,
    get: (u, o) => request('GET', u, o),
    post: (u, o) => request('POST', u, o),
    put: (u, o) => request('PUT', u, o),
    patch: (u, o) => request('PATCH', u, o),
    del: (u, o) => request('DELETE', u, { json: {}, ...o }),
    async login(username = 'owner', password = 'TestPass#2026') {
      const res = await request('POST', '/api/admin/login', { json: { username, password }, csrf: false });
      if (res.status === 200) {
        const cookie = res.headers.getSetCookie().map((c) => c.split(';')[0]).join('; ');
        state.cookie = cookie;
        state.csrf = res.data.csrfToken;
      }
      return res;
    },
  };
}

function productForm({ name = 'Test Shirt', category = 'Shirts', sellingPrice = '999', mrp = '1299', sizes = [{ size: 'M', stock: 5 }], description = 'A test product', image = PNG, extra = {} } = {}) {
  const f = new FormData();
  f.append('name', name);
  f.append('category', category);
  f.append('sellingPrice', sellingPrice);
  f.append('mrp', mrp);
  f.append('description', description);
  f.append('sizes', JSON.stringify(sizes));
  for (const [k, v] of Object.entries(extra)) f.append(k, v);
  const images = Array.isArray(image) ? image : image ? [image] : [];
  images.forEach((buf, i) => f.append('images', new Blob([buf], { type: 'image/png' }), `photo${i}.png`));
  return f;
}

const customer = {
  fullName: 'Asha Verma',
  mobile: '9876543210',
  address: '12 Rose Garden Road, Near City Mall',
  city: 'Jaipur',
  state: 'Rajasthan',
  pincode: '302001',
};

function mockCloudinary() {
  const calls = [];
  const server = http.createServer((req, res) => {
    const chunks = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', () => {
      calls.push({ url: req.url, type: req.headers['content-type'] || '', body: Buffer.concat(chunks) });
      res.writeHead(200, { 'Content-Type': 'application/json' });
      if (req.url.endsWith('/image/upload')) {
        const id = `clothing-store/mock${calls.length}`;
        res.end(JSON.stringify({ secure_url: `https://res.cloudinary.com/demo/image/upload/v1/${id}.png`, public_id: id }));
      } else {
        res.end(JSON.stringify({ result: 'ok' }));
      }
    });
  });
  return new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () => resolve({ calls, port: server.address().port, close: () => new Promise((r) => server.close(r)) }));
  });
}

module.exports = { startServer, client, productForm, customer, PNG, mockCloudinary };
