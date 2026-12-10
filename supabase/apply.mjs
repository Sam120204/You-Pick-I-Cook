// Applies supabase/migrations/*.sql then supabase/seed.sql to SUPABASE_DB_URL.
// Usage (from web/): npm run db:apply            -> migrations + seed
//                    npm run db:apply -- --seed  -> seed only (resets demo pantry)
import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const here = dirname(fileURLToPath(import.meta.url));
const require = createRequire(join(here, '../web/package.json'));
require('dotenv').config({ path: join(here, '../web/.env.local'), quiet: true });
const { Client } = require('pg');

const url = process.env.SUPABASE_DB_URL;
if (!url) {
  console.error('Set SUPABASE_DB_URL in web/.env.local');
  process.exit(1);
}

const seedOnly = process.argv.includes('--seed');
const files = [
  ...(seedOnly ? [] : readdirSync(join(here, 'migrations')).filter((f) => f.endsWith('.sql')).sort().map((f) => join('migrations', f))),
  'seed.sql',
];

// Supabase signs its Postgres certs with its own CA (Dashboard > Database > SSL > download).
// Set SUPABASE_DB_CA to that file to verify the server. Without it the connection is still
// encrypted but unverified, which is acceptable only for this one-off developer migration script.
const caPath = process.env.SUPABASE_DB_CA;
const isLocal = /@(localhost|127\.0\.0\.1)[:/]/.test(url);
const ssl = isLocal
  ? false
  : caPath
    ? { ca: readFileSync(caPath, 'utf8'), rejectUnauthorized: true }
    : (console.warn('warning: SUPABASE_DB_CA not set; server certificate is not verified'), { rejectUnauthorized: false });
const client = new Client({ connectionString: url, ssl });
await client.connect();
try {
  for (const f of files) {
    process.stdout.write(`applying ${f} ... `);
    await client.query(readFileSync(join(here, f), 'utf8'));
    console.log('ok');
  }
} finally {
  await client.end();
}
