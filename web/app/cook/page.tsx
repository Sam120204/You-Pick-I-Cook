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
              <h1>{dishes.length ? dishes.map((d) => d.title).join(' + ') : pick.custom_name}</h1>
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

          {dishes.length ? (
            <div className="cook-grid">
              {dishes.map((recipe) => (
                <div key={recipe.id} className="cook-grid">
                  <section className="card card-pad">
                    <h2 style={{ margin: '0 0 4px', fontSize: 18 }}>{dishes.length > 1 ? recipe.title : 'Ingredients'}</h2>
                    <p className="muted small" style={{ margin: '0 0 8px', display: 'flex', gap: 6, alignItems: 'center' }}>
                      Serves {recipe.servings} · <IconClock /> {dishMeta(recipe.title).minutes} min
                    </p>
                    <ul className="check-list">
                      {recipe.ingredients.map((i) => (
                        <li key={i.id}>
                          <label>
                            <input type="checkbox" className="check" />
                            <span>{i.name}{i.on_hand ? '' : <span className="tag coral" style={{ marginLeft: 6 }}>buy first</span>}</span>
                            <span className="amt">{i.amount}</span>
                          </label>
                        </li>
                      ))}
                    </ul>
                    <h3 style={{ margin: '16px 0 4px', fontSize: 16 }}>Steps</h3>
                    <ol className="step-list">{recipe.steps.map((s, i) => <li key={i}><span>{s}</span></li>)}</ol>
                  </section>
                </div>
              ))}
            </div>
          ) : (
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
