'use strict';
/**
 * Browser end-to-end test (optional developer tool, needs Playwright + Chrome):
 *   NODE_PATH=$(npm root -g) CHROME_PATH=/usr/bin/google-chrome node tests/e2e.js
 * Walks through the real customer and owner flows on a phone-size and a desktop-size screen.
 */
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { chromium } = require('playwright');
const { startServer, PNG } = require('./helpers');

const SHOTS = process.env.SHOTS_DIR || fs.mkdtempSync(path.join(os.tmpdir(), 'shots-'));
fs.mkdirSync(SHOTS, { recursive: true });
let step = 0;
const log = (m) => console.log(`  ${String(++step).padStart(2, '0')}. ${m}`);

async function noHorizontalScroll(page, label) {
  const over = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  assert.ok(over <= 1, `${label}: page scrolls sideways by ${over}px`);
}

(async () => {
  const srv = await startServer({ env: { LOGIN_MAX_ATTEMPTS: '50' } });
  const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || '/usr/bin/google-chrome', args: ['--no-sandbox'] });
  const problems = [];
  const watch = (page, tag) => {
    page.on('pageerror', (e) => problems.push(`[${tag}] pageerror: ${e.message}`));
    page.on('console', (m) => {
      // "Failed to load resource" lines are covered by the response check below
      if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) problems.push(`[${tag}] console: ${m.text()}`);
    });
    // Any failed request is a problem, except the two we trigger on purpose (unknown product, wrong password).
    const expected = [/\/api\/products\/999$/, /\/api\/admin\/login$/];
    page.on('response', (r) => {
      if (r.status() >= 400 && !expected.some((re) => re.test(r.url()))) problems.push(`[${tag}] HTTP ${r.status()} ${r.url()}`);
    });
  };
  const pngFile = path.join(os.tmpdir(), 'e2e-photo.png');
  fs.writeFileSync(pngFile, PNG);

  try {
    /* ============ CUSTOMER on a phone ============ */
    console.log('\nCustomer flow (iPhone-size screen)');
    const phone = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
    const page = await phone.newPage();
    watch(page, 'phone');

    await page.goto(srv.base + '/');
    await page.waitForSelector('#new-grid .card');
    log('home page loads with product cards');
    assert.ok((await page.locator('#featured-grid .card').count()) >= 4);
    assert.ok(await page.locator('#category-row .category-tile').count());
    await noHorizontalScroll(page, 'home');
    await page.screenshot({ path: `${SHOTS}/phone-home.png`, fullPage: true });

    await page.click('.menu-toggle');
    assert.ok(await page.locator('#primary-nav').isVisible());
    log('mobile menu opens');
    await page.click('#primary-nav a[href="/shop"]');
    await page.waitForSelector('#product-grid .card');

    // --- shop: search, filter, sort, sold-out marker
    await page.fill('#search-input', 'kurta');
    await page.waitForFunction(() => document.querySelectorAll('#product-grid .card').length === 2);
    log('search "kurta" filters to 2 products');
    await page.fill('#search-input', '');
    await page.waitForFunction(() => document.querySelectorAll('#product-grid .card').length === 13);
    await page.click('.chip[data-category="Shirts"]');
    await page.waitForFunction(() => document.querySelectorAll('#product-grid .card').length === 2);
    log('category chip "Shirts" filters to 2 products');
    await page.click('.chip[data-category=""]');
    await page.selectOption('#sort-select', 'price_asc');
    await page.waitForTimeout(400);
    const prices = await page.$$eval('#product-grid .price-now', (els) => els.map((e) => Number(e.textContent.replace(/[^\d]/g, ''))));
    assert.deepEqual(prices, [...prices].sort((a, b) => a - b));
    log('sort by price (low to high) works');
    assert.ok(await page.locator('.badge-soldout').count(), 'sold-out badge visible');
    assert.ok(await page.locator('.size-chip.is-off').count(), 'unavailable sizes struck through');
    log('sold-out badge and struck-through sizes are shown');
    await noHorizontalScroll(page, 'shop');
    await page.screenshot({ path: `${SHOTS}/phone-shop.png` });

    // --- product page
    await page.fill('#search-input', 'Oversized');
    await page.waitForFunction(() => document.querySelectorAll('#product-grid .card').length === 1);
    await page.click('#product-grid .card-title a');
    await page.waitForSelector('#add-btn');
    log('product page opens');
    assert.ok(await page.locator('.size-btn[data-size="XXL"]').isDisabled(), 'XXL is out of stock and cannot be picked');
    await page.click('#add-btn');
    assert.match(await page.textContent('#size-hint'), /select a size/i);
    log('adding without a size is blocked with a message');
    await page.click('.size-btn[data-size="M"]');
    await page.click('#qty-plus');
    await page.click('#qty-plus');
    assert.equal(await page.textContent('#qty-out'), '3');
    await page.click('#add-btn');
    await page.waitForSelector('.toast');
    assert.equal((await page.textContent('[data-cart-count]')).trim(), '3');
    log('size M x 3 added; cart badge shows 3');
    await noHorizontalScroll(page, 'product');
    await page.screenshot({ path: `${SHOTS}/phone-product.png`, fullPage: true });
    // related products
    await page.waitForSelector('#related-grid .card');

    // add a second item (different product)
    await page.goto(srv.base + '/product?id=3');
    await page.waitForSelector('#add-btn');
    await page.click('.size-btn[data-size="L"]');
    await page.click('#add-btn');
    await page.waitForSelector('.toast');

    // --- cart: persistence, quantity, size change, remove
    await page.goto(srv.base + '/cart');
    await page.waitForSelector('.cart-line');
    assert.equal(await page.locator('.cart-line').count(), 2);
    await page.reload();
    await page.waitForSelector('.cart-line');
    assert.equal(await page.locator('.cart-line').count(), 2);
    log('cart survives a page refresh (localStorage)');
    const totalText = () => page.textContent('.totals .grand dd');
    assert.equal((await totalText()).replace(/[^\d]/g, ''), String(899 * 3 + 1599));
    log('subtotal = 899x3 + 1599 = 4296');
    await page.locator('.cart-line').first().locator('[data-action="minus"]').click();
    await page.waitForFunction(() => document.querySelector('.totals .grand dd').textContent.replace(/\D/g, '') === '3397');
    log('decrease quantity updates the total');
    await page.locator('.cart-line').first().locator('select.size-select').selectOption('L');
    await page.waitForFunction(() => document.querySelector('.cart-line select.size-select').value === 'L');
    log('changing the size in the cart works');
    await noHorizontalScroll(page, 'cart');
    await page.screenshot({ path: `${SHOTS}/phone-cart.png`, fullPage: true });
    await page.locator('.cart-line').nth(1).locator('[data-action="remove"]').click();
    await page.waitForFunction(() => document.querySelectorAll('.cart-line').length === 1);
    log('remove item works');

    // --- checkout
    await page.click('text=Proceed to checkout');
    await page.waitForSelector('#checkout-form');
    await page.waitForSelector('#summary-lines .sum-line');
    await page.click('#place-order');
    assert.ok(await page.locator('.field-error:not(:empty)').count() >= 5);
    log('empty checkout form shows field errors');
    await page.fill('#fullName', 'Meera Nair');
    await page.fill('#mobile', '98765 12345');
    await page.fill('#address', '45 Lake View Apartments, MG Road');
    await page.fill('#city', 'Kochi');
    await page.fill('#pincode', '682001');
    await page.selectOption('#state', 'Kerala');
    await page.fill('#notes', 'Gift wrap please');
    await noHorizontalScroll(page, 'checkout');
    await page.screenshot({ path: `${SHOTS}/phone-checkout.png`, fullPage: true });
    await page.click('#place-order');
    await page.waitForURL(/order-success/);
    const orderId = (await page.textContent('#order-number')).trim();
    assert.match(orderId, /^ORD-\d{6}-[A-Z2-9]{5}$/);
    log(`order placed, success page shows ${orderId}`);
    assert.ok((await page.textContent('#success-root')).includes('Meera Nair'));
    assert.ok(await page.locator('a[href^="https://wa.me/"]').count());
    assert.equal(await page.locator('[data-cart-count]').isHidden(), true);
    assert.equal((await page.evaluate(() => localStorage.getItem('store_cart_v1'))), '[]');
    log('cart is emptied; WhatsApp confirm button present');
    await noHorizontalScroll(page, 'success');
    await page.screenshot({ path: `${SHOTS}/phone-success.png`, fullPage: true });

    // stock really went down
    // (the line that stayed in the cart was the Linen shirt, size L, quantity 1)
    assert.ok((await page.textContent('#success-root')).includes('Linen Blend Shirt'));
    const linen = await (await fetch(`${srv.base}/api/products?q=Linen`)).json();
    assert.equal(linen.products[0].sizes.find((s) => s.size === 'L').stock, 7 - 1);
    assert.equal(linen.products[0].sizes.find((s) => s.size === 'M').stock, 7, 'other sizes untouched');
    const oversized = await (await fetch(`${srv.base}/api/products?q=Oversized`)).json();
    assert.equal(oversized.products[0].sizes.find((s) => s.size === 'M').stock, 9, 'removed cart item was not ordered');
    log('stock reduced in the database (Linen shirt size L: 7 -> 6); removed item untouched');

    // other pages fit on a phone
    for (const p of ['/collections', '/contact', '/cart']) {
      await page.goto(srv.base + p);
      await noHorizontalScroll(page, p);
    }
    await page.goto(srv.base + '/contact');
    await page.screenshot({ path: `${SHOTS}/phone-contact.png`, fullPage: true });
    log('collections / contact / cart pages have no sideways scrolling');
    await page.goto(srv.base + '/product?id=999');
    await page.waitForSelector('text=Product not found');
    log('unknown product shows a friendly message');

    // --- empty cart protections
    await page.goto(srv.base + '/checkout');
    await page.waitForURL(/\/cart$/);
    log('checkout with an empty cart redirects to the cart');

    // --- stock changes while the customer is shopping
    const p2 = await phone.newPage();
    watch(p2, 'phone2');
    await p2.goto(srv.base + '/product?id=5');
    await p2.waitForSelector('#add-btn');
    await p2.click('.size-btn[data-size="S"]');
    for (let i = 0; i < 5; i += 1) await p2.click('#qty-plus');
    await p2.click('#add-btn');
    await p2.waitForSelector('.toast');
    // someone else buys 4 of the 6 in the meantime
    await fetch(`${srv.base}/api/orders`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ customer: { fullName: 'Other Buyer', mobile: '9123456780', address: '1 Test Street, Delhi Area', city: 'Delhi', state: 'Delhi', pincode: '110001' }, items: [{ productId: 5, size: 'S', quantity: 4 }] }),
    });
    await p2.goto(srv.base + '/cart');
    await p2.waitForSelector('.notice');
    assert.match(await p2.textContent('.notice'), /Only 2 left/);
    log('cart auto-adjusts quantity when stock dropped (6 -> only 2 left)');
    await p2.close();
    await phone.close();

    /* ============ ADMIN on desktop ============ */
    console.log('\nOwner flow (desktop)');
    const desk = await browser.newContext({ viewport: { width: 1360, height: 860 } });
    const a = await desk.newPage();
    watch(a, 'admin');

    await a.goto(srv.base + '/admin');
    await a.waitForURL(/admin\/login/);
    log('/admin redirects to login when logged out');
    await a.fill('#username', 'owner');
    await a.fill('#password', 'wrong');
    await a.click('#login-btn');
    await a.waitForSelector('#login-error:not([hidden])');
    log('wrong password shows an error');
    await a.fill('#password', 'TestPass#2026');
    await a.click('#login-btn');
    await a.waitForURL(srv.base + '/admin');
    await a.waitForSelector('.stat-num');
    await a.waitForFunction(() => document.querySelectorAll('.mini-order').length > 0);
    log('login works; dashboard shows stats and recent orders');
    await a.screenshot({ path: `${SHOTS}/desk-dashboard.png` });

    // products: add with photo (gallery + camera inputs)
    await a.click('text=Products');
    await a.waitForSelector('.prow');
    assert.equal(await a.locator('#camera-input').getAttribute('capture'), 'environment');
    log('camera input has capture="environment" for phones');
    await a.click('#add-product');
    await a.fill('#f-name', 'E2E Linen Kurta');
    await a.selectOption('#f-category', 'Kurtas');
    await a.fill('#f-price', '1,199');
    await a.fill('#f-mrp', '1499');
    await a.fill('#f-desc', 'Added by the browser test');
    await a.fill('#sizes-grid input[data-size="M"]', '2');
    await a.fill('#sizes-grid input[data-size="L"]', '0');
    await a.click('#save-product');
    await a.waitForSelector('#product-error:not([hidden])');
    assert.match(await a.textContent('#product-error'), /photo/i);
    log('saving without a photo is blocked');
    await a.setInputFiles('#gallery-input', pngFile);
    await a.setInputFiles('#camera-input', pngFile);
    await a.waitForFunction(() => document.querySelectorAll('#photo-grid .photo').length === 2);
    await a.screenshot({ path: `${SHOTS}/desk-product-form.png` });
    await a.click('#save-product');
    await a.waitForFunction(() => !document.getElementById('product-dialog').open);
    await a.waitForSelector('.prow:has-text("E2E Linen Kurta")');
    log('product added with 2 photos');

    const publicProduct = await (await fetch(`${srv.base}/api/products?q=E2E`)).json();
    assert.equal(publicProduct.products.length, 1);
    assert.equal(publicProduct.products[0].images.length, 2);
    assert.equal(publicProduct.products[0].sizes.find((s) => s.size === 'L').available, false);
    log('product is live on the public site; size L (stock 0) is unavailable');

    // edit
    await a.locator('.prow:has-text("E2E Linen Kurta") [data-action="edit"]').click();
    await a.fill('#f-name', 'E2E Linen Kurta Edited');
    await a.fill('#sizes-grid input[data-size="L"]', '6');
    await a.locator('#photo-grid .x').first().click();
    await a.click('#save-product');
    await a.waitForSelector('.prow:has-text("E2E Linen Kurta Edited")');
    const edited = await (await fetch(`${srv.base}/api/products?q=Edited`)).json();
    assert.equal(edited.products[0].images.length, 1);
    assert.equal(edited.products[0].sizes.find((s) => s.size === 'L').stock, 6);
    log('edit: renamed, restocked size L, removed one photo');

    // sold out toggle
    await a.locator('.prow:has-text("Edited") [data-action="soldout"]').click();
    await a.waitForSelector('.prow:has-text("Edited") .tag-soldout');
    const so = await (await fetch(`${srv.base}/api/products?q=Edited`)).json();
    assert.equal(so.products[0].soldOut, true);
    log('"Mark sold out" hides sizes from customers');

    // delete with confirmation (cancel first, then confirm)
    await a.locator('.prow:has-text("Edited") [data-action="delete"]').click();
    await a.waitForSelector('.confirm-dialog');
    await a.click('.confirm-dialog [data-r="0"]');
    assert.equal(await a.locator('.prow:has-text("Edited")').count(), 1);
    await a.locator('.prow:has-text("Edited") [data-action="delete"]').click();
    await a.click('.confirm-dialog [data-r="1"]');
    await a.waitForFunction(() => !document.body.textContent.includes('E2E Linen Kurta Edited'));
    const gone = await (await fetch(`${srv.base}/api/products?q=Edited`)).json();
    assert.equal(gone.products.length, 0);
    log('delete asks for confirmation; after confirming it disappears from the store');

    // orders
    await a.click('text=Orders');
    await a.waitForSelector('.order-card');
    await a.locator('.order-card', { hasText: orderId }).locator('[data-action="toggle"]').click();
    const detail = await a.locator('.order-card', { hasText: orderId }).textContent();
    assert.ok(detail.includes('Meera Nair') && detail.includes('Lake View') && detail.includes('Kochi') && detail.includes('Linen Blend Shirt'));
    assert.ok(detail.includes('Gift wrap please'));
    log('order details show customer, address, items, notes');
    assert.ok((await a.locator('.order-card', { hasText: orderId }).locator('a:has-text("WhatsApp")').getAttribute('href')).startsWith('https://wa.me/919876512345'));
    log('WhatsApp button links to the customer number');
    await a.screenshot({ path: `${SHOTS}/desk-orders.png` });
    await a.locator('.order-card', { hasText: orderId }).locator('select[data-action="status"]').selectOption('Shipped');
    await a.waitForSelector('.order-card:has-text("' + orderId + '") .status-Shipped');
    log('order status changed to Shipped');
    await a.click('.chip[data-status="Shipped"]');
    await a.waitForFunction(() => document.querySelectorAll('.order-card').length === 1);
    log('status filter works');

    // logout
    await a.click('#logout-btn');
    await a.waitForURL(/admin\/login/);
    await a.goto(srv.base + '/admin/orders');
    await a.waitForURL(/admin\/login/);
    log('logout works; admin pages are locked again');

    /* ============ Desktop storefront look ============ */
    const d = await desk.newPage();
    watch(d, 'desk');
    await d.goto(srv.base + '/');
    await d.waitForSelector('#new-grid .card');
    await d.screenshot({ path: `${SHOTS}/desk-home.png`, fullPage: true });
    await d.goto(srv.base + '/product?id=3');
    await d.waitForSelector('#add-btn');
    await d.screenshot({ path: `${SHOTS}/desk-product.png` });
    await noHorizontalScroll(d, 'desktop product');
    log('desktop layouts captured');
    await desk.close();

    /* ============ Tablet ============ */
    const tab = await browser.newContext({ viewport: { width: 820, height: 1180 } });
    const t = await tab.newPage();
    watch(t, 'tablet');
    for (const p of ['/', '/shop', '/product?id=1', '/collections', '/contact']) {
      await t.goto(srv.base + p);
      await t.waitForTimeout(500);
      await noHorizontalScroll(t, `tablet ${p}`);
    }
    log('tablet size: no sideways scrolling');
    await tab.close();

    // Browser console must be clean (no CSP violations, no JS errors)
    assert.deepEqual(problems, [], `Browser problems:\n${problems.join('\n')}`);
    log('no JavaScript errors or CSP violations in any browser console');
    console.log(`\nAll browser checks passed. Screenshots: ${SHOTS}\n`);
  } catch (err) {
    console.error('\nE2E FAILED:', err.message);
    if (problems.length) console.error('Browser problems so far:\n' + problems.join('\n'));
    process.exitCode = 1;
  } finally {
    await browser.close();
    await srv.stop();
  }
})();
