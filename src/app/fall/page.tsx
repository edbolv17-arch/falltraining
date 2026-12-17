'use client';
import { Suspense, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useSearchParams, useRouter } from 'next/navigation';
import { useLiveQuery } from 'dexie-react-hooks';
import { db, uid, updateSettings } from '@/lib/db';
import { useApp } from '@/components/AppShell';
import { useT } from '@/lib/i18n';
import { isRunning, retrySection, retryStep, startSelfDrafted, pipelineEvents } from '@/lib/pipeline';
import { allUnits, caseToMarkdown, download, safeFileName, stripDetails, unitHeading } from '@/lib/export';
import { Collapsible, ModeSwitch, TypographyMenu, useReadingPosition } from '@/components/reader/ReaderControls';
import { SelectionMenu, type SelectionAction, type SelectionInfo } from '@/components/reader/SelectionMenu';
import { AiPanel, type AiRequest } from '@/components/reader/AiPanel';
import { AddMerksatzDialog, NoteDialog, Toast } from '@/components/reader/Dialogs';
import { Markdown, Paragraphs } from '@/components/Markdown';
import { Icon } from '@/components/icons';
import { SOURCE_BADGE, StatusChip, fmtDate } from '@/components/ui';
import { nbsp } from '@/components/Markdown';
import type { Annotation, CaseRecord, GutachtenUnit, ReadingMode } from '@/lib/types';

export default function FallPage() {
  return <Suspense><CaseReader /></Suspense>;
}

type Tab = 'sv' | 'gutachten' | 'merksaetze' | 'notizen';

function CaseReader() {
  const params = useSearchParams();
  const router = useRouter();
  const id = params.get('id') ?? '';
  const t = useT();
  const { settings } = useApp();
  const c = useLiveQuery(() => db.cases.get(id), [id]);
  const annotations = useLiveQuery(() => db.annotations.where('targetId').equals(id).toArray(), [id]) ?? [];
  const bookmarks = useLiveQuery(() => db.bookmarks.where('targetId').equals(id).toArray(), [id]) ?? [];
  const [tab, setTabState] = useState<Tab | null>((params.get('tab') as Tab) || null);
  const [overrides, setOverrides] = useState<Record<string, boolean>>({});
  const [aiReq, setAiReq] = useState<AiRequest | null>(null);
  const [aiOpen, setAiOpen] = useState(false);
  const [dialog, setDialog] = useState<{ type: 'merksatz' | 'notiz'; sel: SelectionInfo } | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [, force] = useState(0);
  useEffect(() => pipelineEvents.subscribe(() => force((n) => n + 1)) as () => void, []);

  const activeTab: Tab = tab ?? (c && c.sections.length ? 'gutachten' : 'sv');
  const mode: ReadingMode = activeTab === 'sv' && settings.readingMode === 'vergleich' ? 'lern' : settings.readingMode;
  const hide = settings.hideChinese;
  const { capture } = useReadingPosition({ targetType: 'case', targetId: id, tab: activeTab, deps: [mode, hide, activeTab], ready: !!c });

  const setTab = (x: Tab) => { setTabState(x); router.replace(`/fall?id=${id}&tab=${x}`, { scroll: false }); document.getElementById('main-scroll')?.scrollTo({ top: 0 }); };
  const setOverride = (k: string, v: boolean) => { capture(); setOverrides((o) => ({ ...o, [k]: v })); };
  const notify = (m: string) => { setToast(m); setTimeout(() => setToast(null), 2600); };

  if (c === undefined) return <div className="p-10 text-muted">…</div>;
  if (!c) return <div className="p-10">Fall nicht gefunden. <Link className="underline" href="/faelle">Zurück</Link></div>;

  function onSelection(a: SelectionAction, s: SelectionInfo) {
    if (a === 'merksatz' || a === 'notiz') { setDialog({ type: a, sel: s }); return; }
    setAiOpen(true);
    if (a === 'faelle') setAiReq({ kind: 'faelle', auswahl: s.text });
    else setAiReq({ kind: 'ai', aktion: a, label: { erklaeren: '中文解释', vereinfachen: '简化德语', logik: '法律逻辑', grammatik: '语法分析', subsumtion: '展开 Subsumtion' }[a], auswahl: s.text, kontext: s.context });
  }

  const units = allUnits(c);
  const checks = units.flatMap((u) => u.checks.map((k) => ({ u, k })));
  const fileBase = safeFileName(c.title);

  return (
    <div className="pb-32">
      {/* Kopf */}
      <div className="px-6 pl-16 pt-6 lg:px-10 lg:pt-8">
        <div className="text-xs text-muted"><Link href="/faelle" className="hover:underline">{t.faelle}</Link> · {fmtDate(c.createdAt)}</div>
        <h1 className="mt-1 font-serif text-[26px] font-semibold leading-tight tracking-tight">{c.title}</h1>
        <div className="mt-2 flex flex-wrap gap-1.5">
          {c.selfDrafted && <span className="chip bg-warn/15 text-warn">自拟、无官方 Lösung 校对</span>}
          {c.demo && <span className="chip bg-warn/15 text-warn">Demo – keine KI-Analyse</span>}
          {c.loesungKind === 'ausformuliert' && <span className="chip bg-panel text-muted">ausformulierte Musterlösung – unverändert</span>}
          {c.loesungKind === 'import' && <span className="chip bg-panel text-muted">Markdown-Import</span>}
        </div>
      </div>

      {/* Werkzeugleiste */}
      <div className="no-print sticky top-0 z-20 mt-4 border-b border-line bg-paper/95 py-2 pl-16 pr-6 backdrop-blur lg:px-10">
        <div className="flex flex-wrap items-center gap-2">
          <div className="seg" role="tablist">
            {([['sv', t.sachverhalt], ['gutachten', t.gutachten], ['merksaetze', t.merksaetze], ['notizen', t.notizen]] as [Tab, string][]).map(([k, l]) => (
              <button key={k} role="tab" aria-pressed={activeTab === k} onClick={() => setTab(k)}>{l}</button>
            ))}
          </div>
          <div className="flex-1" />
          {(activeTab === 'sv' || activeTab === 'gutachten') && (
            <>
              <ModeSwitch mode={settings.readingMode} onChange={(m) => { capture(); setOverrides({}); updateSettings({ readingMode: m }); }} allowVergleich={activeTab === 'gutachten'} />
              <button className="btn" data-testid="toggle-chinese" onClick={() => { capture(); setOverrides({}); updateSettings({ hideChinese: !hide }); }}>{hide ? t.chineseAn : t.chineseAus}</button>
            </>
          )}
          <TypographyMenu s={settings} />
          <details className="relative" data-menu>
            <summary className="btn list-none"><Icon name="download" size={16} />{t.exportieren}</summary>
            <div className="absolute right-0 z-30 mt-1 w-64 rounded-lg border border-line bg-paper p-1 text-sm shadow-xl" onClick={(e) => { (e.currentTarget.closest('details') as HTMLDetailsElement).open = false; }}>
              <button className="block w-full rounded px-3 py-2 text-left hover:bg-panel" data-testid="export-md" onClick={() => download(`${fileBase}_Gutachten.md`, caseToMarkdown(c))}>{fileBase}_Gutachten.md</button>
              <button className="block w-full rounded px-3 py-2 text-left hover:bg-panel" data-testid="export-nurdeutsch" onClick={() => download(`${fileBase}_Nur-Deutsch.md`, stripDetails(caseToMarkdown(c)))}>{fileBase}_Nur-Deutsch.md</button>
              <button className="block w-full rounded px-3 py-2 text-left hover:bg-panel" onClick={() => { updateSettings({ readingMode: 'deutsch' }); setTab('gutachten'); setTimeout(() => window.print(), 400); }}>PDF – nur Deutsch (Drucken)</button>
              <button className="block w-full rounded px-3 py-2 text-left hover:bg-panel" onClick={() => window.print()}>PDF – aktuelle Ansicht (Drucken)</button>
            </div>
          </details>
          <button className={`btn-ghost ${c.favorite ? 'text-warn' : ''}`} aria-label={t.favorit} onClick={() => db.cases.update(c.id, { favorite: !c.favorite })}><Icon name="star" filled={c.favorite} /></button>
          <button className="btn-ghost" aria-label="Fragen" onClick={() => { setAiOpen(true); setAiReq(null); }}>KI ?</button>
        </div>
      </div>

      <PipelinePanel c={c} />

      <div id="reader" className={`reader ${settings.fontFamily === 'sans' ? 'sans' : ''} mx-auto px-6 pt-6 lg:px-10 ${mode === 'vergleich' && activeTab === 'gutachten' ? '!max-w-none' : ''}`}>
        {activeTab === 'sv' && (
          <SachverhaltView c={c} mode={mode} hide={hide} overrides={overrides} setOverride={setOverride} annotations={annotations} />
        )}
        {activeTab === 'gutachten' && (
          mode === 'vergleich'
            ? <Vergleich c={c} />
            : <GutachtenView c={c} mode={mode} hide={hide} overrides={overrides} setOverride={setOverride} annotations={annotations}
              bookmarked={new Set(bookmarks.map((b) => b.anchorId!))}
              onBookmark={async (u) => {
                const ex = bookmarks.find((b) => b.anchorId === u.id);
                if (ex) await db.bookmarks.delete(ex.id);
                else await db.bookmarks.add({ id: uid(), targetType: 'unit', targetId: c.id, anchorId: u.id, label: unitHeading(u), createdAt: Date.now() });
              }} />
        )}
        {activeTab === 'gutachten' && mode === 'lern' && (c.kommentar || checks.length > 0) && (
          <section className="meta mt-12 rounded-lg border border-line bg-panel/50 p-5" data-anchor="kommentar">
            <h3 className="mb-2 font-semibold">点评</h3>
            {c.kommentar && <p className="mb-3 leading-relaxed">{c.kommentar}</p>}
            {checks.length > 0 && (<>
              <h4 className="mb-1 font-semibold text-warn">⚠️ 待核对汇总（{checks.length}）</h4>
              <ul className="list-disc space-y-1 pl-5">{checks.map(({ u, k }, i) => <li key={i}><a className="underline decoration-line" href={`#${u.id}`}>{unitHeading(u)}</a>：<b>{k.text}</b> — {k.reason}</li>)}</ul>
            </>)}
          </section>
        )}
        {activeTab === 'merksaetze' && <CaseMerksaetze caseId={c.id} />}
        {activeTab === 'notizen' && <Notizen c={c} annotations={annotations} bookmarks={bookmarks} />}
      </div>

      <SelectionMenu containerId="reader" onAction={onSelection} />
      {aiOpen && <AiPanel request={aiReq} onClose={() => setAiOpen(false)} contextText={activeTab === 'sv' ? c.svSegments.map((s) => s.de).join('\n') : units.map((u) => u.de).join('\n')} />}
      {dialog?.type === 'merksatz' && (
        <AddMerksatzDialog text={dialog.sel.text} area="" source={{ kind: 'case', refId: c.id, title: c.title, page: dialog.sel.anchorId }} onClose={(m) => { setDialog(null); if (m) notify(m); }} />
      )}
      {dialog?.type === 'notiz' && <NoteDialog quote={dialog.sel.text} targetType="case" targetId={c.id} anchorId={dialog.sel.anchorId} onClose={() => setDialog(null)} />}
      <Toast msg={toast} />
    </div>
  );
}

// ---------------- Pipeline-Status ----------------
function PipelinePanel({ c }: { c: CaseRecord }) {
  if (c.loesungKind === 'import') {
    return (
      <div className="no-print px-6 pt-4 text-xs text-muted lg:px-10" data-testid="pipeline">
        Importiert aus <b>{c.importFile}</b> · {fmtDate(c.updatedAt)} · Zum Aktualisieren die geänderte Datei erneut hochladen.
      </div>
    );
  }
  return <PipelinePanelAi c={c} />;
}

function PipelinePanelAi({ c }: { c: CaseRecord }) {
  const t = useT();
  const done = c.sections.filter((s) => s.status === 'done').length;
  const total = c.sections.length;
  const busy = isRunning(c.id);
  const allDone = Object.values(c.steps).every((s) => s === 'done' || s === 'skipped');
  const [open, setOpen] = useState(!allDone);
  useEffect(() => { if (!allDone) setOpen(true); }, [allDone]);
  const labels = { sachverhalt: 'Sachverhalt 对照', gutachten: 'Gutachten', merksaetze: 'Merksätze' } as const;
  return (
    <div className="no-print px-6 pt-4 lg:px-10" data-testid="pipeline">
      <button className="flex items-center gap-2 text-xs text-muted" onClick={() => setOpen(!open)}>
        <span>{open ? '▾' : '▸'}</span> Analyse
        {(Object.keys(labels) as (keyof typeof labels)[]).map((k) => <StatusChip key={k} status={c.steps[k]} label={labels[k]} />)}
        {total > 0 && c.steps.gutachten !== 'done' && <span>{done}/{total} Abschnitte</span>}
      </button>
      {c.loesungKind === 'keine' && !c.selfDrafted && (
        <div className="mt-2 flex flex-wrap items-center gap-2 rounded-lg border border-line p-3 text-sm text-muted">
          Keine Musterlösung vorhanden – es wurden nur Sachverhalt-Übersetzung und Merksätze erzeugt.
          <button className="btn" onClick={() => { if (confirm('自拟 Gutachten erstellen? Es wird deutlich als „自拟、无官方 Lösung 校对“ gekennzeichnet.')) void startSelfDrafted(c.id); }}>自拟 Gutachten erstellen</button>
        </div>
      )}
      {open && (
        <div className="mt-2 rounded-lg border border-line p-3 text-sm">
          {total > 0 && (
            <div className="mb-3">
              <div className="mb-1 h-1 overflow-hidden rounded bg-panel"><div className="h-full bg-accent transition-all" style={{ width: `${(done / total) * 100}%` }} /></div>
              <ul className="space-y-1">
                {c.sections.map((s) => (
                  <li key={s.id} className="flex items-center gap-2">
                    <StatusChip status={s.status} />
                    <span className="min-w-0 flex-1 truncate">{s.title}</span>
                    {s.status === 'error' && <span className="hidden max-w-[40%] truncate text-xs text-red-600 sm:inline" title={s.error}>{s.error}</span>}
                    {(s.status === 'error' || s.status === 'done') && <button className="btn-ghost" onClick={() => retrySection(c.id, s.id)}><Icon name="retry" size={14} />{s.status === 'error' ? t.wiederholen : 'neu'}</button>}
                  </li>
                ))}
              </ul>
            </div>
          )}
          {(Object.keys(labels) as (keyof typeof labels)[]).map((k) => c.steps[k] === 'error' && (
            <div key={k} className="mb-1 flex items-center gap-2 text-red-700 dark:text-red-400">
              {labels[k]}: {c.stepErrors[k]}
              <button className="btn-ghost" onClick={() => retryStep(c.id, k)}><Icon name="retry" size={14} />{t.wiederholen}</button>
            </div>
          ))}
          <div className="mt-2 flex flex-wrap gap-2">
            {c.steps.gutachten === 'done' && <button className="btn-ghost" onClick={() => { if (confirm('Gesamtes Gutachten neu erzeugen?')) void retryStep(c.id, 'gutachten', true); }}><Icon name="retry" size={14} />Gutachten komplett neu</button>}
            {c.steps.sachverhalt === 'done' && <button className="btn-ghost" onClick={() => retryStep(c.id, 'sachverhalt')}><Icon name="retry" size={14} />Sachverhalt neu</button>}
            {c.steps.merksaetze === 'done' && <button className="btn-ghost" onClick={() => retryStep(c.id, 'merksaetze')}><Icon name="retry" size={14} />Merksätze neu extrahieren</button>}
            {busy && <span className="text-xs text-muted">läuft im Hintergrund …</span>}
          </div>
        </div>
      )}
    </div>
  );
}

// ---------------- Sachverhalt ----------------
interface ViewProps { c: CaseRecord; mode: ReadingMode; hide: boolean; overrides: Record<string, boolean>; setOverride: (k: string, v: boolean) => void; annotations: Annotation[] }

function SachverhaltView({ c, mode, hide, overrides, setOverride, annotations }: ViewProps) {
  if (!c.svSegments.length) {
    return <p className="meta text-muted">{c.steps.sachverhalt === 'skipped' ? 'Kein Sachverhalt hochgeladen.' : c.steps.sachverhalt === 'error' ? 'Fehler – siehe Analyse oben.' : 'Wird übersetzt …'}</p>;
  }
  return (
    <div className="space-y-5">
      {c.svSegments.map((s) => (
        <div key={s.id} data-anchor={s.id} id={s.id}>
          <p className="de" data-pos={s.id}>{s.de}</p>
          {mode !== 'deutsch' && s.zh && (
            <Collapsible id={`zh-${s.id}`} label="中文" defaultOpen={!hide} overrides={overrides} setOverride={setOverride} className="mt-1">
              <Paragraphs text={s.zh} />
            </Collapsible>
          )}
          {mode === 'lern' && s.hints.length > 0 && (
            <Collapsible id={`h-${s.id}`} label={`💡 理解提示 (${s.hints.length})`} defaultOpen={!hide} overrides={overrides} setOverride={setOverride} tone="meta" className="mt-1">
              <ul className="space-y-1 rounded-md bg-panel/60 p-3">{s.hints.map((h, i) => <li key={i}><b>{h.title}</b>：{h.text}</li>)}</ul>
            </Collapsible>
          )}
          {mode !== 'deutsch' && <Notes list={annotations.filter((a) => a.anchorId === s.id)} />}
        </div>
      ))}
    </div>
  );
}

// ---------------- Gutachten ----------------
function GutachtenView({ c, mode, hide, overrides, setOverride, annotations, bookmarked, onBookmark }: ViewProps & { bookmarked: Set<string>; onBookmark: (u: GutachtenUnit) => void }) {
  const units = allUnits(c);
  if (!units.length) {
    const msg = c.steps.gutachten === 'skipped' ? 'Keine Lösung vorhanden.' : c.steps.gutachten === 'error' ? 'Fehler – Abschnitte oben einzeln wiederholen.' : 'Gutachten wird abschnittsweise im Hintergrund erzeugt …';
    return <p className="meta text-muted">{msg}</p>;
  }
  return (
    <div data-testid="gutachten">
      {c.sections.map((sec) => (
        <div key={sec.id}>
          {sec.status !== 'done' && <p className="meta my-6 rounded border border-dashed border-line p-3 text-muted">{sec.title} – {sec.status === 'error' ? `Fehler: ${sec.error}` : 'wird erzeugt …'}</p>}
          {sec.units.map((u) => <UnitView key={u.id} u={u} mode={mode} hide={hide} overrides={overrides} setOverride={setOverride} notes={annotations.filter((a) => a.anchorId === u.id)} bookmarked={bookmarked.has(u.id)} onBookmark={() => onBookmark(u)} />)}
        </div>
      ))}
    </div>
  );
}

const HEADING_CLS = ['text-[1.2em] mt-10', 'text-[1.08em] mt-8', 'text-[1em] mt-6', 'text-[0.97em] mt-5', 'text-[0.95em] mt-4 italic', 'text-[0.95em] mt-4 italic'];

function UnitView({ u, mode, hide, overrides, setOverride, notes, bookmarked, onBookmark }: {
  u: GutachtenUnit; mode: ReadingMode; hide: boolean; overrides: Record<string, boolean>; setOverride: (k: string, v: boolean) => void; notes: Annotation[]; bookmarked: boolean; onBookmark: () => void;
}) {
  const H = (u.depth <= 0 ? 'h2' : u.depth === 1 ? 'h3' : u.depth === 2 ? 'h4' : 'h5') as 'h2';
  const lern = mode === 'lern';
  return (
    <div data-anchor={u.id} id={u.id} className="group" style={{ paddingLeft: mode === 'deutsch' ? 0 : `${Math.min(u.depth, 4) * 0.6}em` }}>
      {(u.heading || u.marker) && (
        <H className={`${HEADING_CLS[Math.min(u.depth, 5)]} mb-2 flex items-baseline gap-2`} data-pos={`${u.id}:h`}>
          <span className="flex-1">{nbsp(unitHeading(u))}</span>
          {lern && (
            <span className="no-print flex shrink-0 items-center gap-1 font-sans text-xs font-normal not-italic">
              {u.source !== 'import' && <span className={`chip ${SOURCE_BADGE[u.source].cls}`}>{SOURCE_BADGE[u.source].label}</span>}
              {u.checks.length > 0 && <span className="chip bg-warn/15 text-warn">⚠️ {u.checks.length}</span>}
              <button onClick={onBookmark} className={`opacity-0 group-hover:opacity-100 ${bookmarked ? '!opacity-100 text-accent' : 'text-muted'}`} aria-label="Lesezeichen"><Icon name="bookmark" size={14} filled={bookmarked} /></button>
            </span>
          )}
        </H>
      )}
      {u.de && <Paragraphs text={u.de} className="de" posId={u.id} />}
      {mode !== 'deutsch' && u.zh && (
        <Collapsible id={`zh-${u.id}`} label="中文" defaultOpen={!hide} overrides={overrides} setOverride={setOverride} className="mt-1.5">
          <Paragraphs text={u.zh} className="space-y-2" />
        </Collapsible>
      )}
      {lern && u.lernhinweis && (
        <Collapsible id={`lh-${u.id}`} label="💡 Lernhinweis" defaultOpen={!hide} overrides={overrides} setOverride={setOverride} tone="meta" className="mt-1.5">
          <div className="rounded-md bg-panel/60 p-3"><Markdown text={u.lernhinweis} /></div>
        </Collapsible>
      )}
      {lern && u.originalNotes.length > 0 && (
        <Collapsible id={`on-${u.id}`} label={`📎 原解析补充 (${u.originalNotes.length})`} defaultOpen={!hide} overrides={overrides} setOverride={setOverride} tone="meta" className="mt-1.5">
          <ul className="list-disc space-y-1 pl-5">{u.originalNotes.map((n, i) => <li key={i}>{n}</li>)}</ul>
        </Collapsible>
      )}
      {lern && u.checks.length > 0 && (
        <div className="meta mt-1.5 rounded-md border border-warn/30 bg-warn/5 p-3 text-warn">
          {u.checks.map((k, i) => <div key={i}>⚠️ 待核对：<b>{k.text}</b> — {k.reason}</div>)}
        </div>
      )}
      {lern && u.skizzeRef && (
        <Collapsible id={`sk-${u.id}`} label="🔎 Skizze" defaultOpen={false} overrides={overrides} setOverride={setOverride} tone="meta" className="mt-1.5">
          <pre className="whitespace-pre-wrap rounded-md bg-panel/60 p-3 font-mono text-[0.9em]">{u.skizzeRef}</pre>
        </Collapsible>
      )}
      {mode !== 'deutsch' && <Notes list={notes} />}
    </div>
  );
}

function Notes({ list }: { list: Annotation[] }) {
  if (!list.length) return null;
  return (
    <div className="meta no-print mt-1.5 space-y-1">
      {list.map((a) => (
        <div key={a.id} className="flex items-start gap-2 rounded border-l-2 border-accent/60 bg-accent/5 px-2 py-1">
          <Icon name="note" size={13} className="mt-1 text-accent" />
          <div className="flex-1"><span className="text-muted">„{a.quote.slice(0, 80)}{a.quote.length > 80 ? '…' : ''}“</span> {a.note}</div>
          <button className="text-muted hover:text-ink" aria-label="Löschen" onClick={() => db.annotations.delete(a.id)}>×</button>
        </div>
      ))}
    </div>
  );
}

// ---------------- Vergleichsmodus ----------------
function Vergleich({ c }: { c: CaseRecord }) {
  const hasSkizze = allUnits(c).some((u) => u.skizzeRef);
  if (c.loesungKind !== 'skizze' && !hasSkizze) return <p className="meta text-muted">Vergleichsmodus braucht den Skizzentext (bei Markdown: Block <code>&lt;details&gt;&lt;summary&gt;🔎 Skizze&lt;/summary&gt;</code> je Abschnitt).</p>;
  return (
    <div data-testid="vergleich">
      <div className="meta sticky top-[52px] z-10 grid grid-cols-2 gap-6 border-b border-line bg-paper py-2 font-semibold text-muted">
        <div>Lösungsskizze (Original)</div><div>Gutachten (ausformuliert)</div>
      </div>
      {c.sections.map((sec) => (
        <div key={sec.id}>
          {sec.units.length === 0 && (
            <div className="grid grid-cols-2 gap-6 border-b border-line/60 py-4">
              <pre className="whitespace-pre-wrap font-mono text-[0.78em] text-muted">{sec.skizzeExcerpt}</pre>
              <p className="meta text-muted">{sec.status === 'error' ? `Fehler: ${sec.error}` : 'wird erzeugt …'}</p>
            </div>
          )}
          {sec.units.map((u) => (
            <div key={u.id} data-anchor={u.id} className="grid grid-cols-2 gap-6 border-b border-line/60 py-4">
              <pre className="whitespace-pre-wrap font-mono text-[0.78em] leading-relaxed text-muted">{u.skizzeRef || '—'}</pre>
              <div>
                {(u.heading || u.marker) && <div className="mb-1 font-semibold">{unitHeading(u)}</div>}
                <Paragraphs text={u.de} className="de text-[0.92em]" />
              </div>
            </div>
          ))}
        </div>
      ))}
    </div>
  );
}

// ---------------- Merksätze dieses Falls ----------------
function CaseMerksaetze({ caseId }: { caseId: string }) {
  const data = useLiveQuery(async () => ({
    list: (await db.merksaetze.toArray()).filter((m) => m.sources.some((s) => s.refId === caseId) || m.variants.some((v) => v.source.refId === caseId)),
    pending: (await db.proposals.toArray()).filter((p) => p.candidate.source.refId === caseId),
  }), [caseId]);
  return (
    <div className="meta space-y-4">
      {!!data?.pending.length && (
        <div className="rounded-lg border border-accent/40 bg-accent/5 p-3">{data.pending.length} Vorschläge warten auf Bestätigung. <Link href="/merksaetze?tab=pruefen" className="underline">Jetzt prüfen →</Link></div>
      )}
      {!data?.list.length && !data?.pending.length && <p className="text-muted">Noch keine Merksätze aus diesem Fall.</p>}
      {data?.list.map((m) => (
        <div key={m.id} className="border-b border-line pb-3" data-anchor={m.id}>
          <div className="text-xs text-muted">{m.kind === 'definition' ? 'Definition' : 'Meinungsstreit'} · {m.norms.join(', ')}</div>
          <div className="font-semibold">{m.concept}</div>
          <p className="de font-serif" style={{ fontSize: '1.2em' }}>{m.sentenceDe}</p>
          {m.zh && <p className="text-muted">{m.zh}</p>}
        </div>
      ))}
    </div>
  );
}

function Notizen({ c, annotations, bookmarks }: { c: CaseRecord; annotations: Annotation[]; bookmarks: { id: string; anchorId?: string; label: string }[] }) {
  const tabOf = (anchor: string) => (anchor.startsWith('sv-') ? 'sv' : 'gutachten');
  return (
    <div className="meta space-y-6">
      <div>
        <h3 className="mb-2 font-semibold">Lesezeichen</h3>
        {!bookmarks.length && <p className="text-muted">Keine Lesezeichen (im Lernmodus über das Symbol neben der Überschrift).</p>}
        {bookmarks.map((b) => <a key={b.id} className="block py-1 underline decoration-line" href={`/fall?id=${c.id}&tab=gutachten#${b.anchorId}`}>{b.label}</a>)}
      </div>
      <div>
        <h3 className="mb-2 font-semibold">Anmerkungen</h3>
        {!annotations.length && <p className="text-muted">Text markieren → „批注“.</p>}
        {annotations.map((a) => (
          <div key={a.id} className="border-b border-line py-2">
            <a className="text-muted underline decoration-line" href={`/fall?id=${c.id}&tab=${tabOf(a.anchorId)}#${a.anchorId}`}>„{a.quote.slice(0, 140)}“</a>
            <div>{a.note}</div>
          </div>
        ))}
      </div>
    </div>
  );
}
