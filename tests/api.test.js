'use strict';
const { test, describe, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { startServer, client, productForm, customer, PNG } = require('./helpers');

let srv;
let pub; // anonymous visitor
let admin; // logged-in owner

before(async () => {
  srv = await startServer({ env: { LOGIN_MAX_ATTEMPTS: '50' } });
  pub = client(srv.base);
  admin = client(srv.base);
});
after(async () => srv && srv.stop());

const findProduct = async (name) => (await pub.get('/api/products?limit=100')).data.products.find((p) => p.name.includes(name));

describe('public pages and catalogue', () => {
  test('all storefront pages render with the shop name filled in', async () => {
    for (const p of ['/', '/shop', '/product', '/collections', '/contact', '/cart', '/checkout', '/order-success']) {
      const r = await pub.get(p);
      assert.equal(r.status, 200, p);
      assert.match(r.data, /Thread &amp; Co\./, `${p} should contain the escaped shop name`);
      assert.doesNotMatch(r.data, /\{\{/, `${p} has an unreplaced template tag`);
    }
  });

  test('unknown page gives 404 page, static files and traversal are safe', async () => {
    assert.equal((await pub.get('/does-not-exist')).status, 404);
    assert.equal((await pub.get('/css/store.css')).status, 200);
    assert.equal((await pub.get('/img/hero.png')).status, 200);
    const trav = await pub.get('/img/..%2f..%2fpackage.json');
    assert.ok([400, 404].includes(trav.status));
    assert.equal((await pub.get('/uploads/..%2f..%2fpackage.json')).status >= 400, true);
    assert.equal((await pub.get('/src/config/index.js')).status, 404, 'source code must not be served');
    assert.equal((await pub.get('/.env')).status, 404);
  });

  test('security headers are set', async () => {
    const r = await pub.get('/', { raw: true });
    assert.match(r.headers.get('content-security-policy'), /script-src 'self'/);
    assert.equal(r.headers.get('x-content-type-options'), 'nosniff');
    assert.equal(r.headers.get('x-frame-options'), 'DENY');
  });

  test('config exposes only public data', async () => {
    const r = await pub.get('/api/config');
    assert.equal(r.status, 200);
    assert.equal(r.data.shopName, 'Thread & Co.');
    assert.equal(JSON.stringify(r.data).includes('secret'), false);
    assert.deepEqual(r.data.sizes, ['S', 'M', 'L', 'XL', 'XXL']);
  });

  test('product list, newest first, with discount and sizes', async () => {
    const r = await pub.get('/api/products');
    assert.equal(r.status, 200);
    assert.equal(r.data.products.length, 13);
    const dates = r.data.products.map((p) => p.createdAt);
    assert.deepEqual([...dates].sort().reverse(), dates, 'newest first');
    const tee = r.data.products.find((p) => p.name === 'Classic Crew Neck Tee');
    assert.equal(tee.discountPercent, 30);
    assert.equal(tee.soldOut, false);
    assert.deepEqual(tee.sizes.map((s) => s.size), ['S', 'M', 'L', 'XL', 'XXL']);
  });

  test('sorting by price works both ways', async () => {
    const asc = (await pub.get('/api/products?sort=price_asc')).data.products.map((p) => p.sellingPrice);
    const desc = (await pub.get('/api/products?sort=price_desc')).data.products.map((p) => p.sellingPrice);
    assert.deepEqual(asc, [...asc].sort((a, b) => a - b));
    assert.deepEqual(desc, [...desc].sort((a, b) => b - a));
  });

  test('search and category filter', async () => {
    const s = await pub.get('/api/products?q=kurta');
    assert.equal(s.data.products.length, 2);
    const c = await pub.get(`/api/products?category=${encodeURIComponent('Jeans & Trousers')}`);
    assert.equal(c.data.products.length, 2);
    const none = await pub.get('/api/products?q=zzzzzz');
    assert.equal(none.data.products.length, 0);
    // wildcard characters are treated as plain text, not SQL wildcards
    const pct = await pub.get('/api/products?q=%25');
    assert.equal(pct.data.products.length, 0);
    const inj = await pub.get(`/api/products?q=${encodeURIComponent("' OR 1=1 --")}`);
    assert.equal(inj.status, 200);
    assert.equal(inj.data.products.length, 0);
  });

  test('featured filter and exclude', async () => {
    const f = await pub.get('/api/products?featured=1');
    assert.ok(f.data.products.length >= 5 && f.data.products.every((p) => p.isFeatured));
    const first = (await pub.get('/api/products')).data.products[0];
    const ex = await pub.get(`/api/products?exclude=${first.id}`);
    assert.ok(ex.data.products.every((p) => p.id !== first.id));
  });

  test('sold-out and unavailable sizes are reported', async () => {
    const jacket = await findProduct('Quilted Winter Jacket');
    assert.equal(jacket.soldOut, true);
    assert.ok(jacket.sizes.every((s) => !s.available));
    const tee = await findProduct('Oversized Tee');
    assert.equal(tee.soldOut, false);
    assert.equal(tee.sizes.find((s) => s.size === 'XXL').available, false);
  });

  test('product detail 200 / 404 / bad id', async () => {
    const p = await findProduct('Linen Blend');
    const ok = await pub.get(`/api/products/${p.id}`);
    assert.equal(ok.status, 200);
    assert.equal(ok.data.product.images.length, 3);
    assert.equal((await pub.get('/api/products/99999')).status, 404);
    assert.equal((await pub.get('/api/products/abc')).status, 404);
  });

  test('categories endpoint returns counts and cover images', async () => {
    const r = await pub.get('/api/categories');
    const shirts = r.data.categories.find((c) => c.name === 'Shirts');
    assert.equal(shirts.count, 2);
    assert.ok(shirts.image);
    assert.equal(r.data.categories.find((c) => c.name === 'Accessories').count, 0);
  });
});

describe('cart validation (server decides prices and stock)', () => {
  test('prices come from the database', async () => {
    const tee = await findProduct('Classic Crew');
    const r = await pub.post('/api/cart/validate', { json: { items: [{ productId: tee.id, size: 'M', quantity: 2, unitPrice: 1 }] } });
    assert.equal(r.status, 200);
    assert.equal(r.data.lines[0].unitPrice, 699);
    assert.equal(r.data.subtotal, 1398);
    assert.equal(r.data.canCheckout, true);
  });

  test('unavailable size, reduced quantity and removed product are flagged', async () => {
    const tee = await findProduct('Oversized Tee');
    const shirt = await findProduct('Linen Blend');
    const r = await pub.post('/api/cart/validate', {
      json: { items: [{ productId: tee.id, size: 'XXL', quantity: 1 }, { productId: shirt.id, size: 'XL', quantity: 9 }, { productId: 99999, size: 'M', quantity: 1 }] },
    });
    const [a, b, c] = r.data.lines;
    assert.equal(a.status, 'unavailable');
    assert.equal(b.status, 'reduced');
    assert.equal(b.adjustedQuantity, 3);
    assert.equal(c.status, 'removed');
    assert.equal(r.data.canCheckout, false);
  });

  test('bad input is rejected', async () => {
    assert.equal((await pub.post('/api/cart/validate', { json: { items: [{ productId: 1, size: 'XS', quantity: 1 }] } })).status, 400);
    assert.equal((await pub.post('/api/cart/validate', { json: { items: [{ productId: 1, size: 'M', quantity: -3 }] } })).status, 400);
    assert.equal((await pub.post('/api/cart/validate', { json: { items: 'nope' } })).status, 400);
    assert.equal((await pub.post('/api/cart/validate', { form: 'x=1', headers: { 'Content-Type': 'text/plain' } })).status, 415);
  });
});

describe('checkout and stock', () => {
  test('validation errors are reported per field', async () => {
    const tee = await findProduct('Classic Crew');
    const r = await pub.post('/api/orders', {
      json: { customer: { ...customer, mobile: '12345', pincode: '12', fullName: '', city: '', state: 'Atlantis', address: 'short' }, items: [{ productId: tee.id, size: 'M', quantity: 1 }] },
    });
    assert.equal(r.status, 400);
    for (const k of ['mobile', 'pincode', 'fullName', 'city', 'state', 'address']) assert.ok(r.data.details[k], `missing error for ${k}`);
    assert.equal((await pub.post('/api/orders', { json: { customer, items: [] } })).status, 400);
  });

  test('order is saved, total is calculated on the server, stock is reduced', async () => {
    const tee = await findProduct('Classic Crew');
    const before = tee.sizes.find((s) => s.size === 'L').stock;
    const r = await pub.post('/api/orders', {
      json: {
        customer: { ...customer, mobile: '+91 98765 43210' },
        items: [{ productId: tee.id, size: 'L', quantity: 2, unitPrice: 1, total: 1 }],
        paymentMethod: 'COD',
        notes: 'Please call before delivery',
        total: 1,
        subtotal: 1,
      },
    });
    assert.equal(r.status, 201, JSON.stringify(r.data));
    const o = r.data.order;
    assert.match(o.orderNumber, /^ORD-\d{6}-[A-Z2-9]{5}$/);
    assert.equal(o.total, 1398);
    assert.equal(o.subtotal, 1398);
    assert.equal(o.status, 'Pending');
    assert.equal(o.customer.mobile, '9876543210');
    assert.equal(o.items[0].name, 'Classic Crew Neck Tee');
    assert.equal(o.whatsappLink, undefined, 'owner-only link must not leak to customers');
    const after = (await findProduct('Classic Crew')).sizes.find((s) => s.size === 'L').stock;
    assert.equal(after, before - 2);
  });

  test('unavailable size and not enough stock are rejected with 409 and nothing changes', async () => {
    const tee = await findProduct('Classic Crew');
    const oversized = await findProduct('Oversized Tee');
    const stockBefore = tee.sizes.find((s) => s.size === 'S').stock;
    const r = await pub.post('/api/orders', {
      json: { customer, items: [{ productId: tee.id, size: 'S', quantity: 1 }, { productId: oversized.id, size: 'XXL', quantity: 1 }] },
    });
    assert.equal(r.status, 409);
    assert.equal(r.data.details.items[0].size, 'XXL');
    assert.equal((await findProduct('Classic Crew')).sizes.find((s) => s.size === 'S').stock, stockBefore, 'first item must not be deducted (all-or-nothing)');

    const tooMany = await pub.post('/api/orders', { json: { customer, items: [{ productId: tee.id, size: 'XXL', quantity: 20 }] } });
    assert.equal(tooMany.status, 409);
    assert.equal(tooMany.data.details.items[0].available, 4);
  });

  test('sold-out product cannot be ordered', async () => {
    const jacket = await findProduct('Quilted Winter Jacket');
    const r = await pub.post('/api/orders', { json: { customer, items: [{ productId: jacket.id, size: 'M', quantity: 1 }] } });
    assert.equal(r.status, 409);
  });

  test('bot honeypot is rejected', async () => {
    const tee = await findProduct('Classic Crew');
    const r = await pub.post('/api/orders', { json: { website: 'http://spam', customer, items: [{ productId: tee.id, size: 'M', quantity: 1 }] } });
    assert.equal(r.status, 400);
  });

  test('stock reaching zero marks the size unavailable automatically, and the product sold out when all sizes are gone', async () => {
    await admin.login();
    const created = await admin.post('/api/admin/products', { form: productForm({ name: 'Last Piece Tee', sizes: [{ size: 'M', stock: 1 }, { size: 'L', stock: 1 }] }) });
    assert.equal(created.status, 201, JSON.stringify(created.data));
    const id = created.data.product.id;
    await pub.post('/api/orders', { json: { customer, items: [{ productId: id, size: 'M', quantity: 1 }] } });
    let p = (await pub.get(`/api/products/${id}`)).data.product;
    assert.equal(p.sizes.find((s) => s.size === 'M').available, false);
    assert.equal(p.soldOut, false);
    await pub.post('/api/orders', { json: { customer, items: [{ productId: id, size: 'L', quantity: 1 }] } });
    p = (await pub.get(`/api/products/${id}`)).data.product;
    assert.equal(p.soldOut, true);
  });

  test('two customers racing for the last item: exactly one wins (no overselling)', async () => {
    await admin.login();
    const created = await admin.post('/api/admin/products', { form: productForm({ name: 'Race Hoodie', sizes: [{ size: 'XL', stock: 1 }] }) });
    const id = created.data.product.id;
    const results = await Promise.all(
      Array.from({ length: 8 }, () => pub.post('/api/orders', { json: { customer, items: [{ productId: id, size: 'XL', quantity: 1 }] } }))
    );
    const wins = results.filter((r) => r.status === 201).length;
    const losses = results.filter((r) => r.status === 409).length;
    assert.equal(wins, 1);
    assert.equal(losses, 7);
    const p = (await pub.get(`/api/products/${id}`)).data.product;
    assert.equal(p.sizes[0].stock, 0);
  });
});

describe('admin security', () => {
  test('admin API is protected', async () => {
    const anon = client(srv.base);
    for (const [m, u] of [['get', '/api/admin/me'], ['get', '/api/admin/products'], ['get', '/api/admin/orders'], ['get', '/api/admin/dashboard'], ['get', '/api/admin/backup']]) {
      assert.equal((await anon[m](u)).status, 401, u);
    }
    assert.equal((await anon.post('/api/admin/products', { form: productForm() })).status, 401);
    assert.equal((await anon.del('/api/admin/products/1')).status, 401);
    assert.equal((await anon.patch('/api/admin/orders/1/status', { json: { status: 'Shipped' } })).status, 401);
  });

  test('admin pages redirect to login when logged out, and load when logged in', async () => {
    const anon = client(srv.base);
    for (const p of ['/admin', '/admin/products', '/admin/orders']) {
      const r = await anon.get(p);
      assert.equal(r.status, 302, p);
      assert.equal(r.headers.get('location'), '/admin/login');
    }
    assert.equal((await anon.get('/admin/login')).status, 200);
    const c = client(srv.base);
    await c.login();
    for (const p of ['/admin', '/admin/products', '/admin/orders']) {
      const r = await c.get(p);
      assert.equal(r.status, 200, p);
      assert.doesNotMatch(r.data, /\{\{/);
    }
    assert.equal((await c.get('/admin/login')).status, 302, 'logged-in owner is sent to the dashboard');
  });

  test('wrong credentials are rejected without revealing which part was wrong', async () => {
    const c = client(srv.base);
    const a = await c.login('owner', 'wrong-password');
    const b = await c.login('nobody', 'TestPass#2026');
    assert.equal(a.status, 401);
    assert.equal(b.status, 401);
    assert.equal(a.data.error, b.data.error);
    assert.equal((await c.post('/api/admin/login', { json: {}, csrf: false })).status, 401);
  });

  test('login sets a secure-style cookie; session works; logout destroys it', async () => {
    const c = client(srv.base);
    const res = await c.login();
    assert.equal(res.status, 200);
    const setCookie = res.headers.getSetCookie().join(';');
    assert.match(setCookie, /HttpOnly/);
    assert.match(setCookie, /SameSite=Lax/);
    assert.equal((await c.get('/api/admin/me')).data.username, 'owner');
    const old = c.state.cookie;
    assert.equal((await c.post('/api/admin/logout', { json: {} })).status, 200);
    const stale = client(srv.base);
    stale.state.cookie = old;
    assert.equal((await stale.get('/api/admin/me')).status, 401, 'old session id must be dead after logout');
  });

  test('state-changing admin calls need the CSRF token and a same-site origin', async () => {
    const c = client(srv.base);
    await c.login();
    assert.equal((await c.post('/api/admin/products', { form: productForm(), csrf: false })).status, 403);
    assert.equal((await c.post('/api/admin/logout', { json: {}, headers: { 'X-CSRF-Token': 'wrong' }, csrf: false })).status, 403);
    const evil = await c.post('/api/admin/logout', { json: {}, headers: { Origin: 'https://evil.example' } });
    assert.equal(evil.status, 403);
  });

  test('password is stored as a salted hash, not plain text', async () => {
    const hash = await srv.adminHash();
    assert.match(hash, /^scrypt\$\d+\$\d+\$\d+\$/);
    assert.equal(hash.includes('TestPass'), false);
  });
});

describe('admin product management', () => {
  let id;
  before(async () => {
    await admin.login();
  });

  test('create with photo (stored locally when Cloudinary is not configured)', async () => {
    const r = await admin.post('/api/admin/products', {
      form: productForm({ name: 'Denim Jacket', category: 'Jackets & Hoodies', sellingPrice: '2,499', mrp: '3499', sizes: [{ size: 'S', stock: 3 }, { size: 'M', stock: 0 }], extra: { isFeatured: 'true' } }),
    });
    assert.equal(r.status, 201, JSON.stringify(r.data));
    id = r.data.product.id;
    assert.equal(r.data.product.sellingPrice, 2499);
    assert.equal(r.data.product.discountPercent, 29);
    assert.equal(r.data.product.isFeatured, true);
    const imgUrl = r.data.product.images[0];
    assert.match(imgUrl, /^\/uploads\/.+\.png$/);
    const img = await pub.get(imgUrl, { raw: true });
    assert.equal(img.status, 200);
    assert.equal(img.headers.get('content-type'), 'image/png');
    // public catalogue shows it
    assert.ok(await findProduct('Denim Jacket'));
  });

  test('validation: missing fields, bad price, MRP below price, unknown category, no photo', async () => {
    const bad = await admin.post('/api/admin/products', { form: productForm({ name: '', sellingPrice: 'abc', category: 'Nope', sizes: [] }) });
    assert.equal(bad.status, 400);
    assert.ok(bad.data.details.name && bad.data.details.sellingPrice && bad.data.details.category && bad.data.details.sizes);
    const mrp = await admin.post('/api/admin/products', { form: productForm({ sellingPrice: '1000', mrp: '500' }) });
    assert.equal(mrp.status, 400);
    assert.ok(mrp.data.details.mrp);
    const noPhoto = await admin.post('/api/admin/products', { form: productForm({ image: null }) });
    assert.equal(noPhoto.status, 400);
    const dec = await admin.post('/api/admin/products', { form: productForm({ sellingPrice: '99.5' }) });
    assert.equal(dec.status, 400);
    const dupSize = await admin.post('/api/admin/products', { form: productForm({ sizes: [{ size: 'M', stock: 1 }, { size: 'M', stock: 2 }] }) });
    assert.equal(dupSize.status, 400);
    const badSize = await admin.post('/api/admin/products', { form: productForm({ sizes: [{ size: 'XS', stock: 1 }] }) });
    assert.equal(badSize.status, 400);
    const negStock = await admin.post('/api/admin/products', { form: productForm({ sizes: [{ size: 'M', stock: -1 }] }) });
    assert.equal(negStock.status, 400);
  });

  test('image upload rejects non-images (even when named .png) and oversized files', async () => {
    const f = productForm({ image: null });
    f.append('images', new Blob(['<script>alert(1)</script>'], { type: 'image/png' }), 'evil.png');
    const r = await admin.post('/api/admin/products', { form: f });
    assert.equal(r.status, 400);
    assert.match(r.data.error, /not a supported image/);

    const big = Buffer.concat([PNG, Buffer.alloc(6 * 1024 * 1024)]);
    const r2 = await admin.post('/api/admin/products', { form: productForm({ image: big }) });
    assert.equal(r2.status, 400);
    assert.match(r2.data.error, /too large/);
    assert.equal(admin.state.cookie.length > 0, true);
  });

  test('edit: change details and stock, add a second photo', async () => {
    const r = await admin.put(`/api/admin/products/${id}`, {
      form: productForm({ name: 'Denim Jacket Classic', category: 'Jackets & Hoodies', sellingPrice: '2299', mrp: '3499', sizes: [{ size: 'S', stock: 10 }, { size: 'M', stock: 4 }, { size: 'XL', stock: 2 }], image: PNG }),
    });
    assert.equal(r.status, 200, JSON.stringify(r.data));
    const p = r.data.product;
    assert.equal(p.name, 'Denim Jacket Classic');
    assert.equal(p.images.length, 2);
    assert.deepEqual(p.sizes.map((s) => [s.size, s.stock]), [['S', 10], ['M', 4], ['XL', 2]]);
    assert.equal(p.sizes.find((s) => s.size === 'M').available, true, 'restocked size becomes available again');
  });

  test('edit: remove a photo but never the last one; make a photo the cover', async () => {
    let p = (await admin.get(`/api/admin/products/${id}`)).data.product;
    const [first, second] = p.imageDetails;
    const keepFields = { name: p.name, category: p.category, sellingPrice: String(p.sellingPrice), mrp: String(p.mrp), sizes: p.sizes.map((s) => ({ size: s.size, stock: s.stock })), image: null };
    const cover = await admin.post(`/api/admin/products/${id}/images/${second.id}/cover`, { json: {} });
    assert.equal(cover.data.product.imageDetails[0].id, second.id);
    const rm = await admin.put(`/api/admin/products/${id}`, { form: productForm({ ...keepFields, extra: { removeImageIds: JSON.stringify([first.id]) } }) });
    assert.equal(rm.status, 200);
    assert.equal(rm.data.product.images.length, 1);
    const last = await admin.put(`/api/admin/products/${id}`, { form: productForm({ ...keepFields, extra: { removeImageIds: JSON.stringify([second.id]) } }) });
    assert.equal(last.status, 400);
    assert.match(last.data.error, /at least one photo/);
  });

  test('mark Sold Out / available', async () => {
    const off = await admin.patch(`/api/admin/products/${id}/sold-out`, { json: { soldOut: true } });
    assert.equal(off.data.product.soldOut, true);
    assert.equal((await findProduct('Denim Jacket')).soldOut, true);
    const order = await pub.post('/api/orders', { json: { customer, items: [{ productId: id, size: 'S', quantity: 1 }] } });
    assert.equal(order.status, 409);
    const on = await admin.patch(`/api/admin/products/${id}/sold-out`, { json: { soldOut: false } });
    assert.equal(on.data.product.soldOut, false);
  });

  test('delete removes it from the public catalogue, but old orders keep their snapshot', async () => {
    const order = await pub.post('/api/orders', { json: { customer, items: [{ productId: id, size: 'S', quantity: 1 }] } });
    assert.equal(order.status, 201);
    const orderNumber = order.data.order.orderNumber;
    const d = await admin.del(`/api/admin/products/${id}`);
    assert.equal(d.status, 200);
    assert.equal((await pub.get(`/api/products/${id}`)).status, 404);
    assert.equal(await findProduct('Denim Jacket'), undefined);
    const orders = (await admin.get(`/api/admin/orders?q=${orderNumber}`)).data.orders;
    assert.equal(orders.length, 1);
    assert.equal(orders[0].items[0].name, 'Denim Jacket Classic');
    assert.equal(orders[0].items[0].unitPrice, 2299);
    assert.equal((await admin.del('/api/admin/products/99999')).status, 404);
  });

  test('admin product list includes stock details', async () => {
    const r = await admin.get('/api/admin/products');
    assert.equal(r.status, 200);
    assert.ok(r.data.products[0].imageDetails && 'totalStock' in r.data.products[0]);
    assert.ok(r.data.categories.includes('Shirts'));
  });
});

describe('admin orders', () => {
  let order;
  before(async () => {
    await admin.login();
    const tee = await findProduct('Cotton Shorts');
    const r = await pub.post('/api/orders', { json: { customer, items: [{ productId: tee.id, size: 'M', quantity: 3 }], paymentMethod: 'WHATSAPP_UPI' } });
    order = r.data.order;
  });

  test('dashboard numbers', async () => {
    const r = await admin.get('/api/admin/dashboard');
    assert.equal(r.status, 200);
    assert.ok(r.data.totalProducts >= 13);
    assert.ok(r.data.totalOrders >= 1);
    assert.ok(r.data.pendingOrders >= 1);
    assert.ok(Array.isArray(r.data.recentOrders) && r.data.recentOrders.length > 0);
  });

  test('list shows customer, address, items, payment and a WhatsApp link', async () => {
    const r = await admin.get('/api/admin/orders');
    const o = r.data.orders.find((x) => x.orderNumber === order.orderNumber);
    assert.equal(o.customer.fullName, customer.fullName);
    assert.equal(o.customer.address, customer.address);
    assert.equal(o.paymentMethod, 'WHATSAPP_UPI');
    assert.match(o.whatsappLink, /^https:\/\/wa\.me\/919876543210\?text=/);
    assert.ok(r.data.counts.Pending >= 1 && r.data.counts.all >= 1);
  });

  test('filter by status and search by name/mobile', async () => {
    assert.ok((await admin.get('/api/admin/orders?status=Pending')).data.orders.every((o) => o.status === 'Pending'));
    assert.equal((await admin.get('/api/admin/orders?status=Delivered')).data.orders.length, 0);
    assert.ok((await admin.get('/api/admin/orders?q=Asha')).data.orders.length > 0);
    assert.ok((await admin.get('/api/admin/orders?q=98765')).data.orders.length > 0);
    assert.equal((await admin.get('/api/admin/orders?q=nobody-here')).data.orders.length, 0);
  });

  test('status updates and validation', async () => {
    for (const s of ['Confirmed', 'Shipped', 'Delivered']) {
      const r = await admin.patch(`/api/admin/orders/${order.id}/status`, { json: { status: s } });
      assert.equal(r.status, 200);
      assert.equal(r.data.order.status, s);
    }
    assert.equal((await admin.patch(`/api/admin/orders/${order.id}/status`, { json: { status: 'Banana' } })).status, 400);
    assert.equal((await admin.patch('/api/admin/orders/99999/status', { json: { status: 'Shipped' } })).status, 404);
  });

  test('cancelling returns stock; re-opening takes it again (and fails if sold meanwhile)', async () => {
    const shorts = () => findProduct('Cotton Shorts').then((p) => p.sizes.find((s) => s.size === 'M').stock);
    const base = await shorts();
    await admin.patch(`/api/admin/orders/${order.id}/status`, { json: { status: 'Cancelled' } });
    assert.equal(await shorts(), base + 3);
    await admin.patch(`/api/admin/orders/${order.id}/status`, { json: { status: 'Pending' } });
    assert.equal(await shorts(), base);
    // cancelling twice must not add stock twice
    await admin.patch(`/api/admin/orders/${order.id}/status`, { json: { status: 'Cancelled' } });
    await admin.patch(`/api/admin/orders/${order.id}/status`, { json: { status: 'Cancelled' } });
    assert.equal(await shorts(), base + 3);
    // someone buys nearly everything, then re-opening must be refused
    const p = await findProduct('Cotton Shorts');
    const m = p.sizes.find((s) => s.size === 'M').stock;
    await pub.post('/api/orders', { json: { customer, items: [{ productId: p.id, size: 'M', quantity: m }] } });
    const reopen = await admin.patch(`/api/admin/orders/${order.id}/status`, { json: { status: 'Pending' } });
    assert.equal(reopen.status, 409);
    assert.equal((await admin.get(`/api/admin/orders?q=${order.orderNumber}`)).data.orders[0].status, 'Cancelled');
  });

  test('backup downloads a real SQLite file (PostgreSQL is backed up by Neon instead)', async () => {
    const r = await admin.get('/api/admin/backup', { raw: true });
    if (srv.driver === 'postgres') {
      assert.equal(r.status, 501);
      assert.match((await r.json()).error, /Neon/);
      return;
    }
    assert.equal(r.status, 200);
    assert.match(r.headers.get('content-disposition'), /store-backup-.*\.db/);
    const buf = Buffer.from(await r.arrayBuffer());
    assert.equal(buf.slice(0, 15).toString(), 'SQLite format 3');
  });
});

describe('API hygiene', () => {
  test('unknown API route, wrong method, bad JSON, oversize body', async () => {
    assert.equal((await pub.get('/api/nope')).status, 404);
    assert.equal((await pub.put('/api/products')).status, 405);
    const bad = await fetch(`${srv.base}/api/cart/validate`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{oops' });
    assert.equal(bad.status, 400);
    const big = await fetch(`${srv.base}/api/orders`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ pad: 'x'.repeat(200 * 1024) }) });
    assert.equal(big.status, 413);
  });

  test('text with HTML is stored as text and returned unchanged (pages escape it on display)', async () => {
    await admin.login();
    const name = '<img src=x onerror=alert(1)> Tee';
    const r = await admin.post('/api/admin/products', { form: productForm({ name }) });
    assert.equal(r.status, 201);
    assert.equal(r.data.product.name, name);
    const html = (await pub.get('/shop')).data;
    assert.equal(html.includes('onerror=alert'), false, 'server-rendered pages never contain product text');
  });

  test('admin can change password, old one stops working', async () => {
    const c = client(srv.base);
    await c.login();
    assert.equal((await c.post('/api/admin/change-password', { json: { currentPassword: 'bad', newPassword: 'NewPass#12345' } })).status, 400);
    assert.equal((await c.post('/api/admin/change-password', { json: { currentPassword: 'TestPass#2026', newPassword: 'short' } })).status, 400);
    assert.equal((await c.post('/api/admin/change-password', { json: { currentPassword: 'TestPass#2026', newPassword: 'NewPass#12345' } })).status, 200);
    assert.equal((await client(srv.base).login('owner', 'TestPass#2026')).status, 401);
    assert.equal((await client(srv.base).login('owner', 'NewPass#12345')).status, 200);
    await c.post('/api/admin/change-password', { json: { currentPassword: 'NewPass#12345', newPassword: 'TestPass#2026' } });
  });
});
