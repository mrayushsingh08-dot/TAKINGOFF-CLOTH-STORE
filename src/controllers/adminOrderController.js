'use strict';
/** Admin: orders, dashboard and database backup. */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const config = require('../config');
const orders = require('../services/orderService');
const { getDb } = require('../database/connection');
const { json, HttpError, readJson } = require('../lib/http');
const { wholeNumber, cleanLine, validateOrderStatus } = require('../services/validators');

exports.dashboard = async (ctx) => json(ctx.res, 200, await orders.dashboard());

exports.list = async (ctx) => {
  const q = ctx.query;
  const limit = Math.min(Math.max(wholeNumber(q.limit) || 100, 1), 200);
  const offset = Math.max(wholeNumber(q.offset) || 0, 0);
  json(ctx.res, 200, await orders.listForAdmin({ status: cleanLine(q.status || '', 20), search: cleanLine(q.q || '', 60), limit, offset }));
};

exports.updateStatus = async (ctx) => {
  const id = wholeNumber(ctx.params.id);
  const body = await readJson(ctx.req);
  const status = validateOrderStatus(body.status);
  if (!(id >= 1)) throw new HttpError(404, 'Order not found.');
  if (!status) throw new HttpError(400, 'Invalid order status.');
  await orders.updateStatus(id, status);
  json(ctx.res, 200, { order: await orders.getById(id) });
};

/** Downloads a consistent copy of the SQLite database (orders, products, everything). */
exports.backup = async (ctx) => {
  const db = await getDb();
  if (db.dialect !== 'sqlite') {
    // The online (Neon) database is backed up by Neon itself, not by downloading a file.
    throw new HttpError(501, 'Backups of the online database are done in the Neon dashboard (Backup & Restore). The download button only works on the local SQLite database.');
  }
  fs.mkdirSync(config.dataDir, { recursive: true });
  const tmp = path.join(config.dataDir, `backup-${crypto.randomBytes(6).toString('hex')}.db`);
  await db.exec(`VACUUM INTO '${tmp.replace(/'/g, "''")}'`);
  const stat = fs.statSync(tmp);
  const stamp = new Date().toISOString().slice(0, 10);
  ctx.res.writeHead(200, {
    'Content-Type': 'application/octet-stream',
    'Content-Length': stat.size,
    'Content-Disposition': `attachment; filename="store-backup-${stamp}.db"`,
    'Cache-Control': 'no-store',
  });
  const stream = fs.createReadStream(tmp);
  const cleanup = () => fs.unlink(tmp, () => {});
  stream.on('close', cleanup);
  stream.on('error', () => {
    cleanup();
    ctx.res.destroy();
  });
  stream.pipe(ctx.res);
};
