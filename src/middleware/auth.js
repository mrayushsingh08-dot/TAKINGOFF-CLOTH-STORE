'use strict';
const crypto = require('crypto');
const { HttpError } = require('../lib/http');
const { readSession } = require('./session');

/** Admin API routes: must be logged in. */
async function requireAdmin(ctx) {
  const session = await readSession(ctx.req);
  if (!session) throw new HttpError(401, 'Please log in to continue.');
  ctx.session = session;
}

/** State-changing admin requests must carry the CSRF token (sent by the admin pages). */
function requireCsrf(ctx) {
  const sent = String(ctx.req.headers['x-csrf-token'] || '');
  const expected = ctx.session.csrfToken;
  const a = Buffer.from(sent);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    throw new HttpError(403, 'Your session expired. Please refresh the page and try again.');
  }
}

module.exports = { requireAdmin, requireCsrf };
