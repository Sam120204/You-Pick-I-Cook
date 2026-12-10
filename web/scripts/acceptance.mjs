// End-to-end acceptance checks against a running app and the real Supabase project.
// Usage: BASE=http://localhost:3000 node scripts/acceptance.mjs
// Creates three throwaway accounts: diner and cook (demo household) and a stranger (no household).
import { createClient } from '@supabase/supabase-js';
import dotenv from 'dotenv';
import { randomBytes } from 'node:crypto';
import ws from 'ws';
const opts = (o = {}) => ({ ...o, realtime: { transport: ws } });

dotenv.config({ path: new URL('../.env.local', import.meta.url).pathname, quiet: true });
const URL_ = process.env.NEXT_PUBLIC_SUPABASE_URL;
const KEY = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const BASE = process.env.BASE ?? 'http://localhost:3000';

let failures = 0;
const check = (ok, label, extra = '') => {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}${extra ? `  — ${extra}` : ''}`);
  if (!ok) failures++;
};

const admin = createClient(URL_, process.env.SUPABASE_SECRET_KEY, opts({ auth: { persistSession: false } }));

async function account(role) {
  const email = `${role}-${Date.now()}-${randomBytes(3).toString('hex')}@example.com`;
  const password = randomBytes(12).toString('base64url');
  const created = await admin.auth.admin.createUser({ email, password, email_confirm: true });
  if (created.error) throw created.error;
  const sb = createClient(URL_, KEY, opts({ auth: { persistSession: false } }));
  const { data, error } = await sb.auth.signInWithPassword({ email, password });
  if (error) throw error;
  return { sb, token: data.session.access_token, email, id: created.data.user.id };
}

async function call(who, method, path, body) {
  const res = await fetch(BASE + path, {
    method,
    headers: { authorization: `Bearer ${who.token}`, ...(body ? { 'content-type': 'application/json' } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  return { status: res.status, body: await res.json().catch(() => ({})) };
}

const diner = await account('diner');
const cook = await account('cook');
const stranger = await account('stranger');
for (const p of [diner, cook]) {
  const { error } = await p.sb.rpc('join_demo_household');
  if (error) throw error;
}
console.log('accounts ready');

// Start from scallions out of stock.
await call(diner, 'PUT', '/api/pantry', { items: [{ name: 'Scallions', onHand: false }] });

// Tonight ranking
let t = await call(diner, 'GET', '/api/tonight');
check(t.status === 200, 'GET /api/tonight as member', `status ${t.status}`);
const order = t.body.recipes?.map((r) => r.title);
check(
  JSON.stringify(order) === JSON.stringify(['Garlic Tofu and Broccoli', 'Tomato and Egg Stir-Fry', 'Scallion Fried Rice']),
  'ranked by missing count then title', JSON.stringify(order),
);
const fried = t.body.recipes.find((r) => r.title === 'Scallion Fried Rice');
const tomato = t.body.recipes.find((r) => r.title === 'Tomato and Egg Stir-Fry');
check(JSON.stringify(fried.missing) === '["Scallions"]', 'fried rice lists missing scallions');

// Receipt alias twice -> one pantry row, newly ready only the first time
let p1 = await call(diner, 'PUT', '/api/pantry', { items: [{ name: 'GRN ONION', onHand: true }, { name: 'grn onion', onHand: true }] });
check(p1.status === 200 && p1.body.newly_ready?.includes('Scallion Fried Rice'), 'GRN ONION makes Scallion Fried Rice ready', JSON.stringify(p1.body));
let p2 = await call(diner, 'PUT', '/api/pantry', { items: [{ name: 'GRN ONION', onHand: true }] });
check(p2.status === 200 && p2.body.newly_ready?.length === 0, 'second confirmation reports nothing new');
let pantry = await call(cook, 'GET', '/api/pantry');
check(pantry.body.items.filter((i) => i.name === 'Scallions').length === 1, 'scallions appear once in pantry');

// Mark out brings back "missing"
const scallionId = pantry.body.items.find((i) => i.name === 'Scallions').id;
await call(cook, 'PUT', '/api/pantry', { items: [{ ingredientId: scallionId, onHand: false }] });
t = await call(diner, 'GET', '/api/tonight');
check(t.body.recipes.find((r) => r.title === 'Scallion Fried Rice').missing[0] === 'Scallions', 'mark out makes scallions missing again');

// Realtime: the cook hears the diner's pick
const events = [];
const ready = new Promise((resolve) => {
  cook.sb.realtime.setAuth(cook.token);
  cook.sb
    .channel('acc')
    .on('postgres_changes', { event: '*', schema: 'public', table: 'dinner_picks', filter: `household_id=eq.${t.body.householdId}` }, (e) => events.push(e))
    .subscribe((s) => s === 'SUBSCRIBED' && resolve());
});
await ready;
// SUBSCRIBED arrives slightly before the server finishes wiring postgres_changes.
await new Promise((r) => setTimeout(r, 3000));
const waitFor = async (n) => {
  for (let i = 0; i < 50 && events.length < n; i++) await new Promise((r) => setTimeout(r, 200));
  return events.length >= n;
};

let pick = await call(diner, 'PUT', '/api/tonight/pick', { recipeId: tomato.id, note: 'Extra tomato, a little less oil.' });
check(pick.status === 200 && pick.body.pick.note === 'Extra tomato, a little less oil.', 'diner saves pick with note');
check(await waitFor(1), 'cook receives realtime event for the pick');
pick = await call(diner, 'PUT', '/api/tonight/pick', { recipeId: tomato.id, note: 'Actually, extra egg too.' });
check(await waitFor(2), 'cook receives realtime event for the changed note');
const cookView = await call(cook, 'GET', '/api/tonight');
check(cookView.body.pick?.note === 'Actually, extra egg too.', 'cook sees the latest note');

// Validation
let bad = await call(diner, 'PUT', '/api/tonight/pick', { recipeId: tomato.id, customName: 'Dumplings' });
check(bad.status === 400, 'reject recipe + custom name together', `status ${bad.status}`);
const sample = await createClient(URL_, KEY, opts()).rpc('sample_menu');
bad = await call(diner, 'PUT', '/api/tonight/pick', { recipeId: sample.data[0].id, note: '' });
check(bad.status === 400, "reject a recipe from another household's cookbook", `status ${bad.status} ${JSON.stringify(bad.body)}`);
const custom = await call(diner, 'PUT', '/api/tonight/pick', { customName: 'Pork and chive dumplings', note: 'If you have time!' });
check(custom.status === 200 && custom.body.pick.custom_name === 'Pork and chive dumplings' && custom.body.pick.recipe_id === null, 'custom request replaces the pick');

// Cross-household denial
const s1 = await call(stranger, 'GET', '/api/tonight');
check(s1.status === 409, 'stranger without a household is refused by the API', `status ${s1.status}`);
const s2 = await stranger.sb.from('dinner_picks').select('*');
check(!s2.error && s2.data.length === 0, 'stranger reads no dinner picks directly');
const s3 = await stranger.sb.from('pantry_items').select('*');
check(!s3.error && s3.data.length === 0, 'stranger reads no pantry rows directly');
const s4 = await stranger.sb.from('dinner_picks').insert({ household_id: t.body.householdId, dinner_date: t.body.date, custom_name: 'hacked' });
check(!!s4.error, 'stranger cannot insert a pick into the demo household', s4.error?.message);
const s5 = await stranger.sb.rpc('set_dinner_pick', { p_household: t.body.householdId, p_recipe: null, p_custom: 'hacked', p_note: '' });
check(!!s5.error, 'stranger cannot call set_dinner_pick for the demo household', s5.error?.message);
const s6 = await stranger.sb.from('pantry_items').update({ on_hand: false }).eq('household_id', t.body.householdId).select();
check(!s6.error && s6.data.length === 0, 'stranger cannot update demo pantry');
const s7 = await stranger.sb.rpc('confirm_groceries', { p_household: t.body.householdId, p_items: [{ name: 'Eggs', on_hand: false }] });
check(!!s7.error, 'stranger cannot confirm groceries into demo household', s7.error?.message);
const anonPicks = await createClient(URL_, KEY, opts()).from('dinner_picks').select('*');
check(!anonPicks.error && anonPicks.data.length === 0, 'anonymous visitor reads no picks');

// Put the demo back: Tomato and Egg pick with the original note.
await call(diner, 'PUT', '/api/tonight/pick', { recipeId: tomato.id, note: 'Extra tomato, a little less oil.' });

for (const p of [diner, cook, stranger]) await admin.auth.admin.deleteUser(p.id);
console.log(failures ? `\n${failures} check(s) failed` : '\nAll checks passed');
process.exit(failures ? 1 : 0);
