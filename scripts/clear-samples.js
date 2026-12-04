'use strict';
/** Removes the demo products created by `npm run seed`. Real products are not touched. */
const { closeDb } = require('../src/database/connection');
const { clearSamples } = require('../src/database/seed');

clearSamples()
  .then((n) => console.log(`Removed ${n} demo product(s).`))
  .catch((err) => {
    console.error(`Error: ${err.message}`);
    process.exitCode = 1;
  })
  .finally(() => closeDb());
