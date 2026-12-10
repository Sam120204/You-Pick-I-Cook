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

const client = new Client({ connectionString: url, ssl: { rejectUnauthorized: false } });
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
