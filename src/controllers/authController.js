'use strict';
/** Admin login / logout. */
const config = require('../config');
const { getDb } = require('../database/connection');
const { json, HttpError, readJson } = require('../lib/http');
const { verifyPassword, hashPassword, fakeVerify, passwordProblem } = require('../services/password');
const { createSession, destroySession, destroyAllSessionsFor, sessionCookie, clearCookie } = require('../middleware/session');
const { clientIp } = require('../middleware/security');
const RateLimiter = require('../lib/rateLimiter');

const loginLimiter = new RateLimiter({
  windowMs: config.login.windowMinutes * 60 * 1000,
  max: config.login.maxAttempts,
});

exports.login = async (ctx) => {
  const ip = clientIp(ctx.req);
  const state = loginLimiter.isBlocked(ip);
  if (state.blocked) {
    ctx.res.setHeader('Retry-After', String(state.retryAfter));
    throw new HttpError(429, `Too many failed attempts. Try again in ${Math.ceil(state.retryAfter / 60)} minute(s).`);
  }

  const body = await readJson(ctx.req);
  const username = typeof body.username === 'string' ? body.username.trim().slice(0, 60) : '';
  const password = typeof body.password === 'string' ? body.password.slice(0, 200) : '';

  const db = await getDb();
  const admin = username ? await db.get('SELECT id, username, password_hash FROM admin WHERE lower(username) = lower(?)', [username]) : null;
  let ok = false;
  if (admin) ok = await verifyPassword(password, admin.password_hash);
  else await fakeVerify(password);

  if (!ok) {
    loginLimiter.hit(ip);
    throw new HttpError(401, 'Incorrect username or password.');
  }

  loginLimiter.reset(ip);
  await destroySession(ctx.req); // drop any old session cookie that came with this request
  const session = await createSession(admin.id); // always a brand-new session id after login
  json(ctx.res, 200, { ok: true, username: admin.username, csrfToken: session.csrfToken }, { 'Set-Cookie': sessionCookie(ctx.req, session.id) });
};

exports.logout = async (ctx) => {
  await destroySession(ctx.req);
  json(ctx.res, 200, { ok: true }, { 'Set-Cookie': clearCookie(ctx.req) });
};

exports.me = (ctx) => {
  json(ctx.res, 200, { username: ctx.session.username, csrfToken: ctx.session.csrfToken });
};

exports.changePassword = async (ctx) => {
  const body = await readJson(ctx.req);
  const db = await getDb();
  const admin = await db.get('SELECT id, password_hash FROM admin WHERE id = ?', [ctx.session.adminId]);
  if (!(await verifyPassword(String(body.currentPassword || ''), admin.password_hash))) {
    throw new HttpError(400, 'Your current password is not correct.');
  }
  const problem = passwordProblem(body.newPassword);
  if (problem) throw new HttpError(400, problem);
  await db.run('UPDATE admin SET password_hash = ? WHERE id = ?', [await hashPassword(body.newPassword), admin.id]);
  await destroyAllSessionsFor(admin.id, ctx.session.idHash); // sign out other devices
  json(ctx.res, 200, { ok: true });
};
