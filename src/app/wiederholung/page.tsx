'use client';
import { useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '@/lib/db';
import { reviewMerksatz } from '@/lib/merksaetze';
import { useT } from '@/lib/i18n';
import { Empty, PageHeader } from '@/components/ui';
import type { Merksatz } from '@/lib/types';
import { clozeMask, diffWords } from '@/lib/review';

type Modus = 'karte' | 'luecke' | 'diktat';

export default function Wiederholung() {
  const t = useT();
  const [modus, setModus] = useState<Modus>('karte');
  const [alle, setAlle] = useState(false);
  const [idx, setIdx] = useState(0);
  const [session] = useState(() => Date.now());
  const all = useLiveQuery(() => db.merksaetze.toArray(), []) ?? [];
  // Warteschlange zum Sitzungsbeginn einfrieren, damit bewertete Karten nicht sofort verschwinden
  const queue = useMemo(() => (alle ? [...all].sort(() => Math.random() - 0.5) : all.filter((m) => m.nextReview <= session).sort((a, b) => a.nextReview - b.nextReview)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [alle, all.length, session]);
  const m = queue[idx];

  return (
    <div className="pb-16">
      <PageHeader title={t.wiederholung} sub={`${queue.length} Karten in dieser Runde`}
        actions={<>
          <div className="seg">
            {([['karte', 'Karteikarte'], ['luecke', 'Lückentext'], ['diktat', 'Diktat']] as [Modus, string][]).map(([k, l]) => <button key={k} aria-pressed={modus === k} onClick={() => setModus(k)}>{l}</button>)}
          </div>
          <label className="flex items-center gap-1 text-sm text-muted"><input type="checkbox" checked={alle} onChange={(e) => { setAlle(e.target.checked); setIdx(0); }} /> alle üben</label>
        </>} />
      <div className="mx-auto max-w-3xl px-6">
        {!m ? <Empty>{queue.length ? 'Runde abgeschlossen. 🎉' : 'Keine fälligen Merksätze.'}</Empty> : (
          <>
            <div className="mb-3 text-xs text-muted">{idx + 1} / {queue.length}</div>
            {modus === 'karte' && <Karte key={m.id + modus} m={m} onGrade={async (g) => { await reviewMerksatz(m, g); setIdx(idx + 1); }} />}
            {modus === 'luecke' && <Luecke key={m.id + modus} m={m} onGrade={async (g) => { await reviewMerksatz(m, g); setIdx(idx + 1); }} />}
            {modus === 'diktat' && <Diktat key={m.id + modus} m={m} onGrade={async (g) => { await reviewMerksatz(m, g); setIdx(idx + 1); }} />}
          </>
        )}
      </div>
    </div>
  );
}

function Grades({ onGrade }: { onGrade: (g: number) => void }) {
  return (
    <div className="mt-6 flex flex-wrap justify-center gap-2">
      {[[1, 'Nochmal'], [3, 'Schwer'], [4, 'Gut'], [5, 'Leicht']].map(([g, l]) => <button key={g} className="btn min-w-[90px] justify-center" onClick={() => onGrade(g as number)}>{l}</button>)}
    </div>
  );
}

function Front({ m }: { m: Merksatz }) {
  return (
    <div className="text-center">
      <div className="text-xs uppercase tracking-wide text-muted">{m.kind === 'definition' ? 'Definition' : 'Meinungsstreit'} · {m.norms.join(', ')}</div>
      <div className="mt-2 font-serif text-[26px] font-semibold">{m.concept}</div>
      {m.zh && <div className="mt-2 text-sm text-muted">{m.zh}</div>}
    </div>
  );
}

function Karte({ m, onGrade }: { m: Merksatz; onGrade: (g: number) => void }) {
  const [flip, setFlip] = useState(false);
  return (
    <div>
      <button className="block min-h-[260px] w-full rounded-xl border border-line bg-panel/30 p-8" onClick={() => setFlip(!flip)} data-testid="flashcard">
        {!flip ? <Front m={m} /> : <p className="font-serif text-[21px] leading-relaxed">{m.sentenceDe}</p>}
        {!flip && <div className="mt-8 text-xs text-muted">Tippen zum Umdrehen</div>}
      </button>
      {flip && <Grades onGrade={onGrade} />}
    </div>
  );
}

/** Schlüsselwörter: lange Wörter und Substantive, ca. jedes dritte Inhaltswort */

function Luecke({ m, onGrade }: { m: Merksatz; onGrade: (g: number) => void }) {
  const words = m.sentenceDe.split(/(\s+)/);
  const mask = clozeMask(m.sentenceDe);
  const [shown, setShown] = useState<Set<number>>(new Set());
  const allShown = mask.every((x, i) => !x || shown.has(i));
  return (
    <div>
      <Front m={m} />
      <p className="mt-8 font-serif text-[21px] leading-[2]">
        {words.map((w, i) => mask[i] && !shown.has(i)
          ? <button key={i} className="mx-0.5 inline-block min-w-[3em] rounded bg-panel px-1 text-transparent hover:bg-line" style={{ width: `${w.length * 0.55}em` }} onClick={() => setShown(new Set(shown).add(i))}>{w}</button>
          : <span key={i} className={mask[i] ? 'rounded bg-accent/10 text-accent' : ''}>{w}</span>)}
      </p>
      {!allShown && <button className="btn-ghost mt-4" onClick={() => setShown(new Set(mask.map((_, i) => i)))}>Alle aufdecken</button>}
      {allShown && <Grades onGrade={onGrade} />}
    </div>
  );
}

/** Wortweiser Vergleich (LCS) für das Diktat */

function Diktat({ m, onGrade }: { m: Merksatz; onGrade: (g: number) => void }) {
  const [input, setInput] = useState('');
  const [res, setRes] = useState<ReturnType<typeof diffWords> | null>(null);
  return (
    <div>
      <Front m={m} />
      <textarea className="input mt-6 font-serif text-[18px]" rows={4} value={input} onChange={(e) => setInput(e.target.value)} placeholder="Merksatz auf Deutsch aufschreiben …" autoCapitalize="sentences" spellCheck={false} />
      {!res && <button className="btn btn-primary mt-3" onClick={() => setRes(diffWords(m.sentenceDe, input))}>Prüfen</button>}
      {res && (
        <div className="mt-4">
          <div className="text-sm text-muted">Übereinstimmung: {Math.round(res.score * 100)} %</div>
          <p className="mt-2 font-serif text-[18px] leading-relaxed">
            {res.out.map((x, i) => <span key={i} className={x.t === 'ok' ? '' : x.t === 'fehlt' ? 'rounded bg-warn/15 text-warn' : 'text-red-600 line-through'}>{x.w} </span>)}
          </p>
          <p className="mt-2 text-xs text-muted">gelb = fehlt · rot durchgestrichen = zu viel/falsch</p>
          <Grades onGrade={onGrade} />
        </div>
      )}
    </div>
  );
}
