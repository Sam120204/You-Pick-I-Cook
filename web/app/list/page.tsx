'use client';
import { useCallback, useEffect, useState } from 'react';
import { Shell } from '@/components/Shell';
import { IconList } from '@/components/Icons';
import { api } from '@/lib/client';
import { listJoin, type TonightResponse } from '@/lib/menu';

type PantryEntry = { id: string; name: string; on_hand: boolean };
type ConfirmResult = { items: PantryEntry[]; newly_ready: string[] };

export default function ListPage() {
  return (
    <Shell icon={<IconList />} title="This week's list" subtitle="For the weekly grocery run">
      {() => <GroceryList />}
    </Shell>
  );
}

/** The weekly list is every pantry item marked out. Adding an item marks it out; ticking it off marks it in stock. */
function GroceryList() {
  const [items, setItems] = useState<PantryEntry[] | null>(null);
  const [usedBy, setUsedBy] = useState<Record<string, string[]>>({});
  const [name, setName] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');

  const load = useCallback(async () => {
    try {
      const [p, t] = await Promise.all([api<{ items: PantryEntry[] }>('/api/pantry'), api<TonightResponse>('/api/tonight')]);
      setItems(p.items);
      const map: Record<string, string[]> = {};
      for (const r of t.recipes) for (const i of r.ingredients) (map[i.id] ??= []).push(r.title);
      setUsedBy(map);
    } catch (e) {
      setErr((e as Error).message);
    }
  }, []);
  useEffect(() => {
    load();
  }, [load]);

  async function save(body: object, key: string) {
    setBusy(key);
    setErr('');
    try {
      const res = await api<ConfirmResult>('/api/pantry', { method: 'PUT', body: JSON.stringify(body) });
      await load();
      return res;
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(null);
    }
  }

  async function add(e: React.FormEvent) {
    e.preventDefault();
    const n = name.trim();
    if (!n) return;
    const res = await save({ items: [{ name: n, onHand: false }] }, 'add');
    if (res) {
      setName('');
      setMsg(`${res.items[0]?.name ?? n} added to the list.`);
    }
  }

  async function gotIt(i: PantryEntry) {
    const res = await save({ items: [{ ingredientId: i.id, onHand: true }] }, i.id);
    if (res) setMsg(res.newly_ready.length ? `Got ${i.name}. You can now make ${listJoin(res.newly_ready)}.` : `Got ${i.name}.`);
  }

  const toBuy = (items ?? []).filter((i) => !i.on_hand);

  return (
    <>
      <form onSubmit={add} className="add-row" style={{ marginTop: 6 }}>
        <label htmlFor="item" className="visually-hidden">Add to the list</label>
        <input id="item" className="input" placeholder="Add an item, e.g. Pork, Chives" maxLength={60} value={name} onChange={(e) => setName(e.target.value)} />
        <button className="btn" type="submit" disabled={!name.trim() || busy === 'add'}>Add</button>
      </form>
      {msg && <p className="small ok" role="status" style={{ fontWeight: 600 }}>{msg}</p>}
      {err && <p className="err" role="alert">{err}</p>}

      <div className="section-title">
        <h2>To buy</h2>
        <span className="count">{toBuy.length} item{toBuy.length === 1 ? '' : 's'}</span>
      </div>
      {!items && !err && <p className="muted">Loading the list…</p>}
      {items && (
        <div className="card" style={{ padding: '4px 14px' }}>
          {toBuy.map((i) => (
            <div key={i.id} className="list-row">
              <input
                type="checkbox"
                className="check"
                aria-label={`Bought ${i.name}`}
                disabled={busy === i.id}
                onChange={() => gotIt(i)}
              />
              <span className="grow">
                <b style={{ display: 'block' }}>{i.name}</b>
                {usedBy[i.id] && <span className="small muted">For {listJoin(usedBy[i.id])}</span>}
              </span>
            </div>
          ))}
          {toBuy.length === 0 && <p className="muted small" style={{ padding: '12px 0' }}>Nothing to buy. Add what you need for this week.</p>}
        </div>
      )}
      <p className="muted small" style={{ marginTop: 12 }}>Tick an item once it&apos;s in the bag. It moves to the pantry, and the menu updates.</p>
    </>
  );
}
