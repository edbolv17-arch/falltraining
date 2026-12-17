'use client';
import { Suspense, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useLiveQuery } from 'dexie-react-hooks';
import { db, updateSettings } from '@/lib/db';
import { useApp } from '@/components/AppShell';
import { useT } from '@/lib/i18n';
import { isRunning, pipelineEvents, retryLectureSection, retryLectureStep } from '@/lib/pipeline';
import { download, lectureToMarkdown, safeFileName } from '@/lib/export';
import { Collapsible, ModeSwitch, TypographyMenu, useReadingPosition } from '@/components/reader/ReaderControls';
import { SelectionMenu, type SelectionAction, type SelectionInfo } from '@/components/reader/SelectionMenu';
import { AiPanel, type AiRequest } from '@/components/reader/AiPanel';
import { AddMerksatzDialog, NoteDialog, Toast } from '@/components/reader/Dialogs';
import { Paragraphs } from '@/components/Markdown';
import { Icon } from '@/components/icons';
import { LECTURE_MARK, StatusChip } from '@/components/ui';
import type { LectureRecord } from '@/lib/types';

export default function Page() { return <Suspense><LectureReader /></Suspense>; }
type Tab = 'ueberblick' | 'vertiefung' | 'klausur' | 'fallbezug' | 'wiederholung';

function LectureReader() {
  const params = useSearchParams();
  const router = useRouter();
  const id = params.get('id') ?? '';
  const t = useT();
  const { settings } = useApp();
  const l = useLiveQuery(() => db.lectures.get(id), [id]);
  const annotations = useLiveQuery(() => db.annotations.where('targetId').equals(id).toArray(), [id]) ?? [];
  const [tab, setTabState] = useState<Tab>((params.get('tab') as Tab) || 'ueberblick');
  const [overrides, setOverrides] = useState<Record<string, boolean>>({});
  const [aiReq, setAiReq] = useState<AiRequest | null>(null);
  const [aiOpen, setAiOpen] = useState(false);
  const [dialog, setDialog] = useState<{ type: 'merksatz' | 'notiz'; sel: SelectionInfo } | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [, force] = useState(0);
  useEffect(() => pipelineEvents.subscribe(() => force((n) => n + 1)) as () => void, []);
  const mode = settings.readingMode === 'vergleich' ? 'lern' : settings.readingMode;
  const hide = settings.hideChinese;
  const { capture } = useReadingPosition({ targetType: 'lecture', targetId: id, tab, deps: [mode, hide, tab], ready: !!l });
  const setOverride = (k: string, v: boolean) => { capture(); setOverrides((o) => ({ ...o, [k]: v })); };
  const setTab = (x: Tab) => { setTabState(x); router.replace(`/vorlesung?id=${id}&tab=${x}`, { scroll: false }); };

  if (l === undefined) return <div className="p-10 text-muted">…</div>;
  if (!l) return <div className="p-10">Nicht gefunden. <Link className="underline" href="/vorlesungen">Zurück</Link></div>;

  function onSelection(a: SelectionAction, s: SelectionInfo) {
    if (a === 'merksatz' || a === 'notiz') { setDialog({ type: a, sel: s }); return; }
    setAiOpen(true);
    if (a === 'faelle') setAiReq({ kind: 'faelle', auswahl: s.text });
    else setAiReq({ kind: 'ai', aktion: a, label: a, auswahl: s.text, kontext: s.context });
  }
  const zhBlock = (key: string, text: string) => mode !== 'deutsch' && text ? (
    <Collapsible id={key} label="中文" defaultOpen={!hide} overrides={overrides} setOverride={setOverride} className="mt-1"><Paragraphs text={text} /></Collapsible>
  ) : null;

  return (
    <div className="pb-32">
      <div className="px-6 pl-16 pt-6 lg:px-10 lg:pt-8">
        <div className="text-xs text-muted"><Link href="/vorlesungen" className="hover:underline">{t.vorlesungen}</Link></div>
        <h1 className="mt-1 font-serif text-[26px] font-semibold leading-tight">{l.title}</h1>
        {l.demo && <span className="chip mt-2 bg-warn/15 text-warn">Demo – keine KI-Analyse ({l.demoParts?.join(', ')})</span>}
        <div className="mt-2 flex flex-wrap gap-3 text-xs text-muted">
          <span>📄 Originaltext (Professor)</span><span>✍️ KI-ausformuliert</span><span>➕ KI-ergänzt</span>
        </div>
      </div>
      <div className="no-print sticky top-0 z-20 mt-4 flex flex-wrap items-center gap-2 border-b border-line bg-paper/95 py-2 pl-16 pr-6 backdrop-blur lg:px-10">
        <div className="seg">
          {([['ueberblick', 'Überblick'], ['vertiefung', 'Vertiefung'], ['klausur', 'Klausurrelevanz'], ['fallbezug', 'Fallbezug'], ['wiederholung', 'Wiederholung']] as [Tab, string][]).map(([k, lb]) =>
            <button key={k} aria-pressed={tab === k} onClick={() => setTab(k)}>{lb}</button>)}
        </div>
        <div className="flex-1" />
        <ModeSwitch mode={mode} onChange={(m) => { capture(); setOverrides({}); updateSettings({ readingMode: m }); }} allowVergleich={false} />
        <button className="btn" onClick={() => { capture(); setOverrides({}); updateSettings({ hideChinese: !hide }); }}>{hide ? t.chineseAn : t.chineseAus}</button>
        <TypographyMenu s={settings} />
        <button className="btn" onClick={() => download(`${safeFileName(l.title)}_Vorlesung.md`, lectureToMarkdown(l))}><Icon name="download" size={16} />.md</button>
        <button className="btn" onClick={() => window.print()}>PDF</button>
        <button className="btn-ghost" onClick={() => { setAiOpen(true); setAiReq(null); }}>KI ?</button>
      </div>

      <LecturePipeline l={l} />

      <div id="reader" className={`reader ${settings.fontFamily === 'sans' ? 'sans' : ''} mx-auto px-6 pt-6 lg:px-10`}>
        {tab === 'ueberblick' && (
          l.overview ? (
            <div className="space-y-4" data-anchor="ov">
              <p><b>Rechtsgebiet:</b> {l.overview.gebiet}</p>
              <p><b>Kernthemen:</b> {l.overview.kernthemen.join(' · ')}</p>
              <ol className="space-y-3">
                {l.overview.struktur.map((s, i) => (
                  <li key={i} data-anchor={`st-${i}`}>
                    <button className="text-left font-semibold hover:underline" onClick={() => { setTab('vertiefung'); setTimeout(() => document.getElementById(l.sections[i]?.id ?? '')?.scrollIntoView(), 100); }}>{i + 1}. {s.title}</button>
                    <span className="meta ml-2 text-muted">📄 S. {s.pages.join(', ')}</span>
                    {mode !== 'deutsch' && !hide && <div className="meta text-muted">{s.beschreibung}</div>}
                  </li>
                ))}
              </ol>
              {mode !== 'deutsch' && !hide && l.overview.zusammenhang && <div className="meta rounded-md bg-panel/60 p-3">{l.overview.zusammenhang}</div>}
            </div>
          ) : <p className="meta text-muted">Überblick wird erstellt …</p>
        )}

        {tab === 'vertiefung' && l.sections.map((s) => (
          <section key={s.id} id={s.id} className="mb-10">
            <h2 className="mb-3 mt-6 text-[1.15em]">{s.title} <span className="meta font-normal text-muted">S. {s.pages.join(', ')}</span></h2>
            {s.status !== 'done' && <p className="meta text-muted">{s.status === 'error' ? `Fehler: ${s.error}` : 'wird erzeugt …'}</p>}
            {s.blocks.map((b) => (
              <div key={b.id} data-anchor={b.id} id={b.id} className="mb-5">
                <h3 className="mb-1 text-[1em] font-semibold" data-pos={`${b.id}:h`}>
                  <span title={b.mark}>{LECTURE_MARK[b.mark]}</span> {b.kind && <span className="meta mr-1 font-normal text-muted">{b.kind}:</span>}{b.heading}
                  {b.pages.length > 0 && <span className="meta ml-2 font-normal text-muted">S. {b.pages.join(', ')}</span>}
                </h3>
                <Paragraphs text={b.de} className="de" posId={b.id} />
                {zhBlock(`zh-${b.id}`, b.zh)}
                {mode !== 'deutsch' && annotations.filter((a) => a.anchorId === b.id).map((a) => <div key={a.id} className="meta mt-1 border-l-2 border-accent/60 bg-accent/5 px-2 py-1">„{a.quote.slice(0, 60)}“ {a.note}</div>)}
              </div>
            ))}
          </section>
        ))}

        {tab === 'klausur' && (
          <div className="space-y-8">
            {!l.klausur.length && <p className="meta text-muted">{l.steps.klausur === 'done' ? 'Keine Einträge.' : 'Wird erstellt …'}</p>}
            {l.klausur.map((k, i) => (
              <div key={i} data-anchor={`k-${i}`}>
                <h3 className="text-[1.05em] font-semibold">{k.thema} {k.pages?.length ? <span className="meta font-normal text-muted">S. {k.pages.join(', ')}</span> : null}</h3>
                <dl className="meta mt-2 grid grid-cols-[auto,1fr] gap-x-4 gap-y-1.5">
                  <dt className="font-semibold">Schema</dt><dd>{k.schema}</dd>
                  <dt className="font-semibold">Wann prüfen</dt><dd>{k.wann}</dd>
                  <dt className="font-semibold">Einleitung</dt><dd className="font-serif" style={{ fontSize: '1.15em' }}>{k.einleitung}</dd>
                  <dt className="font-semibold">Subsumtion</dt><dd>{k.subsumtion}</dd>
                  <dt className="font-semibold">Häufige Fehler</dt><dd><ul className="list-disc pl-4">{k.fehler.map((f, j) => <li key={j}>{f}</li>)}</ul></dd>
                  <dt className="font-semibold">Verwechslung</dt><dd>{k.verwechslung.join(' · ')}</dd>
                </dl>
              </div>
            ))}
          </div>
        )}

        {tab === 'fallbezug' && (
          <div className="space-y-8">
            {!l.fallbezug.length && <p className="meta text-muted">{l.steps.klausur === 'done' ? 'Keine Einträge.' : 'Wird erstellt …'}</p>}
            {l.fallbezug.map((f, i) => (
              <div key={i} data-anchor={`f-${i}`}>
                <h3 className="font-semibold">{f.thema} {f.miniFall && <span className="chip ml-1 bg-warn/15 text-warn">自拟 Mini-Fall</span>}</h3>
                {f.caseId && <Link href={`/fall?id=${f.caseId}&tab=gutachten${f.unitId ? `#${f.unitId}` : ''}`} className="meta text-accent underline">→ {f.caseTitle}</Link>}
                <p className="meta mt-1">{f.erklaerung}</p>
                {f.miniFall && (
                  <div className="mt-2 rounded-md border border-line p-3">
                    <p className="de"><b>Sachverhalt:</b> {f.miniFall.sachverhalt}</p>
                    <p className="de mt-2"><b>Lösung:</b> {f.miniFall.loesung}</p>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}

        {tab === 'wiederholung' && (
          <div className="meta space-y-6">
            {l.kategorien && (
              <div className="grid gap-4 sm:grid-cols-2">
                {([['verstehen', '必须理解'], ['auswendig', '建议背诵'], ['fallUebung', '需要通过案例练习'], ['verwechslung', '容易混淆']] as const).map(([k, lb]) => (
                  <div key={k} className="rounded-md border border-line p-3"><div className="mb-1 font-semibold">{lb}</div><ul className="list-disc pl-4">{(l.kategorien?.[k] ?? []).map((x, i) => <li key={i}>{x}</li>)}</ul></div>
                ))}
              </div>
            )}
            <div>
              <h3 className="mb-2 font-semibold">Selbsttest</h3>
              {l.quiz.map((q, i) => (
                <details key={i} className="border-b border-line py-2">
                  <summary className="cursor-pointer">{i + 1}. {q.frage} <span className="text-muted">({q.typ})</span></summary>
                  <div className="mt-1 rounded bg-panel/60 p-2">{q.antwort}</div>
                </details>
              ))}
            </div>
            <p>„建议背诵“-Inhalte werden nach den Regeln des Merksatz-Katalogs übernommen: <Link className="underline" href="/merksaetze?tab=pruefen">Merksätze → Zu prüfen</Link></p>
          </div>
        )}
      </div>

      <SelectionMenu containerId="reader" onAction={onSelection} />
      {aiOpen && <AiPanel request={aiReq} onClose={() => setAiOpen(false)} contextText={l.sections.flatMap((s) => s.blocks.map((b) => b.de)).join('\n')} />}
      {dialog?.type === 'merksatz' && <AddMerksatzDialog text={dialog.sel.text} area={l.overview?.gebiet ?? ''} source={{ kind: 'lecture', refId: l.id, title: l.title, page: dialog.sel.anchorId }} onClose={(m) => { setDialog(null); if (m) { setToast(m); setTimeout(() => setToast(null), 2500); } }} />}
      {dialog?.type === 'notiz' && <NoteDialog quote={dialog.sel.text} targetType="lecture" targetId={l.id} anchorId={dialog.sel.anchorId} onClose={() => setDialog(null)} />}
      <Toast msg={toast} />
    </div>
  );
}

function LecturePipeline({ l }: { l: LectureRecord }) {
  const labels = { overview: 'Überblick', vertiefung: 'Vertiefung', klausur: 'Klausur/Fallbezug', wiederholung: 'Merksätze' } as const;
  const allDone = Object.values(l.steps).every((s) => s === 'done');
  if (allDone && !l.sections.some((s) => s.status === 'error')) return null;
  return (
    <div className="no-print mx-6 mt-4 rounded-lg border border-line p-3 text-sm lg:mx-10">
      <div className="flex flex-wrap gap-1.5">{(Object.keys(labels) as (keyof typeof labels)[]).map((k) => <StatusChip key={k} status={l.steps[k]} label={labels[k]} />)}{isRunning(l.id) && <span className="text-xs text-muted">läuft …</span>}</div>
      {(Object.keys(labels) as (keyof typeof labels)[]).map((k) => l.steps[k] === 'error' && (
        <div key={k} className="mt-1 text-red-700">{labels[k]}: {l.stepErrors[k]} <button className="btn-ghost" onClick={() => retryLectureStep(l.id, k)}>Erneut</button></div>
      ))}
      {l.sections.filter((s) => s.status === 'error').map((s) => (
        <div key={s.id} className="mt-1 text-red-700">{s.title}: {s.error} <button className="btn-ghost" onClick={() => retryLectureSection(l.id, s.id)}>Erneut</button></div>
      ))}
    </div>
  );
}
