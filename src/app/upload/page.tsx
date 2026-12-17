'use client';
import { Suspense, useRef, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '@/lib/db';
import { buildRecordsFromBatch, importFiles, type UploadItem } from '@/lib/pipeline';
import { PageHeader } from '@/components/ui';
import { Icon } from '@/components/icons';
import { TYPE_OPTIONS, typeLabel } from '@/lib/labels';
import type { MaterialType } from '@/lib/types';
import { importMarkdownFile, isMarkdownFile, type MdImportResult } from '@/lib/importCase';
import { useApp } from '@/components/AppShell';

export default function UploadPage() {
  return <Suspense><Upload /></Suspense>;
}

function Upload() {
  const params = useSearchParams();
  const folienModus = params.get('modus') === 'folien';
  const [items, setItems] = useState<UploadItem[]>([]);
  const [batchId, setBatchId] = useState<string | null>(null);
  const [created, setCreated] = useState<{ cases: string[]; lectures: string[] } | null>(null);
  const [busy, setBusy] = useState(false);
  const [drag, setDrag] = useState(false);
  const [dirty, setDirty] = useState(false);
  const input = useRef<HTMLInputElement>(null);

  const materials = useLiveQuery(async () => (batchId ? (await db.materials.toArray()).filter((m) => m.batchId === batchId) : []), [batchId]);
  const folders = useLiveQuery(() => db.folders.orderBy('order').toArray(), []);
  const records = useLiveQuery(async () => created ? { cases: await db.cases.bulkGet(created.cases), lectures: await db.lectures.bulkGet(created.lectures) } : null, [created]);
  const [areas, setAreas] = useState<Record<string, string>>({});
  const [mdResults, setMdResults] = useState<MdImportResult[]>([]);
  const { apiConfigured } = useApp();

  async function start(all: File[]) {
    if (!all.length) return;
    // Fertig aufbereitete Markdown-Dateien: direkt importieren, keine KI
    const mdFiles = all.filter(isMarkdownFile);
    const files = all.filter((f) => !isMarkdownFile(f));
    if (mdFiles.length) {
      const res: MdImportResult[] = [];
      for (const f of mdFiles) res.push(await importMarkdownFile(f));
      setMdResults(res);
    }
    if (!files.length) return;
    setBusy(true); setCreated(null); setDirty(false);
    const { batchId, items } = await importFiles(files, setItems);
    setBatchId(batchId);
    // Folienmodus erzwingen, wenn über „Folien hochladen“ gestartet
    if (folienModus) for (const it of items) if (it.status === 'done') await db.materials.update(it.materialId, { type: 'folien', typeSource: 'manuell' });
    const hint: Record<string, string> = {};
    items.forEach((it) => { if (it.result?.caseKey && it.result.area) hint[it.result.caseKey] = it.result.area; });
    setAreas(hint);
    // Erkennung abgeschlossen → gesamte Pipeline startet automatisch (ohne Rückfrage)
    setCreated(await buildRecordsFromBatch(batchId, hint));
    setBusy(false);
  }

  async function reprocess() {
    if (!batchId) return;
    if (!confirm('Zuordnung übernehmen und Analyse für diesen Upload neu starten? Bereits erzeugte Inhalte dieses Uploads werden ersetzt.')) return;
    setCreated(await buildRecordsFromBatch(batchId, areas));
    setDirty(false);
  }

  const groups = Array.from(new Set((materials ?? []).map((m) => m.caseKey || m.id)));

  return (
    <div className="pb-16">
      <PageHeader title={folienModus ? 'Folien / Skript hochladen' : 'Materialien hochladen'} sub="PDF (auch gescannt → OCR), Word (.docx), PowerPoint (.pptx), Bilder, Text · mehrere Dateien gleichzeitig" />
      <div className="px-6 lg:px-10">
        <div
          onDragOver={(e) => { e.preventDefault(); setDrag(true); }}
          onDragLeave={() => setDrag(false)}
          onDrop={(e) => { e.preventDefault(); setDrag(false); start(Array.from(e.dataTransfer.files)); }}
          onClick={() => !busy && input.current?.click()}
          className={`flex cursor-pointer flex-col items-center justify-center rounded-lg border border-dashed px-6 py-12 text-center ${drag ? 'border-accent bg-accent/5' : 'border-line hover:bg-panel/50'}`}>
          <Icon name="upload" size={26} className="text-muted" />
          <p className="mt-2 text-[15px]">Dateien auswählen oder hierher ziehen</p>
          <p className="mt-1 text-xs text-muted">Markdown (.md): fertig aufbereitete Fälle, sofort lesbar, ohne KI · 直接导入，只排版</p>
          <p className="mt-0.5 text-xs text-muted">PDF/Word/PowerPoint: automatische Erkennung, Paarung und KI-Analyse{apiConfigured === false ? ' (ohne API-Key nur Demo)' : ''}</p>
          <input ref={input} data-testid="file-input" type="file" multiple hidden accept=".md,.markdown,.pdf,.docx,.pptx,.txt,image/*" onChange={(e) => start(Array.from(e.target.files || []))} />
        </div>

        {!!mdResults.length && (
          <div className="mt-6" data-testid="md-results">
            <h2 className="mb-2 text-[13px] font-semibold uppercase tracking-wide text-muted">Markdown-Import</h2>
            {mdResults.map((r) => (
              <div key={r.fileName} className="flex flex-wrap items-center gap-3 border-b border-line/70 py-2.5 text-sm">
                <div className="min-w-0 flex-1">
                  {r.error || !r.caseId ? <span className="text-red-600">✕ {r.fileName}: {r.error ?? 'Fehler'}</span> : (
                    <Link href={`/fall?id=${r.caseId}`} className="hover:underline">{r.updated ? '↻ aktualisiert' : '✓ importiert'}: {r.fileName}</Link>
                  )}
                  <div className="text-xs text-muted">{r.svSegments} Sachverhalt-Absätze · {r.units} Gutachten-Abschnitte{r.merksaetze ? ` · ${r.merksaetze} Merksätze (zu prüfen)` : ''}</div>
                  {r.warnings.map((w, i) => <div key={i} className="text-xs text-warn">⚠️ {w}</div>)}
                </div>
                {r.caseId && (
                  <select className="input w-44 py-1 text-xs" defaultValue="" aria-label="Ordner" onChange={(e) => db.cases.update(r.caseId!, { folderId: e.target.value || undefined })}>
                    <option value="">Ordner wählen …</option>
                    {folders?.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}
                  </select>
                )}
              </div>
            ))}
            <p className="mt-2 text-xs text-muted">Gleiche Datei erneut hochladen = Fall aktualisieren (Notizen und Ordner bleiben).</p>
          </div>
        )}

        {!!items.length && (
          <div className="mt-6">
            <h2 className="mb-2 text-[13px] font-semibold uppercase tracking-wide text-muted">Erkennung · 识别结果</h2>
            <div className="overflow-x-auto">
              <table className="w-full text-sm" data-testid="classify-table">
                <thead><tr className="border-b border-line text-left text-xs text-muted">
                  <th className="py-2 pr-3 font-medium">Datei</th><th className="py-2 pr-3 font-medium">Typ</th><th className="py-2 pr-3 font-medium">Paarung (Fall)</th><th className="py-2 font-medium">Status</th>
                </tr></thead>
                <tbody>
                  {items.map((it) => {
                    const m = materials?.find((x) => x.id === it.materialId);
                    return (
                      <tr key={it.materialId} className="border-b border-line/60 align-middle">
                        <td className="py-2 pr-3"><div className="max-w-[260px] truncate" title={it.fileName}>{it.fileName}</div></td>
                        <td className="py-2 pr-3">
                          {m && !m.parseError ? (
                            <select className="input py-1" value={m.type} onChange={async (e) => { await db.materials.update(m.id, { type: e.target.value as MaterialType, typeSource: 'manuell' }); setDirty(true); }}>
                              {TYPE_OPTIONS.map((t) => <option key={t} value={t}>{typeLabel(t)}</option>)}
                            </select>
                          ) : '—'}
                          {m && <span className="ml-1 text-[11px] text-muted">{m.typeSource === 'ki' ? 'KI' : m.typeSource === 'manuell' ? 'manuell' : 'Heuristik'}</span>}
                        </td>
                        <td className="py-2 pr-3">
                          {m && !m.parseError ? (
                            <select className="input py-1" value={m.caseKey} onChange={async (e) => {
                              const v = e.target.value === '__neu' ? `fall-${Date.now().toString(36)}` : e.target.value;
                              await db.materials.update(m.id, { caseKey: v }); setDirty(true);
                            }}>
                              {groups.map((g) => <option key={g} value={g}>{g}</option>)}
                              <option value="__neu">+ eigener Fall</option>
                            </select>
                          ) : '—'}
                        </td>
                        <td className={`py-2 text-xs ${it.status === 'error' ? 'text-red-600' : 'text-muted'}`}>{it.status === 'parsing' ? '⏳ ' : it.status === 'error' ? '✕ ' : '✓ '}{it.message}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            {batchId && (
              <div className="mt-4 flex flex-wrap items-center gap-3">
                <div className="flex flex-wrap items-center gap-2 text-sm">
                  {groups.map((g) => (
                    <label key={g} className="flex items-center gap-1 text-muted">{g}:
                      <select className="input w-auto py-1" value={areas[g] ?? ''} onChange={(e) => { setAreas({ ...areas, [g]: e.target.value }); setDirty(true); }}>
                        <option value="">(kein Ordner)</option>
                        {folders?.map((f) => <option key={f.id} value={f.name}>{f.name}</option>)}
                      </select>
                    </label>
                  ))}
                </div>
                <button className={`btn ${dirty ? 'btn-primary' : ''}`} onClick={reprocess} disabled={busy}>Zuordnung übernehmen & neu verarbeiten</button>
              </div>
            )}
          </div>
        )}

        {records && (
          <div className="mt-8" data-testid="created">
            <h2 className="mb-2 text-[13px] font-semibold uppercase tracking-wide text-muted">Analyse läuft im Hintergrund · 后台分析中</h2>
            {records.cases.map((c) => c && (
              <Link key={c.id} href={`/fall?id=${c.id}`} className="flex items-center justify-between border-b border-line/70 py-2.5 hover:bg-panel/50">
                <span>Fall: {c.title}</span><span className="text-xs text-muted">{c.loesungKind === 'keine' ? 'nur Sachverhalt' : c.loesungKind === 'skizze' ? 'Skizze → Gutachten' : 'ausformulierte Lösung'} →</span>
              </Link>
            ))}
            {records.lectures.map((l) => l && (
              <Link key={l.id} href={`/vorlesung?id=${l.id}`} className="flex items-center justify-between border-b border-line/70 py-2.5 hover:bg-panel/50">
                <span>Vorlesung: {l.title}</span><span className="text-xs text-muted">Kursmodus →</span>
              </Link>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
