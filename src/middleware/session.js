'use strict';
/**
 * Session-based admin authentication.
 * The cookie holds a random id; the database stores only its SHA-256 hash, so a leaked
 * database file cannot be used to hijack a login.
 */
const crypto = require('crypto');
const config = require('../config');
const { getDb } = require('../database/connection');
const { parseCookies } = require('../lib/http');
const { isSecureRequest } = require('./security');

const hashId = (id) => crypto.createHash('sha256').update(id).digest('hex');

async function createSession(adminId) {
  const id = crypto.randomBytes(32).toString('base64url');
  const csrfToken = crypto.randomBytes(24).toString('base64url');
  const expiresAt = Date.now() + config.session.ttlHours * 3600 * 1000;
  const db = await getDb();
  await db.run('INSERT INTO sessions (id_hash, admin_id, csrf_token, expires_at) VALUES (?, ?, ?, ?)', [hashId(id), adminId, csrfToken, expiresAt]);
  return { id, csrfToken, expiresAt };
}

async function readSession(req) {
  const id = parseCookies(req.headers.cookie)[config.session.cookieName];
  if (!id || id.length > 100) return null;
  const db = await getDb();
  const row = await db.get(
    'SELECT s.id_hash, s.csrf_token, s.expires_at, a.id AS admin_id, a.username FROM sessions s JOIN admin a ON a.id = s.admin_id WHERE s.id_hash = ?',
    [hashId(id)]
  );
  if (!row) return null;
  if (row.expires_at <= Date.now()) {
    await db.run('DELETE FROM sessions WHERE id_hash = ?', [row.id_hash]);
    return null;
  }
  return { idHash: row.id_hash, adminId: row.admin_id, username: row.username, csrfToken: row.csrf_token };
}

async function destroySession(req) {
  const id = parseCookies(req.headers.cookie)[config.session.cookieName];
  if (id) await (await getDb()).run('DELETE FROM sessions WHERE id_hash = ?', [hashId(id)]);
}

async function destroyAllSessionsFor(adminId, exceptIdHash = null) {
  await (await getDb()).run('DELETE FROM sessions WHERE admin_id = ? AND id_hash != ?', [adminId, exceptIdHash || '']);
}

function sessionCookie(req, id) {
  const parts = [`${config.session.cookieName}=${id}`, 'Path=/', 'HttpOnly', 'SameSite=Lax', `Max-Age=${config.session.ttlHours * 3600}`];
  if (isSecureRequest(req)) parts.push('Secure');
  return parts.join('; ');
}

function clearCookie(req) {
  const parts = [`${config.session.cookieName}=`, 'Path=/', 'HttpOnly', 'SameSite=Lax', 'Max-Age=0'];
  if (isSecureRequest(req)) parts.push('Secure');
  return parts.join('; ');
}

async function purgeExpiredSessions() {
  await (await getDb()).run('DELETE FROM sessions WHERE expires_at <= ?', [Date.now()]);
}

module.exports = { createSession, readSession, destroySession, destroyAllSessionsFor, sessionCookie, clearCookie, purgeExpiredSessions };
