import Link from 'next/link';
import { TopBar } from '@/components/Shell';
import { Plate } from '@/components/Plate';
import { publicClient } from '@/lib/server';
import { inventoryLine, rankMenu, type Recipe } from '@/lib/menu';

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
    <>
      <TopBar signedIn={false} />
      <main className="page">
        <p className="eyebrow">You Pick, I Cook</p>
        <h1>Pick dinner on your lunch break.</h1>
        <p className="lede">I&apos;ll have it ready when you get home.</p>

        <Plate />

        <span className="sample-label">Sample kitchen · read-only</span>
        <h2 style={{ marginBottom: 'var(--space-3)' }}>Tonight&apos;s menu</h2>
        <ul className="menu">
          {recipes.map((r) => (
            <li key={r.id} className="menu-row" style={{ cursor: 'default' }}>
              <span className="menu-title">{r.title}</span>
              <span className={`inv ${r.missing.length ? 'missing' : 'ready'}`}>{inventoryLine(r.missing)}</span>
            </li>
          ))}
          {recipes.length === 0 && <li className="menu-row hint">The sample kitchen is being set up.</li>}
        </ul>

        <p style={{ marginTop: 'var(--space-5)' }}>
          <Link className="btn" href="/tonight">Open Tonight</Link>
        </p>
        <p className="hint">
          Scan a grocery receipt into a shared pantry. See which family recipes are ready to cook. Pick tonight&apos;s dish
          with a note, and the cook sees it live.
        </p>
      </main>
    </>
  );
}
