'use client';
import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { Shell } from '@/components/Shell';
import { IconClock, IconClose, IconMenu, IconSpark } from '@/components/Icons';
import { api } from '@/lib/client';
import { dishMeta } from '@/lib/photos';
import { formatDinnerDate, inventoryLine, listJoin, type DinnerPick, type RankedRecipe, type TonightResponse } from '@/lib/menu';

export default function TonightPage() {
  return (
    <Shell icon={<IconMenu />} title="Tonight's menu" subtitle="You pick, I cook">
      {() => <Tonight />}
    </Shell>
  );
}

const QUICK_NOTES = ['A little less oil', 'Extra spicy', 'Not too salty', 'Big portion', 'Extra veggies'];

function greeting() {
  const h = new Date().getHours();
  if (h < 11) return 'Good morning';
  if (h < 17) return 'Good afternoon';
  return 'Good evening';
}

type Sheet = { kind: 'dish'; recipe: RankedRecipe } | { kind: 'custom' } | null;

function Tonight() {
  const [data, setData] = useState<TonightResponse | null>(null);
  const [loadError, setLoadError] = useState('');
  const [sheet, setSheet] = useState<Sheet>(null);
  const [toast, setToast] = useState('');

  const load = useCallback(async () => {
    try {
      setData(await api<TonightResponse>('/api/tonight'));
      setLoadError('');
    } catch (e) {
      setLoadError((e as Error).message);
    }
  }, []);
  useEffect(() => {
    load();
  }, [load]);
  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(''), 2600);
    return () => clearTimeout(t);
  }, [toast]);

  if (loadError && !data) return <p className="err" role="alert">{loadError} <button className="pill" onClick={load}>Retry</button></p>;
  if (!data) return <p className="muted">Reading the menu…</p>;

  const pick = data.pick;
  const pickedRecipe = pick?.recipe_id ? data.recipes.find((r) => r.id === pick.recipe_id) : undefined;
  const ready = data.recipes.filter((r) => r.missing.length === 0);
  const needs = data.recipes.filter((r) => r.missing.length > 0);

  const onSaved = (p: DinnerPick, title: string) => {
    setData({ ...data, pick: p });
    setSheet(null);
    setToast(`Tonight's pick saved: ${title}. The cook can see it now.`);
  };

  return (
    <>
      <p className="kicker">{greeting()} · {formatDinnerDate(data.date)}</p>
      <h2 className="display">What should I cook <em>tonight?</em></h2>

      {pick ? (
        <button className="hero-pick" style={{ border: 0, padding: 0, width: '100%', textAlign: 'left', cursor: 'pointer' }}
          onClick={() => setSheet(pickedRecipe ? { kind: 'dish', recipe: pickedRecipe } : { kind: 'custom' })}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={dishMeta(pickedRecipe?.title ?? '').photo} alt="" />
          <span className="over"><span className="tag coral">✓ Tonight&apos;s pick</span>{pick.custom_name && <span className="tag sun">Custom request</span>}</span>
          <span className="body" style={{ display: 'block' }}>
            <h3>{pickedRecipe?.title ?? pick.custom_name}</h3>
            {pick.note ? <span className="note-quote" style={{ display: 'block' }}>“{pick.note}”</span> : <span className="muted small">No note. Tap to add one or change dinner.</span>}
          </span>
        </button>
      ) : (
        <div className="quick-row">
          <button className="quick coral" onClick={() => ready.length && setSheet({ kind: 'dish', recipe: ready[Math.floor(Math.random() * ready.length)] })} disabled={!ready.length}>
            <span className="emoji">🎲</span>
            <div><b>Surprise me</b><br /><span>A random dish you can cook now →</span></div>
          </button>
          <button className="quick mint" onClick={() => setSheet({ kind: 'custom' })}>
            <span className="emoji">💭</span>
            <div><b>Craving something?</b><br /><span>Ask for any dish →</span></div>
          </button>
        </div>
      )}

      <div className="section-title">
        <h2><span style={{ color: 'var(--mint)' }}>●</span> Ready to cook</h2>
        <span className="count">{ready.length} dishes</span>
      </div>
      <div className="dish-grid">
        {ready.map((r) => <DishCard key={r.id} recipe={r} picked={pick?.recipe_id === r.id} onOpen={() => setSheet({ kind: 'dish', recipe: r })} />)}
        {ready.length === 0 && <p className="muted small">Nothing is fully stocked. <Link href="/pantry">Update the pantry</Link>.</p>}
      </div>

      {needs.length > 0 && (
        <>
          <div className="section-title">
            <h2><span style={{ color: 'var(--coral)' }}>●</span> Needs a quick shop</h2>
            <span className="count">{needs.length}</span>
          </div>
          {needs.map((r) => (
            <button key={r.id} className="row-card" onClick={() => setSheet({ kind: 'dish', recipe: r })}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={dishMeta(r.title).photo} alt="" />
              <span className="grow">
                <b style={{ display: 'block' }}>{r.title}</b>
                <span className="tag coral" style={{ marginTop: 6 }}>{inventoryLine(r.missing)}</span>
              </span>
            </button>
          ))}
        </>
      )}

      {pick && (
        <button className="row-card" style={{ marginTop: 16 }} onClick={() => setSheet({ kind: 'custom' })}>
          <span style={{ fontSize: 28, width: 64, textAlign: 'center' }}>💭</span>
          <span className="grow"><b style={{ display: 'block' }}>Craving something else?</b><span className="muted small">Ask for any dish, even one that isn&apos;t in the cookbook</span></span>
        </button>
      )}

      {sheet?.kind === 'dish' && (
        <DishSheet recipe={sheet.recipe} current={pick?.recipe_id === sheet.recipe.id ? pick : null} onClose={() => setSheet(null)} onSaved={(p) => onSaved(p, sheet.recipe.title)} />
      )}
      {sheet?.kind === 'custom' && (
        <CustomSheet current={pick?.custom_name ? pick : null} onClose={() => setSheet(null)} onSaved={(p) => onSaved(p, p.custom_name ?? 'Your dish')} />
      )}
      {toast && <div className="toast" role="status">{toast}</div>}
    </>
  );
}

function DishCard({ recipe, picked, onOpen }: { recipe: RankedRecipe; picked: boolean; onOpen: () => void }) {
  const m = dishMeta(recipe.title);
  return (
    <button className={`dish${picked ? ' picked' : ''}`} onClick={onOpen} aria-label={`${recipe.title}, ${inventoryLine(recipe.missing)}`}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={m.photo} alt="" loading="lazy" />
      <span className="body">
        <b>{recipe.title}</b>
        <span className="meta" style={{ display: 'flex', gap: 6, alignItems: 'center' }}><IconClock /> {m.minutes} min · {m.taste}</span>
        <span style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          {picked ? <span className="tag coral">✓ Picked</span> : <span className="tag mint">Ready</span>}
          <span className="tag grey">{m.level}</span>
        </span>
      </span>
    </button>
  );
}

function useEscape(onClose: () => void) {
  useEffect(() => {
    const f = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', f);
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', f);
      document.body.style.overflow = '';
    };
  }, [onClose]);
}

function useSave(onSaved: (p: DinnerPick) => void) {
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState('');
  async function save(body: { recipeId?: string; customName?: string; note: string }) {
    setSaving(true);
    setErr('');
    try {
      const { pick } = await api<{ pick: DinnerPick }>('/api/tonight/pick', { method: 'PUT', body: JSON.stringify(body) });
      onSaved(pick);
    } catch (e) {
      setErr(`${(e as Error).message} Your note is still here.`);
    } finally {
      setSaving(false);
    }
  }
  return { saving, err, save };
}

function NoteField({ id, note, setNote }: { id: string; note: string; setNote: (s: string) => void }) {
  const has = (q: string) => note.toLowerCase().includes(q.toLowerCase());
  const toggle = (q: string) => {
    if (has(q)) setNote(note.replace(new RegExp(`,?\\s*${q}`, 'i'), '').replace(/^,\s*/, '').trim());
    else setNote(note.trim() ? `${note.trim().replace(/[.,]$/, '')}, ${q.toLowerCase()}` : q);
  };
  return (
    <>
      <label className="label" htmlFor={id}>Note for the cook</label>
      <div className="chips" style={{ marginBottom: 10 }}>
        {QUICK_NOTES.map((q) => (
          <button key={q} type="button" className="pill" aria-pressed={has(q)} onClick={() => toggle(q)}>{q}</button>
        ))}
      </div>
      <textarea id={id} className="input" maxLength={500} placeholder="Extra tomato, a little less oil." value={note} onChange={(e) => setNote(e.target.value)} />
    </>
  );
}

function SheetFrame({ onClose, photo, children, label }: { onClose: () => void; photo?: string; children: React.ReactNode; label: string }) {
  useEscape(onClose);
  return (
    <>
      <div className="sheet-backdrop" onClick={onClose} />
      <div className="sheet" role="dialog" aria-modal="true" aria-label={label}>
        <div style={{ position: 'relative' }}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {photo ? <img className="photo" src={photo} alt="" /> : <div style={{ height: 56 }} />}
          <span className="grab" />
          <button className="icon-btn close" aria-label="Close" onClick={onClose}><IconClose size={18} /></button>
        </div>
        <div className="inner">{children}</div>
      </div>
    </>
  );
}

function DishSheet({ recipe, current, onClose, onSaved }: { recipe: RankedRecipe; current: DinnerPick | null; onClose: () => void; onSaved: (p: DinnerPick) => void }) {
  const m = dishMeta(recipe.title);
  const [note, setNote] = useState(current?.note ?? '');
  const [showSteps, setShowSteps] = useState(false);
  const { saving, err, save } = useSave(onSaved);
  const ready = recipe.missing.length === 0;

  return (
    <SheetFrame onClose={onClose} photo={m.photo} label={recipe.title}>
      <h2>{recipe.title}</h2>
      <div className="chips" style={{ marginBottom: 14 }}>
        <span className="tag grey"><IconClock /> {m.minutes} min</span>
        <span className="tag grey">Serves {recipe.servings}</span>
        {ready ? <span className="tag mint">Ready to cook</span> : <span className="tag coral">{inventoryLine(recipe.missing)}</span>}
      </div>

      <div className="chips">
        {recipe.ingredients.map((i) => (
          <span key={i.id} className={`ing-chip${i.on_hand ? '' : ' missing'}`}>{i.on_hand ? '✓' : '+'} {i.name} <small>{i.amount}</small></span>
        ))}
      </div>
      {!ready && <p className="small muted" style={{ marginTop: 8 }}>The cook would need to buy {listJoin(recipe.missing.map((x) => x.toLowerCase()))} first.</p>}

      <button className="pill" style={{ marginTop: 14 }} onClick={() => setShowSteps(!showSteps)} aria-expanded={showSteps}>
        {showSteps ? 'Hide recipe' : 'How it’s made'}
      </button>
      {showSteps && <ol className="step-list" style={{ marginTop: 8 }}>{recipe.steps.map((s, i) => <li key={i}>{s}</li>)}</ol>}

      <NoteField id={`note-${recipe.id}`} note={note} setNote={setNote} />
      {err && <p className="err" role="alert">{err}</p>}
      <div className="sticky-cta">
        <button className={`btn block lg${ready ? '' : ' mint'}`} disabled={saving} onClick={() => save({ recipeId: recipe.id, note })}>
          {saving ? 'Sending to the cook…' : current ? 'Update tonight’s pick' : ready ? 'Pick for tonight' : 'Request anyway'}
        </button>
      </div>
    </SheetFrame>
  );
}

function CustomSheet({ current, onClose, onSaved }: { current: DinnerPick | null; onClose: () => void; onSaved: (p: DinnerPick) => void }) {
  const [name, setName] = useState(current?.custom_name ?? '');
  const [note, setNote] = useState(current?.note ?? '');
  const { saving, err, save } = useSave(onSaved);
  return (
    <SheetFrame onClose={onClose} label="Ask for something else">
      <h2><IconSpark /> Craving something?</h2>
      <p className="muted small" style={{ marginTop: 0 }}>Name any dish. The cook will see it&apos;s a custom request.</p>
      <label className="label" htmlFor="custom-name">Dish</label>
      <input id="custom-name" className="input" maxLength={120} placeholder="Pork and chive dumplings" value={name} onChange={(e) => setName(e.target.value)} />
      <NoteField id="custom-note" note={note} setNote={setNote} />
      {err && <p className="err" role="alert">{err}</p>}
      <div className="sticky-cta">
        <button className="btn block lg" disabled={saving || !name.trim()} onClick={() => save({ customName: name.trim(), note })}>
          {saving ? 'Sending to the cook…' : 'Ask for this tonight'}
        </button>
      </div>
    </SheetFrame>
  );
}
