'use client';
import Link from 'next/link';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Shell } from '@/components/Shell';
import { api, supabase } from '@/lib/client';
import { formatDinnerDate, type TonightResponse } from '@/lib/menu';

export default function CookPage() {
  return <Shell wide>{({ householdId }) => <Cook householdId={householdId} />}</Shell>;
}

function Cook({ householdId }: { householdId: string }) {
  const [data, setData] = useState<TonightResponse | null>(null);
  const [err, setErr] = useState('');
  const [live, setLive] = useState<'connecting' | 'live' | 'offline'>('connecting');
  const latest = useRef(0);

  const refetch = useCallback(async () => {
    const ticket = ++latest.current;
    try {
      const next = await api<TonightResponse>('/api/tonight');
      if (ticket === latest.current) {
        setData(next);
        setErr('');
      }
    } catch (e) {
      setErr((e as Error).message);
    }
  }, []);

  useEffect(() => {
    refetch();
    const channel = supabase
      .channel(`dinner-picks:${householdId}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'dinner_picks', filter: `household_id=eq.${householdId}` },
        () => refetch(),
      )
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
    const onOnline = () => refetch();
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('online', onOnline);
    window.addEventListener('focus', onOnline);
    return () => {
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('online', onOnline);
      window.removeEventListener('focus', onOnline);
      supabase.removeChannel(channel);
    };
  }, [householdId, refetch]);

  if (!data) return err ? <p className="status err" role="alert">{err}</p> : <p className="hint">Checking tonight&apos;s order…</p>;

  const pick = data.pick;
  const recipe = pick?.recipe_id ? data.recipes.find((r) => r.id === pick.recipe_id) : undefined;
  const liveLabel = live === 'live' ? 'Live — updates appear automatically' : live === 'offline' ? 'Reconnecting… showing the last saved dinner' : 'Connecting…';

  return (
    <>
      <p className="eyebrow">Cooking for {formatDinnerDate(data.date)} · <span className="live">{liveLabel}</span></p>
      {!pick && (
        <section>
          <h1 className="cook-title">No dinner picked yet</h1>
          <p className="lede">When someone picks tonight&apos;s dish, it will appear here.</p>
          <Link className="btn" href="/tonight">View tonight&apos;s menu</Link>
        </section>
      )}
      {pick && (
        <article aria-live="polite">
          <h1 className="cook-title">{recipe?.title ?? pick.custom_name}</h1>
          {pick.custom_name && <p className="hint">Custom request — not in the cookbook</p>}
          {pick.note ? <p className="cook-note">“{pick.note}”</p> : <p className="lede">No note this time.</p>}
          {recipe && (
            <div className="cook-grid">
              <section>
                <h2>Ingredients</h2>
                <p className="hint">Serves {recipe.servings}</p>
                <ul className="ing-list">
                  {recipe.ingredients.map((i) => (
                    <li key={i.id} className={i.on_hand ? '' : 'out'}>
                      <span>{i.name}{i.on_hand ? '' : ' — buy first'}</span>
                      <span className="hint">{i.amount}</span>
                    </li>
                  ))}
                </ul>
              </section>
              <section>
                <h2>Steps</h2>
                <ol className="steps" style={{ fontSize: 'var(--text-l)' }}>
                  {recipe.steps.map((s, idx) => <li key={idx}>{s}</li>)}
                </ol>
              </section>
            </div>
          )}
          <p className="hint" style={{ marginTop: 'var(--space-5)' }}>
            Updated {new Date(pick.updated_at).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })} ·{' '}
            <Link href="/tonight">Change dinner</Link>
          </p>
        </article>
      )}
      {err && <p className="status err" role="alert">{err}</p>}
    </>
  );
}
