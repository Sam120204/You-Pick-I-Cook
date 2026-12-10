import Link from 'next/link';
import { publicClient } from '@/lib/server';
import { inventoryLine, rankMenu, type Recipe } from '@/lib/menu';
import { dishMeta, HERO_PHOTO, PHOTO_CREDITS } from '@/lib/photos';
import { IconClock } from '@/components/Icons';

export const dynamic = 'force-dynamic';

export default async function Home() {
  let recipes: ReturnType<typeof rankMenu> = [];
  try {
    const { data } = await publicClient().rpc('sample_menu');
    recipes = rankMenu((data ?? []) as Recipe[]);
  } catch {
    recipes = [];
  }

  return (
    <div className="app">
      <section className="landing-hero">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={HERO_PHOTO} alt="A dinner table set for a family meal" />
        <div className="shade" />
        <div className="landing-top">
          <span className="brand" style={{ color: '#fff' }}>You Pick, <em>I Cook</em></span>
          <Link href="/signin" className="pill" style={{ textDecoration: 'none', color: 'var(--ink)' }}>Sign in</Link>
        </div>
        <div className="text">
          <h1>Pick dinner on your <em>lunch break.</em></h1>
          <p>I&apos;ll have it ready when you get home.</p>
        </div>
      </section>

      <div style={{ display: 'flex', gap: 10, margin: '18px 0 4px' }}>
        <Link className="btn block lg" href="/tonight">Open my kitchen</Link>
      </div>

      <div className="section-title">
        <h2>🍽️ Tonight&apos;s menu</h2>
        <span className="tag sun">Sample kitchen · read-only</span>
      </div>
      <div className="dish-grid">
        {recipes.map((r) => {
          const m = dishMeta(r.title);
          const ready = r.missing.length === 0;
          return (
            <div key={r.id} className={`dish${ready ? '' : ' dim'}`} style={{ cursor: 'default' }}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={m.photo} alt="" />
              <span className="body">
                <b>{r.title}</b>
                <span className="meta" style={{ display: 'flex', gap: 6, alignItems: 'center' }}><IconClock /> {m.minutes} min</span>
                <span className={`tag ${ready ? 'mint' : 'coral'}`} style={{ alignSelf: 'flex-start' }}>{inventoryLine(r.missing)}</span>
              </span>
            </div>
          );
        })}
        {recipes.length === 0 && <p className="muted small">The sample kitchen is being set up.</p>}
      </div>

      <div className="section-title"><h2>✨ How it works</h2></div>
      <div className="steps-3">
        {[
          ['🧾', 'Scan the receipt', 'Groceries land in a shared pantry. "GRN ONION" becomes Scallions.', 'var(--sun-soft)'],
          ['🥢', 'Pick tonight’s dish', 'See what’s ready to cook, tap once, leave a note.', 'var(--coral-soft)'],
          ['🍳', 'The cook sees it live', 'Your pick and note pop up on the cook’s screen instantly.', 'var(--mint-soft)'],
        ].map(([e, t, d, bg]) => (
          <div key={t} className="row-card">
            <span className="num" style={{ background: bg, fontSize: 20 }}>{e}</span>
            <span className="grow"><b style={{ display: 'block' }}>{t}</b><span className="muted small">{d}</span></span>
          </div>
        ))}
      </div>

      <p className="credits">Built with Supabase Postgres, Auth, RLS and Realtime · Photos on Unsplash by {PHOTO_CREDITS.join(', ')}</p>
    </div>
  );
}
