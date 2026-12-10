'use client';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { supabase } from '@/lib/client';

// Public demo accounts. They belong only to the shared demo household, so visitors can
// try both sides of the app without signing up. They are intentionally not secret.
const ROLES = [
  { key: 'girlfriend', label: "I'm the girlfriend", hint: 'Pick tonight’s dinner and leave a note', email: 'girlfriend@youpickicook.demo', password: 'pick-dinner-demo', to: '/tonight', cls: '' },
  { key: 'cook', label: "I'm the cook", hint: 'See her pick live and start cooking', email: 'cook@youpickicook.demo', password: 'cook-dinner-demo', to: '/cook', cls: ' mint' },
];

export function DemoLogin() {
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState('');

  async function go(r: (typeof ROLES)[number]) {
    setBusy(r.key);
    setErr('');
    await supabase.auth.signOut({ scope: 'local' });
    const { error } = await supabase.auth.signInWithPassword({ email: r.email, password: r.password });
    if (error) {
      setBusy(null);
      return setErr(error.message);
    }
    router.push(r.to);
  }

  return (
    <div style={{ display: 'grid', gap: 10 }}>
      {ROLES.map((r) => (
        <button key={r.key} className={`btn block lg${r.cls}`} onClick={() => go(r)} disabled={!!busy} style={{ flexDirection: 'column', gap: 0, height: 'auto', padding: '10px 18px' }}>
          <span>{busy === r.key ? 'Signing in…' : r.label}</span>
          <span style={{ fontWeight: 500, fontSize: 13, opacity: 0.9 }}>{r.hint}</span>
        </button>
      ))}
      <p className="muted small" style={{ margin: '2px 0 0', textAlign: 'center' }}>Try both: open the cook on a laptop and the girlfriend on your phone.</p>
      {err && <p className="err" role="alert">{err}</p>}
    </div>
  );
}
