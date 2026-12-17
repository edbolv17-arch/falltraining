'use client';
import { useState } from 'react';
import { db, uid } from '@/lib/db';
import { proposeMerksatz } from '@/lib/merksaetze';
import type { MerksatzSource } from '@/lib/types';

export function Modal({ title, onClose, children }: { title: string; onClose: () => void; children: React.ReactNode }) {
  return (
    <div className="no-print fixed inset-0 z-50 flex items-center justify-center bg-black/25 p-4" onClick={onClose}>
      <div className="w-full max-w-lg rounded-xl border border-line bg-paper p-5 shadow-2xl" onClick={(e) => e.stopPropagation()} role="dialog" aria-label={title}>
        <h2 className="mb-3 text-base font-semibold">{title}</h2>
        {children}
      </div>
    </div>
  );
}

export function AddMerksatzDialog({ text, source, area, onClose }: { text: string; source: MerksatzSource; area: string; onClose: (msg?: string) => void }) {
  const [concept, setConcept] = useState('');
  const [kind, setKind] = useState<'definition' | 'meinung'>('definition');
  const [sentence, setSentence] = useState(text);
  const [zh, setZh] = useState('');
  const [busy, setBusy] = useState(false);
  return (
    <Modal title="Zum Merksatz-Katalog hinzufügen · 加入背诵库" onClose={() => onClose()}>
      <p className="mb-3 text-xs text-muted">Nur Definitionen und Standardformulierungen von Meinungen. Der Eintrag wird mit vorhandenen Einträgen desselben Begriffs verglichen und erscheint unter „Merksätze → Zu prüfen“.</p>
      <label className="mb-2 block text-sm">Begriff (Deutsch)<input className="input mt-1" value={concept} onChange={(e) => setConcept(e.target.value)} placeholder="z.B. Besitz" autoFocus /></label>
      <div className="seg mb-2">
        <button aria-pressed={kind === 'definition'} onClick={() => setKind('definition')}>Definition</button>
        <button aria-pressed={kind === 'meinung'} onClick={() => setKind('meinung')}>Meinungsstreit</button>
      </div>
      <label className="mb-2 block text-sm">Merksatz<textarea className="input mt-1 font-serif" rows={4} value={sentence} onChange={(e) => setSentence(e.target.value)} /></label>
      <label className="mb-4 block text-sm">中文解释（可选）<textarea className="input mt-1" rows={2} value={zh} onChange={(e) => setZh(e.target.value)} /></label>
      <div className="flex justify-end gap-2">
        <button className="btn" onClick={() => onClose()}>Abbrechen</button>
        <button className="btn btn-primary" disabled={!concept.trim() || !sentence.trim() || busy} onClick={async () => {
          setBusy(true);
          const norms = Array.from(new Set(sentence.match(/(?:§§?|Art\.)\s?\d+[a-z]?(?:\s[IVX]+)?(?:\sS\.\s?\d)?\s(?:BGB|ZPO|StGB|GG|HGB|VwVfG|StPO)/g) || []));
          const r = await proposeMerksatz({ kind, concept: concept.trim(), sentenceDe: sentence.trim(), zh, norms, area, source });
          onClose(r === 'duplicate' ? 'Bereits vorhanden – Quelle ergänzt.' : 'Zur Prüfung vorgemerkt (Merksätze → Zu prüfen).');
        }}>{busy ? 'Vergleiche …' : 'Hinzufügen'}</button>
      </div>
    </Modal>
  );
}

export function NoteDialog({ quote, targetType, targetId, anchorId, onClose }: { quote: string; targetType: 'case' | 'lecture'; targetId: string; anchorId: string; onClose: () => void }) {
  const [note, setNote] = useState('');
  return (
    <Modal title="Anmerkung · 批注" onClose={onClose}>
      <blockquote className="mb-3 border-l-2 border-line pl-2 font-serif text-sm text-muted">{quote.slice(0, 400)}</blockquote>
      <textarea className="input mb-4" rows={4} value={note} onChange={(e) => setNote(e.target.value)} autoFocus placeholder="Notiz …" />
      <div className="flex justify-end gap-2">
        <button className="btn" onClick={onClose}>Abbrechen</button>
        <button className="btn btn-primary" onClick={async () => {
          await db.annotations.add({ id: uid(), targetType, targetId, anchorId, quote, note, createdAt: Date.now() });
          onClose();
        }}>Speichern</button>
      </div>
    </Modal>
  );
}

export function Toast({ msg }: { msg: string | null }) {
  if (!msg) return null;
  return <div className="no-print fixed bottom-6 left-1/2 z-50 -translate-x-1/2 rounded-lg bg-ink px-4 py-2 text-sm text-paper shadow-lg">{msg}</div>;
}
