'use client';
import { Suspense, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { useLiveQuery } from 'dexie-react-hooks';
import { db, uid } from '@/lib/db';
import { decideProposal } from '@/lib/merksaetze';
import { conceptKey } from '@/lib/concept';
import { useT } from '@/lib/i18n';
import { Empty, PageHeader, fmtDate } from '@/components/ui';
import { Markdown } from '@/components/Markdown';
import { AddMerksatzDialog } from '@/components/reader/Dialogs';
import type { Merksatz, MerksatzProposal, MerksatzSource } from '@/lib/types';

export default function Page() { return <Suspense><MerksaetzePage /></Suspense>; }

const srcLabel = (s: MerksatzSource) => `${s.kind === 'case' ? 'Fall' : s.kind === 'lecture' ? 'Vorlesung' : 'manuell'}: ${s.title}${s.page ? ` (${typeof s.page === 'number' ? `S. ${s.page}` : s.page})` : ''}`;
const srcHref = (s: MerksatzSource) => s.refId ? `/${s.kind === 'case' ? 'fall' : 'vorlesung'}?id=${s.refId}` : undefined;

function MerksaetzePage() {
  const t = useT();
  const params = useSearchParams();
  const [tab, setTab] = useState<'bib' | 'pruefen'>(params.get('tab') === 'pruefen' ? 'pruefen' : 'bib');
  const [q, setQ] = useState('');
  const [area, setArea] = useState('');
  const [adding, setAdding] = useState(false);
  const list = useLiveQuery(() => db.merksaetze.toArray(), []) ?? [];
  const proposals = useLiveQuery(() => db.proposals.orderBy('createdAt').toArray(), []) ?? [];
  const areas = Array.from(new Set(list.map((m) => m.area).filter(Boolean))).sort();
  const filtered = list
    .filter((m) => (!area || m.area === area) && (!q || `${m.concept} ${m.sentenceDe} ${m.zh} ${m.norms.join(' ')}`.toLowerCase().includes(q.toLowerCase())))
    .sort((a, b) => a.concept.localeCompare(b.concept, 'de'));

  return (
    <div className="pb-16">
      <PageHeader title={t.merksaetze} sub="Nur Definitionen und Standardformulierungen von Meinungen · 只收录定义与学说观点标准表述"
        actions={<>
          <div className="seg">
            <button aria-pressed={tab === 'bib'} onClick={() => setTab('bib')}>{t.bibliothek} ({list.length})</button>
            <button aria-pressed={tab === 'pruefen'} onClick={() => setTab('pruefen')} data-testid="tab-pruefen">{t.zuPruefen} ({proposals.length})</button>
          </div>
          <button className="btn" onClick={() => setAdding(true)}>+ manuell</button>
        </>} />
      <div className="px-6 lg:px-10">
        {tab === 'bib' && (<>
          <div className="mb-4 flex flex-wrap gap-2">
            <input className="input max-w-sm" placeholder="Begriff, Satz, § …" value={q} onChange={(e) => setQ(e.target.value)} />
            <select className="input w-auto" value={area} onChange={(e) => setArea(e.target.value)}>
              <option value="">Alle Rechtsgebiete</option>
              {areas.map((a) => <option key={a}>{a}</option>)}
            </select>
          </div>
          {!filtered.length && <Empty>{t.keineDaten}</Empty>}
          {filtered.map((m) => <MerksatzCard key={m.id} m={m} />)}
        </>)}
        {tab === 'pruefen' && (<>
          {!proposals.length && <Empty>Keine offenen Vorschläge.</Empty>}
          {proposals.map((p) => <ProposalCard key={p.id} p={p} existing={list.find((m) => m.id === p.matchId)} />)}
          {proposals.length > 1 && proposals.every((p) => !p.matchId) && (
            <button className="btn mt-4" onClick={async () => { for (const p of proposals) await decideProposal(p, { action: 'neu' }); }}>Alle neuen Begriffe übernehmen</button>
          )}
        </>)}
      </div>
      {adding && <AddMerksatzDialog text="" area="" source={{ kind: 'manuell', title: 'manuell' }} onClose={() => { setAdding(false); setTab('pruefen'); }} />}
    </div>
  );
}

function MerksatzCard({ m }: { m: Merksatz }) {
  const [edit, setEdit] = useState(false);
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState(m);
  return (
    <article id={m.id} className="border-b border-line py-4" data-testid="merksatz">
      <div className="flex flex-wrap items-baseline gap-2 text-xs text-muted">
        <span className="chip bg-panel">{m.kind === 'definition' ? 'Definition' : 'Meinungsstreit'}</span>
        {m.area && <span>{m.area}</span>}{m.norms.length > 0 && <span>· {m.norms.join(', ')}</span>}
        <span>· Beherrschung {'●'.repeat(m.mastery)}{'○'.repeat(5 - m.mastery)}</span>
        <span>· nächste Wiederholung {fmtDate(m.nextReview)}</span>
      </div>
      {!edit ? (<>
        <h3 className="mt-1 text-[16px] font-semibold">{m.concept}</h3>
        <p className="mt-1 font-serif text-[18px] leading-relaxed">{m.sentenceDe}</p>
        {m.zh && <p className="mt-1 text-sm text-muted">{m.zh}</p>}
        <div className="mt-2 flex flex-wrap gap-2 text-xs">
          <button className="btn-ghost" onClick={() => setOpen(!open)}>{open ? '▾' : '▸'} Quellen, Varianten ({m.variants.length}), Begründung</button>
          <button className="btn-ghost" onClick={() => { setDraft(m); setEdit(true); }}>Bearbeiten</button>
          <button className="btn-ghost" onClick={async () => { if (confirm(`„${m.concept}“ löschen?`)) await db.merksaetze.delete(m.id); }}>Löschen</button>
        </div>
        {open && (
          <div className="mt-2 space-y-2 rounded-md bg-panel/50 p-3 text-sm">
            <div><b>Quellen:</b> {m.sources.map((s, i) => { const h = srcHref(s); return <span key={i}>{i > 0 && '; '}{h ? <a href={h} className="underline decoration-line">{srcLabel(s)}</a> : srcLabel(s)}</span>; })}</div>
            {m.reasoning && <div><b>取舍理由：</b>{m.reasoning}</div>}
            {m.variants.length > 0 && (
              <div><b>曾见变体：</b>
                <ul className="mt-1 space-y-2">
                  {m.variants.map((v) => (
                    <li key={v.id} className="border-l-2 border-line pl-2">
                      <div className="font-serif">{v.sentenceDe}</div>
                      <div className="text-xs text-muted">{srcLabel(v.source)} ·{' '}
                        <button className="underline" onClick={async () => {
                          await db.merksaetze.update(m.id, {
                            sentenceDe: v.sentenceDe,
                            variants: [...m.variants.filter((x) => x.id !== v.id), { id: uid(), sentenceDe: m.sentenceDe, source: m.sources[0] ?? { kind: 'manuell', title: '–' }, addedAt: Date.now() }],
                            reasoning: `${m.reasoning ? m.reasoning + ' / ' : ''}vom Nutzer manuell als Hauptversion gewählt`, updatedAt: Date.now(),
                          });
                        }}>als Hauptversion verwenden</button>
                      </div>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        )}
      </>) : (
        <div className="mt-2 space-y-2">
          <input className="input" value={draft.concept} onChange={(e) => setDraft({ ...draft, concept: e.target.value })} />
          <textarea className="input font-serif" rows={3} value={draft.sentenceDe} onChange={(e) => setDraft({ ...draft, sentenceDe: e.target.value })} />
          <textarea className="input" rows={2} value={draft.zh} onChange={(e) => setDraft({ ...draft, zh: e.target.value })} placeholder="中文解释" />
          <div className="flex gap-2">
            <input className="input" value={draft.norms.join(', ')} onChange={(e) => setDraft({ ...draft, norms: e.target.value.split(',').map((x) => x.trim()).filter(Boolean) })} placeholder="§ … BGB" />
            <input className="input" value={draft.area} onChange={(e) => setDraft({ ...draft, area: e.target.value })} placeholder="Rechtsgebiet" />
          </div>
          <div className="flex gap-2">
            <button className="btn btn-primary" onClick={async () => { await db.merksaetze.put({ ...draft, conceptKey: conceptKey(draft.concept), updatedAt: Date.now() }); setEdit(false); }}>Speichern</button>
            <button className="btn" onClick={() => setEdit(false)}>Abbrechen</button>
          </div>
        </div>
      )}
    </article>
  );
}

function ProposalCard({ p, existing }: { p: MerksatzProposal; existing?: Merksatz }) {
  const [text, setText] = useState(p.candidate.sentenceDe);
  const [editing, setEditing] = useState(false);
  const c = p.candidate;
  const modified = text !== c.sentenceDe ? { sentenceDe: text } : {};
  return (
    <article className="mb-6 rounded-lg border border-line p-4" data-testid="proposal">
      <div className="mb-2 flex flex-wrap items-center gap-2 text-xs text-muted">
        <span className="chip bg-panel">{c.kind === 'definition' ? 'Definition' : 'Meinungsstreit'}</span>
        <b className="text-sm text-ink">{c.concept}</b>
        <span>{srcLabel(c.source)}</span>
        {p.demo && <span className="chip bg-warn/12 text-warn">Demo-Vergleich</span>}
        <span className={`chip ${p.recommendation === 'neu' ? 'bg-emerald-600/10 text-emerald-700' : 'bg-accent/12 text-accent'}`}>
          {p.recommendation === 'neu' ? 'Neuer Begriff' : p.recommendation === 'kandidat' ? 'Empfehlung: neue Formulierung als Hauptversion' : 'Empfehlung: bestehende Hauptversion behalten'}
        </span>
      </div>
      <div className={`grid gap-4 ${existing ? 'md:grid-cols-2' : ''}`}>
        <div>
          <div className="mb-1 text-xs font-semibold text-muted">Neu</div>
          {editing ? <textarea className="input font-serif" rows={4} value={text} onChange={(e) => setText(e.target.value)} /> : <p className="font-serif text-[17px] leading-relaxed">{text}</p>}
          {c.zh && <p className="mt-1 text-sm text-muted">{c.zh}</p>}
          {c.norms.length > 0 && <p className="mt-1 text-xs text-muted">{c.norms.join(', ')}</p>}
        </div>
        {existing && (
          <div>
            <div className="mb-1 text-xs font-semibold text-muted">Bestehende Hauptversion · {existing.concept}</div>
            <p className="font-serif text-[17px] leading-relaxed">{existing.sentenceDe}</p>
            {existing.variants.length > 0 && <p className="mt-1 text-xs text-muted">+ {existing.variants.length} Variante(n)</p>}
          </div>
        )}
      </div>
      {(p.comparison || p.reasoning) && (
        <div className="mt-3 rounded-md bg-panel/60 p-3 text-sm">
          {p.comparison && <Markdown text={p.comparison} />}
          {p.reasoning && <p className="mt-1"><b>取舍理由：</b>{p.reasoning}</p>}
        </div>
      )}
      <div className="mt-3 flex flex-wrap gap-2">
        {!existing && <button className="btn btn-primary" onClick={() => decideProposal(p, { action: 'neu', ...modified })}>Übernehmen</button>}
        {existing && <>
          <button className={`btn ${p.recommendation === 'kandidat' ? 'btn-primary' : ''}`} onClick={() => decideProposal(p, { action: 'kandidat-als-haupt', ...modified })}>Neue als Hauptversion (alte → Variante)</button>
          <button className={`btn ${p.recommendation === 'bestehend' ? 'btn-primary' : ''}`} onClick={() => decideProposal(p, { action: 'bestehend-behalten' })}>Bestehende behalten (neue → Variante)</button>
          <button className="btn" onClick={() => decideProposal(p, { action: 'neu', ...modified })}>Doch eigener Begriff</button>
        </>}
        <button className="btn" onClick={() => setEditing(!editing)}>{editing ? 'Fertig' : 'Umschreiben'}</button>
        <button className="btn-ghost" onClick={() => decideProposal(p, { action: 'verwerfen' })}>Verwerfen</button>
      </div>
    </article>
  );
}
