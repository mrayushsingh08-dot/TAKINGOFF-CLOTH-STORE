'use strict';

/** Simple in-memory rate limiter (fine for a single small shop server). */
class RateLimiter {
  constructor({ windowMs, max }) {
    this.windowMs = windowMs;
    this.max = max;
    this.entries = new Map();
    const timer = setInterval(() => this.sweep(), 60 * 1000);
    timer.unref();
  }

  _entry(key) {
    const now = Date.now();
    let entry = this.entries.get(key);
    if (!entry || entry.resetAt <= now) {
      entry = { count: 0, resetAt: now + this.windowMs };
      this.entries.set(key, entry);
    }
    return entry;
  }

  /** Count one request. Returns { allowed, retryAfter } (seconds). */
  consume(key) {
    const entry = this._entry(key);
    entry.count += 1;
    return { allowed: entry.count <= this.max, retryAfter: Math.ceil((entry.resetAt - Date.now()) / 1000) };
  }

  /** Is the key blocked already? (used for login failures) */
  isBlocked(key) {
    const entry = this._entry(key);
    return { blocked: entry.count >= this.max, retryAfter: Math.ceil((entry.resetAt - Date.now()) / 1000) };
  }

  hit(key) {
    this._entry(key).count += 1;
  }

  reset(key) {
    this.entries.delete(key);
  }

  sweep() {
    const now = Date.now();
    for (const [key, entry] of this.entries) if (entry.resetAt <= now) this.entries.delete(key);
  }
}

module.exports = RateLimiter;
