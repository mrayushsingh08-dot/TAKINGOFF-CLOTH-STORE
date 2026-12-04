'use strict';
/**
 * Request handler for Vercel (serverless). Vercel does not run server.listen(); it calls this
 * function for every request. The database/start-up work runs once per cold start, and the
 * result is shared by all following requests handled by the same instance.
 */
const config = require('./config');
const { createRequestHandler } = require('./app');
const { initialize } = require('./startup');
const { json } = require('./lib/http');

const handle = createRequestHandler();
let ready = null;

function start() {
  if (!ready) {
    ready = initialize().catch((err) => {
      ready = null; // try again on the next request instead of failing forever
      throw err;
    });
    if (!config.cloudinary.enabled) {
      console.warn('Cloudinary is NOT configured: adding product photos will fail on Vercel. Set the CLOUDINARY_* environment variables.');
    }
  }
  return ready;
}

module.exports = async function vercelHandler(req, res) {
  try {
    await start();
  } catch (err) {
    console.error('Start-up failed:', err);
    return json(res, 500, { error: 'The server could not start. Check the function logs in Vercel.' });
  }
  return handle(req, res);
};
