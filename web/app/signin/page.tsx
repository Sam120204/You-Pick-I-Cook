'use client';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { supabase } from '@/lib/client';
import { TopBar } from '@/components/Shell';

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
    const res =
      mode === 'in'
        ? await supabase.auth.signInWithPassword({ email, password })
        : await supabase.auth.signUp({ email, password });
    setBusy(false);
    if (res.error) return setMsg({ ok: false, text: res.error.message });
    if (!res.data.session) {
      return setMsg({ ok: true, text: 'Check your email to confirm your account, then sign in.' });
    }
    router.push('/tonight');
  }

  return (
    <>
      <TopBar signedIn={false} />
      <main className="page">
        <h1>{mode === 'in' ? 'Sign in' : 'Create an account'}</h1>
        <p className="lede">The diner and the cook each use their own account in the same household.</p>
        <form onSubmit={submit} noValidate={false}>
          <label className="field" htmlFor="email">Email</label>
          <input id="email" type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
          <label className="field" htmlFor="password">Password</label>
          <input
            id="password"
            type="password"
            autoComplete={mode === 'in' ? 'current-password' : 'new-password'}
            required
            minLength={6}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
          {msg && <p className={`status ${msg.ok ? 'ok' : 'err'}`} role="alert">{msg.text}</p>}
          <div className="row-actions">
            <button className="btn" type="submit" disabled={busy}>
              {busy ? 'One moment…' : mode === 'in' ? 'Sign in' : 'Create account'}
            </button>
            <button type="button" className="btn secondary" onClick={() => setMode(mode === 'in' ? 'up' : 'in')}>
              {mode === 'in' ? 'Create an account instead' : 'I already have an account'}
            </button>
          </div>
        </form>
      </main>
    </>
  );
}
