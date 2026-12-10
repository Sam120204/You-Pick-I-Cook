'use client';
import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { Shell } from '@/components/Shell';
import { Plate } from '@/components/Plate';
import { api } from '@/lib/client';
import { formatDinnerDate, inventoryLine, type DinnerPick, type RankedRecipe, type TonightResponse } from '@/lib/menu';

export default function TonightPage() {
  return <Shell>{() => <Tonight />}</Shell>;
}

const CUSTOM = '__custom__';

function Tonight() {
  const [data, setData] = useState<TonightResponse | null>(null);
  const [loadError, setLoadError] = useState('');
  const [open, setOpen] = useState<string | null>(null);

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

  if (loadError && !data) {
    return (
      <p className="status err" role="alert">
        {loadError} <button className="linkbtn" onClick={load}>Retry</button>
      </p>
    );
  }
  if (!data) return <p className="hint">Reading the menu…</p>;

  const picked = data.pick;
  const pickedTitle = picked
    ? picked.custom_name ?? data.recipes.find((r) => r.id === picked.recipe_id)?.title ?? 'A dish'
    : null;

  return (
    <>
      <p className="eyebrow">{formatDinnerDate(data.date)}</p>
      <h1>Tonight&apos;s menu</h1>
      <p className="lede">Choose what you&apos;d like. Leave a note for the cook.</p>
      <Plate />

      {picked && (
        <div className="pick-banner" aria-live="polite">
          <p className="eyebrow">Tonight&apos;s pick</p>
          <span className="menu-title">{pickedTitle}</span>
          {picked.custom_name && <span className="inv">Custom request</span>}
          {picked.note && <p style={{ fontFamily: 'var(--font-menu)', fontStyle: 'italic', margin: '8px 0 0' }}>“{picked.note}”</p>}
          <p className="hint" style={{ marginBottom: 0 }}>Choose another dish below to change dinner.</p>
        </div>
      )}

      <ul className="menu">
        {data.recipes.map((r) => (
          <li key={r.id}>
            <button
              className="menu-row"
              aria-expanded={open === r.id}
              aria-controls={`dish-${r.id}`}
              onClick={() => setOpen(open === r.id ? null : r.id)}
            >
              <span className="menu-title">
                {r.title}
                {picked?.recipe_id === r.id && <span className="hint"> · tonight&apos;s pick</span>}
              </span>
              <span className={`inv ${r.missing.length ? 'missing' : 'ready'}`}>{inventoryLine(r.missing)}</span>
            </button>
            {open === r.id && (
              <Dish
                recipe={r}
                current={picked?.recipe_id === r.id ? picked : null}
                onSaved={(p) => setData({ ...data, pick: p })}
              />
            )}
          </li>
        ))}
        <li>
          <button
            className="menu-row"
            aria-expanded={open === CUSTOM}
            aria-controls="dish-custom"
            onClick={() => setOpen(open === CUSTOM ? null : CUSTOM)}
          >
            <span className="menu-title">Ask for something else</span>
            <span className="inv">Name any dish and leave a note</span>
          </button>
          {open === CUSTOM && <CustomDish current={picked?.custom_name ? picked : null} onSaved={(p) => setData({ ...data, pick: p })} />}
        </li>
      </ul>
      <p className="hint" style={{ marginTop: 'var(--space-4)' }}>
        Groceries changed? <Link href="/pantry">Update the pantry</Link>.
      </p>
    </>
  );
}

function useSave(onSaved: (p: DinnerPick) => void) {
  const [state, setState] = useState<{ saving: boolean; ok: string; err: string }>({ saving: false, ok: '', err: '' });
  async function save(body: { recipeId?: string; customName?: string; note: string }) {
    setState({ saving: true, ok: '', err: '' });
    try {
      const { pick } = await api<{ pick: DinnerPick }>('/api/tonight/pick', { method: 'PUT', body: JSON.stringify(body) });
      onSaved(pick);
      setState({ saving: false, ok: "Tonight's pick saved.", err: '' });
    } catch (e) {
      setState({ saving: false, ok: '', err: (e as Error).message });
    }
  }
  return { ...state, save };
}

function Dish({ recipe, current, onSaved }: { recipe: RankedRecipe; current: DinnerPick | null; onSaved: (p: DinnerPick) => void }) {
  const [note, setNote] = useState(current?.note ?? '');
  const { saving, ok, err, save } = useSave(onSaved);
  const ready = recipe.missing.length === 0;

  return (
    <div className="detail" id={`dish-${recipe.id}`}>
      <p className="hint" style={{ margin: 0 }}>Serves {recipe.servings}</p>
      <h3>Ingredients</h3>
      <ul className="ing-list">
        {recipe.ingredients.map((i) => (
          <li key={i.id} className={i.on_hand ? '' : 'out'}>
            <span>{i.name}{i.on_hand ? '' : ' — not in the pantry'}</span>
            <span className="hint">{i.amount}</span>
          </li>
        ))}
      </ul>
      <h3>How it&apos;s made</h3>
      <ol className="steps">
        {recipe.steps.map((s, idx) => <li key={idx}>{s}</li>)}
      </ol>

      <label className="field" htmlFor={`note-${recipe.id}`}>Note for the cook</label>
      <textarea
        id={`note-${recipe.id}`}
        maxLength={500}
        placeholder="Extra tomato, a little less oil."
        value={note}
        onChange={(e) => setNote(e.target.value)}
      />
      {!ready && <p className="status" style={{ color: 'var(--warn)' }}>{inventoryLine(recipe.missing)}. The cook may need to shop first.</p>}
      <div className="row-actions">
        <button className={`btn${ready ? '' : ' secondary'}`} disabled={saving} onClick={() => save({ recipeId: recipe.id, note })}>
          {saving ? 'Saving…' : current ? 'Update tonight’s pick' : ready ? 'Pick for tonight' : 'Request anyway'}
        </button>
      </div>
      {ok && <p className="status ok" role="status">{ok}</p>}
      {err && <p className="status err" role="alert">{err} Your note is still here.</p>}
    </div>
  );
}

function CustomDish({ current, onSaved }: { current: DinnerPick | null; onSaved: (p: DinnerPick) => void }) {
  const [name, setName] = useState(current?.custom_name ?? '');
  const [note, setNote] = useState(current?.note ?? '');
  const { saving, ok, err, save } = useSave(onSaved);

  return (
    <form
      className="detail"
      id="dish-custom"
      onSubmit={(e) => {
        e.preventDefault();
        if (name.trim()) save({ customName: name.trim(), note });
      }}
    >
      <label className="field" htmlFor="custom-name">Dish</label>
      <input id="custom-name" type="text" required maxLength={120} placeholder="Pork and chive dumplings" value={name} onChange={(e) => setName(e.target.value)} />
      <label className="field" htmlFor="custom-note">Note for the cook</label>
      <textarea id="custom-note" maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} />
      <div className="row-actions">
        <button className="btn" type="submit" disabled={saving || !name.trim()}>{saving ? 'Saving…' : 'Ask for this tonight'}</button>
      </div>
      {ok && <p className="status ok" role="status">{ok}</p>}
      {err && <p className="status err" role="alert">{err} Your note is still here.</p>}
    </form>
  );
}
