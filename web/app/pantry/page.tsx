'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Shell } from '@/components/Shell';
import { api } from '@/lib/client';
import { listJoin } from '@/lib/menu';

type PantryEntry = { id: string; name: string; on_hand: boolean };
type ReviewRow = { key: string; label: string; name: string; ingredientId: string | null; category: string; checked: boolean };
type ConfirmResult = { items: PantryEntry[]; newly_ready: string[] };

export default function PantryPage() {
  return <Shell>{() => <Pantry />}</Shell>;
}

const ACCEPTED = ['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/heic', 'image/heif'];

/** Resize to ~2000px on the longest edge and re-encode as JPEG under 3 MB. */
async function prepareImage(file: File): Promise<Blob> {
  const bitmap = await createImageBitmap(file).catch(() => null);
  if (!bitmap) throw new Error("This photo format can't be read here. Choose a JPEG or PNG, or use Add by hand.");
  const scale = Math.min(1, 2000 / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext('2d')!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  for (const q of [0.85, 0.7, 0.55, 0.4]) {
    const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, 'image/jpeg', q));
    if (blob && blob.size < 3 * 1024 * 1024) return blob;
  }
  throw new Error('That photo is too large even after resizing. Retake it a little closer.');
}

function Pantry() {
  const [items, setItems] = useState<PantryEntry[] | null>(null);
  const [err, setErr] = useState('');
  const [flash, setFlash] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [handName, setHandName] = useState('');

  // receipt
  const fileRef = useRef<HTMLInputElement>(null);
  const [photo, setPhoto] = useState<{ blob: Blob; url: string } | null>(null);
  const [reading, setReading] = useState(false);
  const [photoErr, setPhotoErr] = useState('');
  const [review, setReview] = useState<ReviewRow[] | null>(null);
  const [saving, setSaving] = useState(false);
  const [saveErr, setSaveErr] = useState('');

  const load = useCallback(async () => {
    try {
      const { items } = await api<{ items: PantryEntry[] }>('/api/pantry');
      setItems(items);
    } catch (e) {
      setErr((e as Error).message);
    }
  }, []);
  useEffect(() => {
    load();
  }, [load]);

  function announce(res: ConfirmResult, verb = 'added') {
    const names = res.items.filter((i) => i.on_hand).map((i) => i.name);
    let text = names.length ? `${listJoin(names)} ${verb}.` : 'Pantry updated.';
    if (res.newly_ready.length) text += ` You can now make ${listJoin(res.newly_ready)}.`;
    setFlash(text);
  }

  async function setOnHand(entry: PantryEntry, onHand: boolean) {
    setBusyId(entry.id);
    setErr('');
    try {
      const res = await api<ConfirmResult>('/api/pantry', {
        method: 'PUT',
        body: JSON.stringify({ items: [{ ingredientId: entry.id, onHand }] }),
      });
      setFlash(onHand ? `${entry.name} back in stock.` : `${entry.name} marked out.`);
      if (onHand && res.newly_ready.length) setFlash(`${entry.name} back in stock. You can now make ${listJoin(res.newly_ready)}.`);
      await load();
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusyId(null);
    }
  }

  async function addByHand(e: React.FormEvent) {
    e.preventDefault();
    if (!handName.trim()) return;
    setErr('');
    try {
      const res = await api<ConfirmResult>('/api/pantry', {
        method: 'PUT',
        body: JSON.stringify({ items: [{ name: handName.trim(), onHand: true }] }),
      });
      announce(res);
      setHandName('');
      await load();
    } catch (e) {
      setErr((e as Error).message);
    }
  }

  async function choosePhoto(file: File | undefined) {
    setPhotoErr('');
    setReview(null);
    if (!file) return;
    if (file.type && !ACCEPTED.includes(file.type)) {
      setPhotoErr('Choose a photo (JPEG, PNG or HEIC). PDFs and other files are not supported — use Add by hand instead.');
      return;
    }
    try {
      const blob = await prepareImage(file);
      if (photo) URL.revokeObjectURL(photo.url);
      setPhoto({ blob, url: URL.createObjectURL(blob) });
    } catch (e) {
      setPhotoErr((e as Error).message);
    }
  }

  async function readReceipt() {
    if (!photo) return;
    setReading(true);
    setPhotoErr('');
    try {
      const fd = new FormData();
      fd.append('image', photo.blob, 'receipt.jpg');
      const { rows } = await api<{ rows: Omit<ReviewRow, 'key'>[] }>('/api/receipts/parse', { method: 'POST', body: fd });
      setReview(rows.map((r, i) => ({ ...r, key: `r${i}` })));
      if (rows.length === 0) setPhotoErr('No grocery lines found. Retake the photo or add items by hand.');
    } catch (e) {
      setPhotoErr((e as Error).message);
    } finally {
      setReading(false);
    }
  }

  function updateRow(key: string, patch: Partial<ReviewRow>) {
    setReview((rows) => rows?.map((r) => (r.key === key ? { ...r, ...patch } : r)) ?? null);
  }

  const selected = (review ?? []).filter((r) => r.checked && r.name.trim());

  async function confirm() {
    setSaving(true);
    setSaveErr('');
    try {
      const res = await api<ConfirmResult>('/api/pantry', {
        method: 'PUT',
        body: JSON.stringify({
          items: selected.map((r) => {
            // Keep the catalog ID only if the shopper didn't rename the row.
            return r.ingredientId ? { ingredientId: r.ingredientId, onHand: true } : { name: r.name.trim(), onHand: true };
          }),
        }),
      });
      announce(res);
      setReview(null);
      if (photo) URL.revokeObjectURL(photo.url);
      setPhoto(null);
      await load();
    } catch (e) {
      setSaveErr(`${(e as Error).message} Your list is kept — try again.`);
    } finally {
      setSaving(false);
    }
  }

  const onHand = (items ?? []).filter((i) => i.on_hand);
  const out = (items ?? []).filter((i) => !i.on_hand);

  return (
    <>
      <h1>Pantry</h1>
      <p className="lede">What&apos;s in the kitchen right now.</p>

      {flash && <p className="status ok" role="status">{flash}</p>}
      {err && <p className="status err" role="alert">{err}</p>}

      {!review && (
        <section aria-labelledby="scan-h">
          <h2 id="scan-h" className="visually-hidden">Add groceries</h2>
          <div className="row-actions">
            <button className="btn" onClick={() => fileRef.current?.click()}>Scan receipt</button>
            <input
              ref={fileRef}
              type="file"
              accept="image/*"
              capture="environment"
              hidden
              onChange={(e) => {
                choosePhoto(e.target.files?.[0]);
                e.target.value = '';
              }}
            />
          </div>
          {photo && (
            <div>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img className="thumb" src={photo.url} alt="Receipt photo preview" />
              <div className="row-actions">
                <button className="btn" onClick={readReceipt} disabled={reading}>{reading ? 'Reading receipt…' : 'Read receipt'}</button>
                <button className="btn secondary" onClick={() => fileRef.current?.click()} disabled={reading}>Retake</button>
              </div>
            </div>
          )}
          {photoErr && <p className="status err" role="alert">{photoErr}</p>}

          <form onSubmit={addByHand} style={{ marginBottom: 'var(--space-5)' }}>
            <label className="field" htmlFor="hand">Add by hand</label>
            <div style={{ display: 'flex', gap: 'var(--space-2)' }}>
              <input id="hand" type="text" placeholder="Scallions" maxLength={60} value={handName} onChange={(e) => setHandName(e.target.value)} />
              <button className="btn" type="submit" disabled={!handName.trim()}>Add</button>
            </div>
          </form>
        </section>
      )}

      {review && (
        <section aria-labelledby="review-h">
          <h2 id="review-h">Review groceries</h2>
          <p className="hint">Uncheck anything you didn&apos;t buy. Rename items so they match your recipes.</p>
          <ul className="review">
            {review.map((r) => (
              <li key={r.key}>
                <input
                  type="checkbox"
                  aria-label={`Add ${r.name || r.label}`}
                  checked={r.checked}
                  onChange={(e) => updateRow(r.key, { checked: e.target.checked })}
                />
                <span className="label">{r.label || 'Added row'}</span>
                <input
                  type="text"
                  aria-label={`Ingredient name for ${r.label || 'new row'}`}
                  placeholder={r.category === 'unclear' ? 'Name this item' : 'Ingredient'}
                  value={r.name}
                  onChange={(e) => updateRow(r.key, { name: e.target.value, ingredientId: null, checked: e.target.value.trim() ? true : r.checked })}
                />
              </li>
            ))}
          </ul>
          <div className="row-actions">
            <button
              className="btn secondary"
              onClick={() => setReview([...(review ?? []), { key: `n${Date.now()}`, label: '', name: '', ingredientId: null, category: 'grocery', checked: true }])}
            >
              Add a row
            </button>
            <button className="btn secondary" onClick={() => setReview(null)}>Close without saving</button>
          </div>
          <div className="sticky-confirm">
            <div className="inner">
              {saveErr && <p className="status err" role="alert">{saveErr}</p>}
              <button className="btn block" onClick={confirm} disabled={saving || selected.length === 0}>
                {saving ? 'Saving…' : `Add ${selected.length} ingredient${selected.length === 1 ? '' : 's'}`}
              </button>
            </div>
          </div>
        </section>
      )}

      {!items && !err && <p className="hint">Checking the shelves…</p>}
      {items && (
        <>
          <h2 style={{ margin: 'var(--space-5) 0 var(--space-3)' }}>On hand</h2>
          <ul className="pantry-list">
            {onHand.map((i) => (
              <li key={i.id}>
                <span>{i.name}</span>
                <button className="btn secondary" disabled={busyId === i.id} onClick={() => setOnHand(i, false)}>
                  {busyId === i.id ? 'Saving…' : 'Mark out'}
                </button>
              </li>
            ))}
            {onHand.length === 0 && <li className="hint">Nothing on hand.</li>}
          </ul>
          {out.length > 0 && (
            <>
              <h2 style={{ margin: 'var(--space-5) 0 var(--space-3)' }}>Out of stock</h2>
              <ul className="pantry-list">
                {out.map((i) => (
                  <li key={i.id}>
                    <span style={{ color: 'var(--warn)' }}>{i.name} — out</span>
                    <button className="btn secondary" disabled={busyId === i.id} onClick={() => setOnHand(i, true)}>
                      {busyId === i.id ? 'Saving…' : 'Mark in stock'}
                    </button>
                  </li>
                ))}
              </ul>
            </>
          )}
        </>
      )}
    </>
  );
}
