'use strict';
/** Login lockout, Cloudinary upload flow (against a local mock), and first-run admin bootstrap. */
const { test, describe } = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('crypto');
const { startServer, client, productForm, mockCloudinary } = require('./helpers');

describe('login rate limiting', () => {
  test('after the allowed number of wrong passwords even the right password is blocked', async () => {
    const srv = await startServer({ seed: false, env: { LOGIN_MAX_ATTEMPTS: '3' } });
    try {
      const c = client(srv.base);
      for (let i = 0; i < 3; i += 1) assert.equal((await c.login('owner', `wrong${i}`)).status, 401);
      const blocked = await c.login('owner', 'TestPass#2026');
      assert.equal(blocked.status, 429);
      assert.ok(Number(blocked.headers.get('retry-after')) > 0);
    } finally {
      await srv.stop();
    }
  });

  test('a successful login resets the counter', async () => {
    const srv = await startServer({ seed: false, env: { LOGIN_MAX_ATTEMPTS: '3' } });
    try {
      const c = client(srv.base);
      await c.login('owner', 'bad1');
      await c.login('owner', 'bad2');
      assert.equal((await c.login()).status, 200);
      await c.login('owner', 'bad3');
      await c.login('owner', 'bad4');
      assert.equal((await c.login()).status, 200);
    } finally {
      await srv.stop();
    }
  });
});

describe('Cloudinary storage (mock Cloudinary server)', () => {
  test('photos are uploaded with a valid signature, the Cloudinary URL is saved, and deleting the product deletes the photo there', async () => {
    const mock = await mockCloudinary();
    const srv = await startServer({
      seed: false,
      env: {
        CLOUDINARY_CLOUD_NAME: 'democloud',
        CLOUDINARY_API_KEY: 'key123',
        CLOUDINARY_API_SECRET: 'topsecret',
        CLOUDINARY_FOLDER: 'my-shop',
        CLOUDINARY_API_BASE: `http://127.0.0.1:${mock.port}`,
      },
    });
    try {
      const c = client(srv.base);
      await c.login();
      const r = await c.post('/api/admin/products', { form: productForm({ name: 'Cloud Tee' }) });
      assert.equal(r.status, 201, JSON.stringify(r.data));
      assert.match(r.data.product.images[0], /^https:\/\/res\.cloudinary\.com\/demo\/image\/upload\//);

      const upload = mock.calls.find((x) => x.url === '/v1_1/democloud/image/upload');
      assert.ok(upload, 'upload request reached Cloudinary');
      const text = upload.body.toString('latin1');
      const field = (name) => new RegExp(`name="${name}"\\r\\n\\r\\n([^\\r]*)`).exec(text)?.[1];
      assert.equal(field('api_key'), 'key123');
      assert.equal(field('folder'), 'my-shop');
      const expected = crypto.createHash('sha1').update(`folder=my-shop&timestamp=${field('timestamp')}topsecret`).digest('hex');
      assert.equal(field('signature'), expected, 'signature must match Cloudinary algorithm');
      assert.equal(text.includes('topsecret'), false, 'API secret must never be sent');

      // stored public_id lets us clean up later
      const id = r.data.product.id;
      assert.equal((await c.del(`/api/admin/products/${id}`)).status, 200);
      const destroy = mock.calls.find((x) => x.url === '/v1_1/democloud/image/destroy');
      assert.ok(destroy, 'destroy request sent');
      const params = new URLSearchParams(destroy.body.toString());
      assert.match(params.get('public_id'), /^clothing-store\/mock/);
      const sig = crypto.createHash('sha1').update(`public_id=${params.get('public_id')}&timestamp=${params.get('timestamp')}topsecret`).digest('hex');
      assert.equal(params.get('signature'), sig);
    } finally {
      await srv.stop();
      await mock.close();
    }
  });

  test('if Cloudinary is unreachable the admin gets a clear error and no product is created', async () => {
    const srv = await startServer({
      seed: false,
      env: { CLOUDINARY_CLOUD_NAME: 'x', CLOUDINARY_API_KEY: 'y', CLOUDINARY_API_SECRET: 'z', CLOUDINARY_API_BASE: 'http://127.0.0.1:9' },
    });
    try {
      const c = client(srv.base);
      await c.login();
      const r = await c.post('/api/admin/products', { form: productForm() });
      assert.equal(r.status, 502);
      assert.match(r.data.error, /image storage/i);
      assert.equal((await c.get('/api/admin/products')).data.products.length, 0);
    } finally {
      await srv.stop();
    }
  });
});

describe('first-run admin from environment variables (hosts without a shell)', () => {
  test('admin is created once from ADMIN_USERNAME / ADMIN_PASSWORD', async () => {
    // empty DB, no create-admin script: only the environment variables
    const fs = require('fs');
    const os = require('os');
    const path = require('path');
    const { spawn } = require('child_process');
    const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'store-boot-'));
    const port = 3900 + Math.floor(Math.random() * 90);
    const child = spawn(process.execPath, ['--disable-warning=ExperimentalWarning', 'server.js'], {
      cwd: path.resolve(__dirname, '..'),
      env: { ...process.env, DATA_DIR: dataDir, PORT: String(port), HOST: '127.0.0.1', ADMIN_USERNAME: 'boot', ADMIN_PASSWORD: 'BootPass#12345', CLOUDINARY_CLOUD_NAME: '', CLOUDINARY_API_KEY: '', CLOUDINARY_API_SECRET: '', CLOUDINARY_URL: '' },
      stdio: 'ignore',
    });
    try {
      let up = false;
      for (let i = 0; i < 60 && !up; i += 1) {
        try { up = (await fetch(`http://127.0.0.1:${port}/api/health`)).ok; } catch { await new Promise((r) => setTimeout(r, 100)); }
      }
      assert.ok(up);
      const c = client(`http://127.0.0.1:${port}`);
      assert.equal((await c.login('boot', 'BootPass#12345')).status, 200);
    } finally {
      child.kill('SIGTERM');
      await new Promise((r) => child.once('exit', r));
      fs.rmSync(dataDir, { recursive: true, force: true });
    }
  });
});
