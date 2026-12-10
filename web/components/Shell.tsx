'use client';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import type { Session } from '@supabase/supabase-js';
import { supabase } from '@/lib/client';

type State =
  | { kind: 'loading' }
  | { kind: 'signed-out' }
  | { kind: 'no-household'; session: Session }
  | { kind: 'ready'; session: Session; householdId: string };

export function TopBar({ signedIn }: { signedIn: boolean }) {
  const path = usePathname();
  const router = useRouter();
  const links = [
    { href: '/tonight', label: 'Tonight' },
    { href: '/pantry', label: 'Pantry' },
    { href: '/cook', label: 'Cook' },
  ];
  return (
    <header className="topbar">
      <Link href="/" className="brand">You Pick, I Cook</Link>
      <nav className="nav" aria-label="Main">
        {links.map((l) => (
          <Link key={l.href} href={l.href} aria-current={path === l.href ? 'page' : undefined}>{l.label}</Link>
        ))}
        {signedIn ? (
          <button
            className="linkbtn"
            onClick={async () => {
              await supabase.auth.signOut();
              router.push('/');
            }}
          >
            Sign out
          </button>
        ) : (
          <Link href="/signin">Sign in</Link>
        )}
      </nav>
    </header>
  );
}

/** Renders children only for a signed-in member of a household. */
export function Shell({
  children,
  wide,
}: {
  children: (ctx: { householdId: string; session: Session }) => React.ReactNode;
  wide?: boolean;
}) {
  const [state, setState] = useState<State>({ kind: 'loading' });
  const [joining, setJoining] = useState(false);
  const [error, setError] = useState('');

  async function load(session: Session | null) {
    if (!session) return setState({ kind: 'signed-out' });
    const { data, error } = await supabase
      .from('household_members')
      .select('household_id')
      .eq('user_id', session.user.id)
      .order('joined_at')
      .limit(1)
      .maybeSingle();
    if (error) {
      setError(error.message);
      return;
    }
    if (!data) return setState({ kind: 'no-household', session });
    setState({ kind: 'ready', session, householdId: data.household_id });
  }

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => load(data.session));
    const { data: sub } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === 'SIGNED_IN' || event === 'SIGNED_OUT') load(session);
    });
    return () => sub.subscription.unsubscribe();
  }, []);

  async function join() {
    setJoining(true);
    setError('');
    const { error } = await supabase.rpc('join_demo_household');
    setJoining(false);
    if (error) return setError(error.message);
    const { data } = await supabase.auth.getSession();
    load(data.session);
  }

  const signedIn = state.kind === 'ready' || state.kind === 'no-household';

  return (
    <>
      <TopBar signedIn={signedIn} />
      <main className={`page${wide ? ' wide' : ''}`}>
        {state.kind === 'loading' && <p className="hint">Opening the kitchen…</p>}
        {state.kind === 'signed-out' && (
          <section>
            <h1>Sign in to your kitchen</h1>
            <p className="lede">Your household&apos;s menu, pantry and tonight&apos;s pick are private.</p>
            <Link className="btn" href="/signin">Sign in</Link>
          </section>
        )}
        {state.kind === 'no-household' && (
          <section>
            <h1>Join a kitchen</h1>
            <p className="lede">You&apos;re signed in as {state.session.user.email}. Join the demo household to share a pantry and menu.</p>
            <button className="btn" onClick={join} disabled={joining}>
              {joining ? 'Joining…' : 'Join the demo kitchen'}
            </button>
          </section>
        )}
        {error && <p className="status err" role="alert">{error}</p>}
        {state.kind === 'ready' && children({ householdId: state.householdId, session: state.session })}
      </main>
    </>
  );
}
