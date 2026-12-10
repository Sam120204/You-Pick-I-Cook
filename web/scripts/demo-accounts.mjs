// Creates (or resets) the two demo accounts, diner and cook, in the demo household.
// Writes their sign-in details to web/.env.local (git-ignored). Usage: node scripts/demo-accounts.mjs
import { createClient } from '@supabase/supabase-js';
import dotenv from 'dotenv';
import ws from 'ws';
import { randomBytes } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';

const envPath = new URL('../.env.local', import.meta.url).pathname;
dotenv.config({ path: envPath, quiet: true });
const admin = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SECRET_KEY, {
  auth: { persistSession: false },
  realtime: { transport: ws },
});
const DEMO = '00000000-0000-0000-0000-000000000002';

let env = readFileSync(envPath, 'utf8').replace(/\n# Demo accounts[\s\S]*$/, '\n');
const lines = ['# Demo accounts (created by scripts/demo-accounts.mjs)'];
const { data: list } = await admin.auth.admin.listUsers({ perPage: 1000 });
for (const role of ['diner', 'cook']) {
  const email = `${role}@youpickicook.demo`;
  const password = randomBytes(9).toString('base64url');
  const existing = list.users.find((u) => u.email === email);
  const res = existing
    ? await admin.auth.admin.updateUserById(existing.id, { password, email_confirm: true })
    : await admin.auth.admin.createUser({ email, password, email_confirm: true });
  if (res.error) throw res.error;
  const m = await admin.from('household_members').upsert({ household_id: DEMO, user_id: res.data.user.id });
  if (m.error) throw m.error;
  lines.push(`DEMO_${role.toUpperCase()}_EMAIL=${email}`, `DEMO_${role.toUpperCase()}_PASSWORD=${password}`);
  console.log(`${role}: ${email} ready (password saved in web/.env.local)`);
}
writeFileSync(envPath, env.trimEnd() + '\n\n' + lines.join('\n') + '\n');
