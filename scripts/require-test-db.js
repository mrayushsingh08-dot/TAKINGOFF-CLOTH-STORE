'use strict';
// Used by "npm run test:pg": stops with a clear hint when no test database was given.
if (!process.env.TEST_DATABASE_URL) {
  console.error('Set TEST_DATABASE_URL to a PostgreSQL connection string first (use a Neon *branch* or a local database).');
  console.error('  PowerShell:  $env:TEST_DATABASE_URL="postgresql://..."; npm run test:pg');
  console.error('  Mac/Linux :  TEST_DATABASE_URL="postgresql://..." npm run test:pg');
  process.exit(1);
}
