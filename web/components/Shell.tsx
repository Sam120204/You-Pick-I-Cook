'use client';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import type { Session } from '@supabase/supabase-js';
import { supabase } from '@/lib/client';
import { IconBasket, IconList, IconLogout, IconMenu, IconPot } from './Icons';

type State =
  | { kind: 'loading' }
  | { kind: 'signed-out' }
  | { kind: 'no-household'; session: Session }
  | { kind: 'ready'; session: Session; householdId: string };

const TABS = [
  { href: '/tonight', label: 'Menu', Icon: IconMenu },
  { href: '/list', label: 'List', Icon: IconList },
  { href: '/pantry', label: 'Pantry', Icon: IconBasket },
  { href: '/cook', label: 'Cook', Icon: IconPot },
];

export function TabBar() {
  const path = usePathname();
  return (
    <nav className="tabbar" aria-label="Main">
      <div className="tabbar-inner">
        {TABS.map(({ href, label, Icon }) => (
          <Link key={href} href={href} className="tab" aria-current={path === href ? 'page' : undefined}>
            <span className="tab-ico"><Icon /></span>
            {label}
          </Link>
        ))}
      </div>
    </nav>
  );
}

export function Header({ icon, title, subtitle, right }: { icon: React.ReactNode; title: string; subtitle: string; right?: React.ReactNode }) {
  return (
    <header className="header">
      <span className="header-icon">{icon}</span>
      <div>
        <h1>{title}</h1>
        <p>{subtitle}</p>
      </div>
      <span className="spacer" />
      {right}
    </header>
  );
}

function SignOut() {
  const router = useRouter();
  return (
    <button
      className="icon-btn"
      aria-label="Sign out"
      title="Sign out"
      onClick={async () => {
        await supabase.auth.signOut({ scope: 'local' });
        router.push('/');
      }}
    >
      <IconLogout size={19} />
    </button>
  );
}

/** Renders children only for a signed-in member of a household. */
export function Shell({
  children,
  wide,
  icon,
  title,
  subtitle,
}: {
  children: (ctx: { householdId: string; session: Session }) => React.ReactNode;
  wide?: boolean;
  icon: React.ReactNode;
  title: string;
  subtitle: string;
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
    if (error) return setError(error.message);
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
      <div className={`app${wide ? ' wide' : ''}`}>
        <Header icon={icon} title={title} subtitle={subtitle} right={signedIn ? <SignOut /> : undefined} />
        {state.kind === 'loading' && <p className="muted">Opening the kitchen…</p>}
        {state.kind === 'signed-out' && (
          <div className="card card-pad" style={{ marginTop: 12 }}>
            <p className="display" style={{ fontSize: 26 }}>Sign in to your kitchen</p>
            <p className="muted">Sign in to see your household&apos;s menu, pantry and tonight&apos;s pick.</p>
            <Link className="btn block" href="/signin">Sign in or try the demo</Link>
          </div>
        )}
        {state.kind === 'no-household' && (
          <div className="card card-pad" style={{ marginTop: 12 }}>
            <p className="display" style={{ fontSize: 26 }}>Join a kitchen</p>
            <p className="muted">Signed in as {state.session.user.email}. Join the demo kitchen to share one pantry and one menu.</p>
            <button className="btn block" onClick={join} disabled={joining}>{joining ? 'Joining…' : 'Join the demo kitchen'}</button>
          </div>
        )}
        {error && <p className="err" role="alert">{error}</p>}
        {state.kind === 'ready' && children({ householdId: state.householdId, session: state.session })}
      </div>
      <TabBar />
    </>
  );
}
