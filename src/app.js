'use strict';
const path = require('path');
const config = require('./config');
const api = require('./routes/api');
const RateLimiter = require('./lib/rateLimiter');
const { HttpError, json, redirect, send, sendFile } = require('./lib/http');
const { renderPage } = require('./lib/templates');
const { applySecurityHeaders, checkOrigin, clientIp } = require('./middleware/security');
const { readSession } = require('./middleware/session');

const apiLimiter = new RateLimiter({ windowMs: 60 * 1000, max: 600 });

// Clean URLs -> HTML files
const STORE_PAGES = {
  '/': 'index',
  '/shop': 'shop',
  '/product': 'product',
  '/collections': 'collections',
  '/contact': 'contact',
  '/cart': 'cart',
  '/checkout': 'checkout',
  '/order-success': 'success',
};
const ADMIN_PAGES = {
  '/admin': 'dashboard',
  '/admin/products': 'products',
  '/admin/orders': 'orders',
};

const STATIC_PREFIXES = ['/css/', '/js/', '/img/'];

function safeJoin(root, relative) {
  const full = path.join(root, relative);
  return full.startsWith(root + path.sep) ? full : null;
}

async function handleApi(ctx) {
  const { req, res, pathname } = ctx;
  const limit = apiLimiter.consume(ctx.ip);
  if (!limit.allowed) {
    res.setHeader('Retry-After', String(limit.retryAfter));
    throw new HttpError(429, 'Too many requests. Please slow down.');
  }
  checkOrigin(ctx);

  const { route, params, methodNotAllowed } = api.find(req.method, pathname);
  if (!route) throw new HttpError(methodNotAllowed ? 405 : 404, methodNotAllowed ? 'Method not allowed.' : 'Not found.');
  ctx.params = params;
  for (const handler of route.handlers) {
    await handler(ctx);
    if (res.writableEnded || res.headersSent) return; // finished, or still streaming a download
  }
  if (!res.writableEnded && !res.headersSent) throw new Error(`Handler for ${req.method} ${pathname} did not send a response`);
}

async function handlePage(ctx) {
  const { req, res, pathname } = ctx;
  if (!['GET', 'HEAD'].includes(req.method)) throw new HttpError(405, 'Method not allowed.');

  // ----- Admin pages -----
  if (pathname === '/admin/login') {
    if (await readSession(req)) return redirect(res, '/admin');
    const html = await renderPage(path.join(config.adminDir, 'login.html'), path.join(config.adminDir, 'partials'));
    return send(res, 200, html, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
  }
  if (ADMIN_PAGES[pathname]) {
    if (!(await readSession(req))) return redirect(res, '/admin/login');
    const html = await renderPage(path.join(config.adminDir, `${ADMIN_PAGES[pathname]}.html`), path.join(config.adminDir, 'partials'));
    return send(res, 200, html, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
  }

  // ----- Storefront pages -----
  if (STORE_PAGES[pathname]) {
    const html = await renderPage(path.join(config.pagesDir, `${STORE_PAGES[pathname]}.html`), path.join(config.pagesDir, 'partials'));
    return send(res, 200, req.method === 'HEAD' ? '' : html, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-cache' });
  }

  // ----- Uploaded product photos (local fallback storage) -----
  if (pathname.startsWith('/uploads/')) {
    const file = safeJoin(config.uploadDir, pathname.slice('/uploads/'.length));
    if (!file) throw new HttpError(404, 'Not found');
    return sendFile(req, res, file, 'public, max-age=31536000, immutable');
  }

  // ----- Static assets -----
  if (STATIC_PREFIXES.some((p) => pathname.startsWith(p)) || pathname === '/favicon.svg' || pathname === '/robots.txt') {
    const file = safeJoin(config.publicDir, pathname.slice(1));
    if (!file) throw new HttpError(404, 'Not found');
    const cache = pathname.startsWith('/img/') ? 'public, max-age=86400' : 'no-cache';
    return sendFile(req, res, file, cache);
  }
  if (pathname === '/favicon.ico') return redirect(res, '/favicon.svg', 301);

  throw new HttpError(404, 'Not found');
}

async function sendNotFoundPage(res) {
  try {
    const html = await renderPage(path.join(config.pagesDir, '404.html'), path.join(config.pagesDir, 'partials'));
    send(res, 404, html, { 'Content-Type': 'text/html; charset=utf-8' });
  } catch {
    send(res, 404, 'Page not found', { 'Content-Type': 'text/plain; charset=utf-8' });
  }
}

function createRequestHandler() {
  return async function onRequest(req, res) {
    let pathname;
    let url;
    try {
      url = new URL(req.url, 'http://localhost');

const vercelPath = url.searchParams.get('__vercel_path');
pathname = decodeURIComponent(vercelPath || url.pathname);

if (vercelPath) {
  url.searchParams.delete('__vercel_path');
}

console.log('[ROUTE DEBUG]', req.method, req.url, '=>', pathname);
    } catch {
      return json(res, 400, { error: 'Bad request' });
    }
    if (pathname.length > 1 && pathname.endsWith('/')) pathname = pathname.slice(0, -1);
    if (pathname.includes('\0') || pathname.includes('..')) return json(res, 400, { error: 'Bad request' });

    applySecurityHeaders(req, res);
    const ctx = { req, res, url, pathname, query: Object.fromEntries(url.searchParams), ip: clientIp(req), params: {} };

    try {
      if (pathname.startsWith('/api/')) await handleApi(ctx);
      else await handlePage(ctx);
    } catch (err) {
      if (res.headersSent) return res.destroy();
      if (err instanceof HttpError) {
        if (!pathname.startsWith('/api/') && err.status === 404) return sendNotFoundPage(res);
        return json(res, err.status, { error: err.message, details: err.details });
      }
      console.error(`Error on ${req.method} ${pathname}:`, err);
      json(res, 500, { error: 'Something went wrong. Please try again.' });
    }
  };
}

module.exports = { createRequestHandler };
