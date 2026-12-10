'use client';
import { useCallback, useEffect, useState } from 'react';
import { Shell } from '@/components/Shell';
import { IconClock, IconClose, IconMenu } from '@/components/Icons';
import { api } from '@/lib/client';
import { dishMeta } from '@/lib/photos';
import { formatDinnerDate, inventoryLine, listJoin, pickedIds, type DinnerPick, type RankedRecipe, type TonightResponse } from '@/lib/menu';

export default function TonightPage() {
  return (
    <Shell icon={<IconMenu />} title="Menu" subtitle="You pick, I cook">
      {() => <Tonight />}
    </Shell>
  );
}

const QUICK_NOTES = ['A little less oil', 'Extra spicy', 'Not too salty', 'Big portion', 'Extra veggies'];

type Sheet = { kind: 'dish'; recipe: RankedRecipe } | { kind: 'confirm' } | { kind: 'custom' } | null;

function Tonight() {
  const [data, setData] = useState<TonightResponse | null>(null);
  const [loadError, setLoadError] = useState('');
  const [sheet, setSheet] = useState<Sheet>(null);
  const [toast, setToast] = useState('');
  const [mode, setMode] = useState<'hers' | 'healthy'>('hers');
  const [selected, setSelected] = useState<string[]>([]);

  const load = useCallback(async () => {
    try {
      const d = await api<TonightResponse>('/api/tonight');
      setData(d);
      setSelected(pickedIds(d.pick));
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
  const savedIds = pickedIds(pick);
  const savedDishes = savedIds.map((id) => data.recipes.find((r) => r.id === id)).filter(Boolean) as RankedRecipe[];
  const chosen = selected.map((id) => data.recipes.find((r) => r.id === id)).filter(Boolean) as RankedRecipe[];
  const changed = JSON.stringify([...selected].sort()) !== JSON.stringify([...savedIds].sort());
  const toggle = (id: string) => setSelected((s) => (s.includes(id) ? s.filter((x) => x !== id) : s.length >= 5 ? s : [...s, id]));

  const onSaved = (p: DinnerPick) => {
    setData({ ...data, pick: p });
    setSelected(pickedIds(p));
    setSheet(null);
    setToast("Tonight's pick saved. The cook can see it now.");
  };

  const list = mode === 'healthy' ? data.recipes.filter((r) => dishMeta(r.title).healthy) : data.recipes;

  return (
    <>
      <p className="kicker">{formatDinnerDate(data.date)}</p>
      <h2 className="display">What&apos;s for dinner?</h2>

      {pick && (
        <div className="card card-pad" style={{ marginBottom: 16, padding: 14 }}>
          <span className="small muted" style={{ display: 'block' }}>Tonight&apos;s pick{pick.custom_name ? ' · special request' : ''}</span>
          <b style={{ display: 'block', fontSize: 17 }}>{savedDishes.length ? listJoin(savedDishes.map((r) => r.title)) : pick.custom_name}</b>
          {pick.note && <span className="small" style={{ display: 'block', marginTop: 2 }}>“{pick.note}”</span>}
        </div>
      )}

      <div className="seg" role="tablist" aria-label="How to choose">
        <button role="tab" aria-selected={mode === 'hers'} onClick={() => setMode('hers')}>Her pick</button>
        <button role="tab" aria-selected={mode === 'healthy'} onClick={() => setMode('healthy')}>Healthy</button>
      </div>
      <p className="muted small" style={{ margin: '10px 2px 14px' }}>
        {mode === 'hers' ? 'Choose one or more dishes. Tap a photo to see the recipe.' : 'Lighter dishes built on vegetables and protein, following Canada’s Food Guide plate.'}
      </p>

      <div className="dish-list" style={{ paddingBottom: selected.length || changed ? 90 : 0 }}>
        {list.map((r) => {
          const m = dishMeta(r.title);
          const on = selected.includes(r.id);
          return (
            <div key={r.id} className={`row-card${on ? ' picked' : ''}`} style={{ cursor: 'default' }}>
              <button className="plain" onClick={() => setSheet({ kind: 'dish', recipe: r })} aria-label={`Recipe for ${r.title}`}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={m.photo} alt="" />
              </button>
              <button className="plain grow" style={{ textAlign: 'left' }} onClick={() => toggle(r.id)} aria-pressed={on}>
                <b style={{ display: 'block' }}>{r.title}</b>
                <span className="small muted" style={{ display: 'block' }}>{m.minutes} min{mode === 'healthy' && m.healthy ? ` · ${m.healthy}` : ''}</span>
                <span className={`small ${r.missing.length ? 'warn' : 'ok'}`} style={{ display: 'block', fontWeight: 600 }}>{inventoryLine(r.missing)}</span>
              </button>
              <button className={`select-dot${on ? ' on' : ''}`} onClick={() => toggle(r.id)} aria-pressed={on} aria-label={on ? `Remove ${r.title}` : `Add ${r.title}`}>
                {on ? '✓' : '+'}
              </button>
            </div>
          );
        })}
        <button className="row-card" onClick={() => setSheet({ kind: 'custom' })}>
          <span className="grow">
            <b style={{ display: 'block' }}>Something else</b>
            <span className="small muted">Ask for a dish that isn&apos;t in the cookbook</span>
          </span>
          <span className="small" style={{ color: 'var(--coral-deep)', fontWeight: 700 }}>Ask</span>
        </button>
      </div>

      {(selected.length > 0 && changed) || (selected.length > 0 && !pick) ? (
        <div className="review-cta">
          <div className="inner">
            <button className="btn block lg" onClick={() => setSheet({ kind: 'confirm' })}>
              {`Pick ${selected.length} dish${selected.length === 1 ? '' : 'es'} for tonight`}
            </button>
          </div>
        </div>
      ) : null}

      {sheet?.kind === 'dish' && (
        <DishSheet recipe={sheet.recipe} on={selected.includes(sheet.recipe.id)} onToggle={() => { toggle(sheet.recipe.id); setSheet(null); }} onClose={() => setSheet(null)} />
      )}
      {sheet?.kind === 'confirm' && (
        <ConfirmSheet dishes={chosen} current={pick} onClose={() => setSheet(null)} onSaved={onSaved} />
      )}
      {sheet?.kind === 'custom' && (
        <CustomSheet current={pick?.custom_name ? pick : null} onClose={() => setSheet(null)} onSaved={onSaved} />
      )}
      {toast && <div className="toast" role="status">{toast}</div>}
    </>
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
  async function save(body: { recipeId?: string; recipeIds?: string[]; customName?: string; note: string }) {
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
      <textarea id={id} className="input" maxLength={500} placeholder="Anything the cook should know?" value={note} onChange={(e) => setNote(e.target.value)} />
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

function DishSheet({ recipe, on, onToggle, onClose }: { recipe: RankedRecipe; on: boolean; onToggle: () => void; onClose: () => void }) {
  const m = dishMeta(recipe.title);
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
          <span key={i.id} className={`ing-chip${i.on_hand ? '' : ' missing'}`}><span aria-hidden>{i.on_hand ? '✓' : '+'}</span> {i.name} <small>{i.amount}</small></span>
        ))}
      </div>
      <ol className="step-list" style={{ marginTop: 14 }}>{recipe.steps.map((s, i) => <li key={i}><span>{s}</span></li>)}</ol>
      <div className="sticky-cta">
        <button className={`btn block lg${on ? ' ghost' : ''}`} onClick={onToggle}>
          {on ? 'Remove from tonight' : ready ? 'Add to tonight' : 'Add anyway'}
        </button>
      </div>
    </SheetFrame>
  );
}

function ConfirmSheet({ dishes, current, onClose, onSaved }: { dishes: RankedRecipe[]; current: DinnerPick | null; onClose: () => void; onSaved: (p: DinnerPick) => void }) {
  const [note, setNote] = useState(current?.note ?? '');
  const { saving, err, save } = useSave(onSaved);
  const missing = [...new Set(dishes.flatMap((d) => d.missing))];
  return (
    <SheetFrame onClose={onClose} label="Confirm tonight's dishes">
      <h2>Tonight&apos;s dinner</h2>
      {dishes.map((d) => (
        <div key={d.id} className="row-card" style={{ cursor: 'default', marginBottom: 8 }}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={dishMeta(d.title).photo} alt="" style={{ width: 48, height: 48 }} />
          <span className="grow"><b>{d.title}</b></span>
        </div>
      ))}
      {missing.length > 0 && <p className="small warn" style={{ fontWeight: 600 }}>The cook needs to buy {listJoin(missing.map((x) => x.toLowerCase()))} first.</p>}
      <NoteField id="pick-note" note={note} setNote={setNote} />
      {err && <p className="err" role="alert">{err}</p>}
      <div className="sticky-cta">
        <button className="btn block lg" disabled={saving || dishes.length === 0} onClick={() => save({ recipeIds: dishes.map((d) => d.id), note })}>
          {saving ? 'Sending to the cook…' : 'Send to the cook'}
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
      <h2>Something else</h2>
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
