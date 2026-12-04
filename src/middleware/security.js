'use strict';
const config = require('../config');
const { HttpError } = require('../lib/http');

/** The visitor's IP. Only trust X-Forwarded-For when TRUST_PROXY=true (behind a hosting proxy). */
function clientIp(req) {
  if (config.trustProxy) {
    const forwarded = String(req.headers['x-forwarded-for'] || '').split(',').map((s) => s.trim()).filter(Boolean);
    if (forwarded.length) return forwarded[forwarded.length - 1]; // the one added by our own proxy
  }
  return req.socket.remoteAddress || 'unknown';
}

function isSecureRequest(req) {
  if (req.socket.encrypted) return true;
  return config.trustProxy && String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim() === 'https';
}

function applySecurityHeaders(req, res) {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(self), microphone=(), geolocation=()');
  res.setHeader(
    'Content-Security-Policy',
    [
      "default-src 'self'",
      "script-src 'self'",
      "style-src 'self' 'unsafe-inline'",
      "img-src 'self' data: blob: https://res.cloudinary.com",
      "connect-src 'self'",
      "font-src 'self'",
      "object-src 'none'",
      "base-uri 'self'",
      "form-action 'self'",
      "frame-ancestors 'none'",
    ].join('; ')
  );
  if (isSecureRequest(req)) res.setHeader('Strict-Transport-Security', 'max-age=15552000');
}

/** Blocks cross-site form posts: if a browser sends an Origin, it must match our own host. */
function checkOrigin(ctx) {
  const { req } = ctx;
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return;
  const origin = req.headers.origin;
  if (!origin) return;
  let originHost;
  try {
    originHost = new URL(origin).host;
  } catch {
    throw new HttpError(403, 'Request blocked.');
  }
  const host = String(config.trustProxy && req.headers['x-forwarded-host'] ? req.headers['x-forwarded-host'] : req.headers.host || '').split(',')[0].trim();
  if (originHost !== host) throw new HttpError(403, 'Request blocked (cross-site request).');
}

module.exports = { clientIp, isSecureRequest, applySecurityHeaders, checkOrigin };
