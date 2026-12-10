'use client';
import Link from 'next/link';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Shell } from '@/components/Shell';
import { IconClock, IconPot } from '@/components/Icons';
import { api, supabase } from '@/lib/client';
import { dishMeta } from '@/lib/photos';
import { formatDinnerDate, pickedIds, type RankedRecipe, type TonightResponse } from '@/lib/menu';

export default function CookPage() {
  return (
    <Shell icon={<IconPot />} title="Cook" subtitle="Tonight's order, live">
      {({ householdId }) => <Cook householdId={householdId} />}
    </Shell>
  );
}

function Cook({ householdId }: { householdId: string }) {
  const [data, setData] = useState<TonightResponse | null>(null);
  const [err, setErr] = useState('');
  const [live, setLive] = useState<'connecting' | 'live' | 'offline'>('connecting');
  const [flash, setFlash] = useState(false);
  const [active, setActive] = useState(0);
  const latest = useRef(0);
  const lastStamp = useRef<string | null>(null);

  const refetch = useCallback(async () => {
    const ticket = ++latest.current;
    try {
      const next = await api<TonightResponse>('/api/tonight');
      if (ticket !== latest.current) return;
      const stamp = next.pick?.updated_at ?? null;
      if (lastStamp.current !== null && stamp && stamp !== lastStamp.current) {
        setFlash(true);
        setTimeout(() => setFlash(false), 3000);
      }
      lastStamp.current = stamp ?? '';
      setData(next);
      setErr('');
    } catch (e) {
      setErr((e as Error).message);
    }
  }, []);

  useEffect(() => {
    refetch();
    const channel = supabase
      .channel(`dinner-picks:${householdId}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'dinner_picks', filter: `household_id=eq.${householdId}` }, () => refetch())
      .subscribe((status) => {
        if (status === 'SUBSCRIBED') {
          setLive('live');
          refetch(); // catch anything that changed before the subscription was ready
          setTimeout(refetch, 3000); // the server finishes wiring postgres_changes just after SUBSCRIBED
        } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') {
          setLive('offline');
        }
      });
    const onVisible = () => document.visibilityState === 'visible' && refetch();
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('online', refetch);
    window.addEventListener('focus', refetch);
    return () => {
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('online', refetch);
      window.removeEventListener('focus', refetch);
      supabase.removeChannel(channel);
    };
  }, [householdId, refetch]);

  if (!data) return err ? <p className="err" role="alert">{err}</p> : <p className="muted">Checking tonight&apos;s order…</p>;

  const pick = data.pick;
  const dishes = pickedIds(pick).map((id) => data.recipes.find((r) => r.id === id)).filter(Boolean) as RankedRecipe[];
  const recipe = dishes[0];
  const m = dishMeta(recipe?.title ?? '');

  return (
    <>
      <p className="kicker" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <span>Cooking for {formatDinnerDate(data.date)}</span>
        <span className={`live-dot${live === 'live' ? '' : ' off'}`}>{live === 'live' ? 'Live' : live === 'offline' ? 'Reconnecting…' : 'Connecting…'}</span>
      </p>

      {!pick && (
        <div className="card card-pad" style={{ textAlign: 'center', padding: '40px 22px' }}>
          <p className="display" style={{ fontSize: 28, margin: '8px 0' }}>No dinner picked yet</p>
          <p className="muted">This screen updates the moment someone picks tonight&apos;s dish.</p>
          <Link className="btn" href="/tonight">View tonight&apos;s menu</Link>
        </div>
      )}

      {pick && (
        <article aria-live="polite">
          <div className="cook-hero" style={flash ? { outline: '4px solid var(--coral)' } : undefined}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={m.photo} alt="" />
            <div className="shade" />
            <div className="text">
              <span className="tag coral">{flash ? 'Just updated' : pick.custom_name ? 'Custom request' : 'Tonight’s order'}</span>
              <h1 style={dishes.length > 1 ? { fontSize: 28 } : undefined}>{dishes.length > 1 ? `${dishes.length} dishes tonight` : dishes[0]?.title ?? pick.custom_name}</h1>
            </div>
          </div>

          {pick.note ? (
            <div className="cook-note">
              <span className="who">Her note</span>
              <p>“{pick.note}”</p>
            </div>
          ) : (
            <div className="cook-note empty"><p>No special requests tonight.</p></div>
          )}

          {dishes.length ? (() => {
            const cur = dishes[Math.min(active, dishes.length - 1)];
            return (
              <>
                {dishes.length > 1 && (
                  <div className="dish-tabs" role="tablist" aria-label="Dishes">
                    {dishes.map((d, i) => (
                      <button key={d.id} role="tab" aria-selected={cur.id === d.id} onClick={() => setActive(i)}>
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src={dishMeta(d.title).photo} alt="" />
                        <span>{d.title}</span>
                      </button>
                    ))}
                  </div>
                )}
                <section className="card card-pad" key={cur.id}>
                  <h2 style={{ margin: '0 0 4px', fontSize: 20 }}>{cur.title}</h2>
                  <p className="muted small" style={{ margin: '0 0 10px', display: 'flex', gap: 6, alignItems: 'center' }}>
                    Serves {cur.servings} · <IconClock /> {dishMeta(cur.title).minutes} min
                  </p>
                  <h3 style={{ margin: '6px 0 2px', fontSize: 15 }}>Ingredients</h3>
                  <ul className="check-list">
                    {cur.ingredients.map((i) => (
                      <li key={i.id}>
                        <label>
                          <input type="checkbox" className="check" />
                          <span>{i.name}{i.on_hand ? '' : <span className="tag coral" style={{ marginLeft: 6 }}>buy first</span>}</span>
                          <span className="amt">{i.amount}</span>
                        </label>
                      </li>
                    ))}
                  </ul>
                  <h3 style={{ margin: '18px 0 2px', fontSize: 15 }}>Steps</h3>
                  <ol className="step-list">{cur.steps.map((s, i) => <li key={i}><span>{s}</span></li>)}</ol>
                  {dishes.length > 1 && active < dishes.length - 1 && (
                    <button className="btn ghost block" style={{ marginTop: 12 }} onClick={() => { setActive(active + 1); window.scrollTo({ top: 0, behavior: 'smooth' }); }}>
                      Next: {dishes[active + 1].title}
                    </button>
                  )}
                </section>
              </>
            );
          })() : (
            <p className="muted">Special request, not in the cookbook.</p>
          )}
          <p className="muted small" style={{ marginTop: 16 }}>
            Updated {new Date(pick.updated_at).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })} · <Link href="/tonight">Change dinner</Link>
          </p>
        </article>
      )}
      {err && <p className="err" role="alert">{err}</p>}
    </>
  );
}
