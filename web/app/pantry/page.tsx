'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Shell } from '@/components/Shell';
import { IconBasket, IconCamera } from '@/components/Icons';
import { api } from '@/lib/client';
import { listJoin } from '@/lib/menu';

type PantryEntry = { id: string; name: string; on_hand: boolean };
type ReviewRow = { key: string; label: string; name: string; ingredientId: string | null; category: string; checked: boolean };
type ConfirmResult = { items: PantryEntry[]; newly_ready: string[] };

export default function PantryPage() {
  return (
    <Shell icon={<IconBasket />} title="Pantry" subtitle="What's on our shelves">
      {() => <Pantry />}
    </Shell>
  );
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

  useEffect(() => {
    if (!flash) return;
    const t = setTimeout(() => setFlash(''), 3200);
    return () => clearTimeout(t);
  }, [flash]);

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
    setReading(true);
    setPhotoErr('');
    try {
      const fd = new FormData();
      if (photo) fd.append('image', photo.blob, 'receipt.jpg');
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
      {flash && <div className="toast" role="status" key={flash}>{flash}</div>}
      {err && <p className="err" role="alert">{err}</p>}

      {!review && (
        <section aria-label="Add groceries" style={{ marginTop: 6 }}>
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
          {!photo ? (
            <button className="scan-card" onClick={() => fileRef.current?.click()}>
              <span className="ico"><IconCamera size={26} /></span>
              <span><b>Scan receipt</b><span>Snap your grocery receipt and we&apos;ll stock the pantry</span></span>
            </button>
          ) : null}
          {!photo && (
            <button className="btn ghost block" style={{ marginTop: 10 }} onClick={readReceipt} disabled={reading}>
              {reading ? 'Reading…' : 'Try the sample receipt'}
            </button>
          )}
          {photo && (
            <div className="card card-pad">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img className="thumb" style={{ marginTop: 0 }} src={photo.url} alt="Receipt photo preview" />
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                <button className="btn ghost" onClick={() => fileRef.current?.click()} disabled={reading}>Retake</button>
                <button className="btn" onClick={readReceipt} disabled={reading}>{reading ? 'Reading…' : 'Read receipt'}</button>
              </div>
            </div>
          )}
          {photoErr && <p className="err" role="alert">{photoErr}</p>}

          <form onSubmit={addByHand} className="add-row">
            <label htmlFor="hand" className="visually-hidden">Add by hand</label>
            <input id="hand" className="input" type="text" placeholder="Add by hand, e.g. Scallions" maxLength={60} value={handName} onChange={(e) => setHandName(e.target.value)} />
            <button className="btn" type="submit" disabled={!handName.trim()} style={{ boxShadow: 'none' }}>Add</button>
          </form>
        </section>
      )}

      {review && (
        <section aria-labelledby="review-h">
          <div className="section-title">
            <h2 id="review-h">Review groceries</h2>
            <button className="pill" onClick={() => setReview(null)}>Cancel</button>
          </div>
          <p className="muted small" style={{ marginTop: -4 }}>Uncheck anything you didn&apos;t buy. Rename items to match your recipes.</p>
          <div className="card card-pad" style={{ paddingTop: 6, paddingBottom: 6 }}>
            <ul className="review-list">
              {review.map((r) => (
                <li key={r.key}>
                  <input
                    type="checkbox"
                    className="check"
                    aria-label={`Add ${r.name || r.label}`}
                    checked={r.checked}
                    onChange={(e) => updateRow(r.key, { checked: e.target.checked })}
                  />
                  <span>
                    <span className="printed">{r.label || 'ADDED BY YOU'}</span>
                    <input
                      className="input"
                      style={{ minHeight: 42, padding: '8px 12px' }}
                      type="text"
                      aria-label={`Ingredient name for ${r.label || 'new row'}`}
                      placeholder={r.category === 'unclear' ? 'What is this?' : 'Ingredient'}
                      value={r.name}
                      onChange={(e) => updateRow(r.key, { name: e.target.value, ingredientId: null, checked: e.target.value.trim() ? true : r.checked })}
                    />
                  </span>
                </li>
              ))}
            </ul>
          </div>
          <button
            className="pill"
            style={{ marginTop: 12 }}
            onClick={() => setReview([...(review ?? []), { key: `n${Date.now()}`, label: '', name: '', ingredientId: null, category: 'grocery', checked: true }])}
          >
            + Add a row
          </button>
          <div className="review-pad" />
          <div className="review-cta">
            <div className="inner">
              {saveErr && <p className="err" role="alert">{saveErr}</p>}
              <button className="btn block lg" onClick={confirm} disabled={saving || selected.length === 0}>
                {saving ? 'Saving…' : `Add ${selected.length} ingredient${selected.length === 1 ? '' : 's'}`}
              </button>
            </div>
          </div>
        </section>
      )}

      {!items && !err && <p className="muted">Checking the shelves…</p>}
      {items && !review && (
        <>
          <div className="section-title">
            <h2><span style={{ color: 'var(--mint)' }}>●</span> In stock</h2>
            <span className="count">Tap when it runs out</span>
          </div>
          <div className="stock-grid">
            {onHand.map((i) => (
              <button key={i.id} className="stock" disabled={busyId === i.id} onClick={() => setOnHand(i, false)} aria-label={`${i.name}, in stock. Mark out`}>
                <span className="dot">✓</span>{i.name}
              </button>
            ))}
            {onHand.length === 0 && <p className="muted small">The shelves are bare.</p>}
          </div>
          {out.length > 0 && (
            <>
              <div className="section-title">
                <h2><span style={{ color: 'var(--coral)' }}>●</span> Ran out</h2>
                <span className="count">Tap to restock</span>
              </div>
              <div className="stock-grid">
                {out.map((i) => (
                  <button key={i.id} className="stock out" disabled={busyId === i.id} onClick={() => setOnHand(i, true)} aria-label={`${i.name}, out of stock. Mark in stock`}>
                    <span className="dot">+</span>{i.name}
                  </button>
                ))}
              </div>
            </>
          )}
        </>
      )}
    </>
  );
}
