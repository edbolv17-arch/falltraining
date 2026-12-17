'use client';
import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { callTask } from '@/lib/api';
import { search } from '@/lib/search';
import { Markdown } from '../Markdown';
import { Icon } from '../icons';

export type AiRequest =
  | { kind: 'ai'; aktion: string; label: string; auswahl: string; kontext: string }
  | { kind: 'faelle'; auswahl: string };

interface Entry { id: number; title: string; auswahl: string; status: 'loading' | 'done' | 'error'; text?: string; demo?: boolean; links?: { href: string; title: string; snippet: string }[] }

let seq = 0;

/** Seitenleiste/Overlay für KI-Fragen – blockiert die Leseposition nicht */
export function AiPanel({ request, onClose, contextText }: { request: AiRequest | null; onClose: () => void; contextText: string }) {
  const [entries, setEntries] = useState<Entry[]>([]);
  const [frage, setFrage] = useState('');
  const lastReq = useRef<AiRequest | null>(null);
  const body = useRef<HTMLDivElement>(null);

  async function run(r: AiRequest | { kind: 'frage'; frage: string }) {
    const id = ++seq;
    if (r.kind === 'faelle') {
      setEntries((e) => [...e, { id, title: 'Verwandte Fälle · 相关案例', auswahl: r.auswahl, status: 'loading' }]);
      const res = await search(r.auswahl.split(/\s+/).slice(0, 6).join(' '), 15);
      const filtered = res.filter((x) => x.kind === 'gutachten' || x.kind === 'fall' || x.kind === 'sachverhalt');
      setEntries((e) => e.map((x) => x.id === id ? { ...x, status: 'done', links: filtered.map((f) => ({ href: f.href, title: f.title, snippet: f.snippet })) } : x));
      return;
    }
    const isFrage = r.kind === 'frage';
    setEntries((e) => [...e, { id, title: isFrage ? r.frage : r.label, auswahl: isFrage ? '' : r.auswahl, status: 'loading' }]);
    try {
      const res = await callTask<{ antwort: string }>({
        task: 'auswahl', aktion: isFrage ? 'frage' : r.aktion, auswahl: isFrage ? (lastReq.current?.auswahl ?? '') : r.auswahl,
        kontext: isFrage ? contextText.slice(0, 6000) : r.kontext, frage: isFrage ? r.frage : undefined,
      });
      setEntries((e) => e.map((x) => x.id === id ? { ...x, status: 'done', text: res.data.antwort, demo: res.demo } : x));
    } catch (err) {
      setEntries((e) => e.map((x) => x.id === id ? { ...x, status: 'error', text: (err as Error).message } : x));
    }
  }

  useEffect(() => {
    if (!request) return;
    lastReq.current = request;
    void run(request);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [request]);
  useEffect(() => { body.current?.scrollTo({ top: body.current.scrollHeight, behavior: 'smooth' }); }, [entries.length]);

  return (
    <aside className="no-print fixed inset-x-0 bottom-0 z-40 flex max-h-[60dvh] flex-col border-t border-line bg-paper shadow-2xl md:inset-y-0 md:left-auto md:right-0 md:max-h-none md:w-[400px] md:border-l md:border-t-0" data-testid="ai-panel">
      <div className="flex items-center justify-between border-b border-line px-4 py-2.5">
        <span className="text-sm font-semibold">Fragen & Erklärungen</span>
        <button className="btn-ghost" onClick={onClose} aria-label="Schließen"><Icon name="x" /></button>
      </div>
      <div ref={body} className="flex-1 space-y-5 overflow-y-auto px-4 py-4 text-[14px] leading-relaxed">
        {entries.map((e) => (
          <div key={e.id}>
            <div className="text-xs font-semibold uppercase tracking-wide text-muted">{e.title}</div>
            {e.auswahl && <div className="mt-1 border-l-2 border-line pl-2 font-serif text-[13px] text-muted">{e.auswahl.slice(0, 300)}{e.auswahl.length > 300 ? '…' : ''}</div>}
            {e.status === 'loading' && <div className="mt-2 animate-pulse text-muted">…</div>}
            {e.status === 'error' && <div className="mt-2 text-red-600">{e.text} <button className="underline" onClick={() => lastReq.current && run(lastReq.current)}>Erneut</button></div>}
            {e.text && e.status === 'done' && <div className="mt-2">{e.demo && <span className="chip mb-1 bg-warn/12 text-warn">Demo</span>}<Markdown text={e.text} /></div>}
            {e.links && (e.links.length ? e.links.map((l) => <Link key={l.href} href={l.href} className="mt-2 block rounded border border-line p-2 hover:bg-panel"><div className="text-sm font-medium">{l.title}</div><div className="text-xs text-muted">{l.snippet}</div></Link>) : <div className="mt-2 text-muted">Keine Treffer.</div>)}
          </div>
        ))}
      </div>
      <form className="flex gap-2 border-t border-line p-3" onSubmit={(e) => { e.preventDefault(); if (frage.trim()) { void run({ kind: 'frage', frage: frage.trim() }); setFrage(''); } }}>
        <input className="input" placeholder="Frage stellen · 提问" value={frage} onChange={(e) => setFrage(e.target.value)} />
        <button className="btn">→</button>
      </form>
    </aside>
  );
}
