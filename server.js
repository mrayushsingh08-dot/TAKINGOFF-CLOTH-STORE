'use strict';
const http = require('http');
const config = require('./src/config');
const { closeDb } = require('./src/database/connection');
const { createRequestHandler } = require('./src/app');
const { purgeExpiredSessions } = require('./src/middleware/session');
const { initialize } = require('./src/startup');

async function main() {
  await initialize(); // opens the database, creates tables if needed, creates the first admin
  setInterval(() => purgeExpiredSessions().catch(() => {}), 60 * 60 * 1000).unref();

  if (!config.cloudinary.enabled) {
    console.warn('  Cloudinary is NOT configured: product photos are saved on this computer/server disk.');
    if (config.isProd) console.warn('  On most hosting platforms that disk is erased on every deploy. Set the CLOUDINARY_* variables!');
  }

  const server = http.createServer(createRequestHandler());
  server.requestTimeout = 120000;
  server.headersTimeout = 20000;
  server.listen(config.port, config.host, () => {
    console.log(`\n  ${config.shop.name} is running`);
    console.log(`  Store : http://localhost:${config.port}`);
    console.log(`  Admin : http://localhost:${config.port}/admin\n`);
  });

  const shutdown = () => {
    server.close(async () => {
      await closeDb().catch(() => {});
      process.exit(0);
    });
    setTimeout(() => process.exit(0), 5000).unref();
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

if (config.isServerless) {
  // On Vercel: do NOT start a server; hand Vercel the request handler instead.
  module.exports = require('./src/serverless');
} else {
  main().catch((err) => {
    console.error('Failed to start:', err);
    process.exit(1);
  });
}
