'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { supabase } from '@/lib/client';
import { HERO_PHOTO } from '@/lib/photos';
import { DemoLogin } from '@/components/DemoLogin';

export default function SignIn() {
  const router = useRouter();
  const [mode, setMode] = useState<'in' | 'up'>('in');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setMsg(null);
    const res = mode === 'in' ? await supabase.auth.signInWithPassword({ email, password }) : await supabase.auth.signUp({ email, password });
    setBusy(false);
    if (res.error) return setMsg({ ok: false, text: res.error.message });
    if (!res.data.session) return setMsg({ ok: true, text: 'Check your email to confirm your account, then sign in.' });
    router.push('/tonight');
  }

  return (
    <div className="app">
      <section className="landing-hero" style={{ height: 240 }}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={HERO_PHOTO} alt="" />
        <div className="shade" />
        <div className="landing-top"><Link href="/" className="brand" style={{ color: '#fff' }}>You Pick, <em>I Cook</em></Link></div>
        <div className="text"><h1 style={{ fontSize: 34 }}>{mode === 'in' ? <>Welcome <em>home.</em></> : <>Join the <em>table.</em></>}</h1></div>
      </section>

      <div className="card card-pad" style={{ marginTop: -28, position: 'relative' }}>
        <b style={{ display: 'block', marginBottom: 10 }}>Try the demo</b>
        <DemoLogin />
      </div>
      <form onSubmit={submit} className="card card-pad" style={{ marginTop: 14 }}>
        <p className="muted small" style={{ marginTop: 0 }}>The diner and the cook each sign in with their own account in the same household.</p>
        <label className="label" htmlFor="email">Email</label>
        <input id="email" className="input" type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
        <label className="label" htmlFor="password">Password</label>
        <input id="password" className="input" type="password" autoComplete={mode === 'in' ? 'current-password' : 'new-password'} required minLength={6} value={password} onChange={(e) => setPassword(e.target.value)} />
        {msg && <p className={msg.ok ? 'muted' : 'err'} role="alert">{msg.text}</p>}
        <button className="btn block lg" type="submit" disabled={busy} style={{ marginTop: 18 }}>
          {busy ? 'One moment…' : mode === 'in' ? 'Sign in' : 'Create account'}
        </button>
        <button type="button" className="btn ghost block" style={{ marginTop: 10 }} onClick={() => setMode(mode === 'in' ? 'up' : 'in')}>
          {mode === 'in' ? 'New here? Create an account' : 'I already have an account'}
        </button>
      </form>
    </div>
  );
}
