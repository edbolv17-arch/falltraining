'use client';
// Hintergrund-Pipeline: läuft im Browser, solange die App geöffnet ist.
// Jeder Schritt/Abschnitt wird sofort in IndexedDB gespeichert → Fortschritt sichtbar, Fehler einzeln wiederholbar.
import { db, uid } from './db';
import { callTaskRetry } from './api';
import { classifyHeuristic, type ClassifyResult } from './classify';
import { parseFile, pagesWithMarkers, sachverhaltParagraphs } from './parse';
import { splitAusformuliert } from './units';
import { extractMerksaetze } from './merksaetze';
import { proseRatio } from './skizze';
import type {
  CaseRecord, Check, GutachtenSection, GutachtenUnit, LectureRecord, LectureSection, Material, MaterialType, SvSegment, UnitSource,
} from './types';

// ---------------- Job-Verwaltung ----------------
const running = new Map<string, Promise<void>>();
type Listener = () => void;
const listeners = new Set<Listener>();
export const pipelineEvents = { subscribe: (l: Listener) => { listeners.add(l); return () => listeners.delete(l); } };
const emit = () => listeners.forEach((l) => l());
export const isRunning = (id: string) => running.has(id);

function runExclusive(key: string, fn: () => Promise<void>) {
  if (running.has(key)) return running.get(key)!;
  const p = fn().catch((e) => console.error('[pipeline]', key, e)).finally(() => { running.delete(key); emit(); });
  running.set(key, p);
  emit();
  return p;
}

async function mutateCase(id: string, fn: (c: CaseRecord) => void) {
  await db.transaction('rw', db.cases, async () => {
    const c = await db.cases.get(id);
    if (!c) return;
    fn(c);
    c.updatedAt = Date.now();
    await db.cases.put(c);
  });
}
async function mutateLecture(id: string, fn: (l: LectureRecord) => void) {
  await db.transaction('rw', db.lectures, async () => {
    const l = await db.lectures.get(id);
    if (!l) return;
    fn(l);
    l.updatedAt = Date.now();
    await db.lectures.put(l);
  });
}

async function mapLimit<T>(items: T[], limit: number, fn: (t: T) => Promise<void>) {
  const queue = [...items];
  await Promise.all(Array.from({ length: Math.min(limit, queue.length) }, async () => {
    while (queue.length) await fn(queue.shift()!);
  }));
}

// ---------------- Upload & Erkennung ----------------
export interface UploadItem {
  materialId: string;
  fileName: string;
  status: 'parsing' | 'done' | 'error';
  message?: string;
  result?: ClassifyResult;
}

export async function importFiles(files: File[], onUpdate: (items: UploadItem[]) => void): Promise<{ batchId: string; items: UploadItem[] }> {
  const batchId = uid();
  const items: UploadItem[] = files.map((f) => ({ materialId: uid(), fileName: f.name, status: 'parsing' }));
  onUpdate([...items]);
  const parsed: { material: Material; isSlides: boolean }[] = [];
  // nacheinander parsen (OCR ist speicherintensiv)
  for (const [i, file] of files.entries()) {
    const id = items[i].materialId;
    const blobId = uid();
    try {
      await db.blobs.put({ id: blobId, blob: file });
      const r = await parseFile(file, (msg) => { items[i] = { ...items[i], message: msg }; onUpdate([...items]); });
      const m: Material = {
        id, fileName: file.name, mime: file.type, size: file.size, type: 'unbekannt', typeSource: 'heuristik',
        pages: r.pages, ocr: r.ocr, blobId, createdAt: Date.now(), batchId,
      };
      await db.materials.put(m);
      parsed.push({ material: m, isSlides: r.isSlides });
      items[i] = { ...items[i], status: 'done', message: `${r.pages.length} Seite(n)${r.ocr ? ' · OCR' : ''}` };
    } catch (e) {
      await db.materials.put({
        id, fileName: file.name, mime: file.type, size: file.size, type: 'unbekannt', typeSource: 'heuristik',
        pages: [], ocr: false, blobId, createdAt: Date.now(), parseError: (e as Error).message, batchId,
      });
      items[i] = { ...items[i], status: 'error', message: (e as Error).message };
    }
    onUpdate([...items]);
  }
  // Klassifikation: Heuristik + (wenn konfiguriert) KI
  const inputs = parsed.map((p, index) => ({ index, fileName: p.material.fileName, text: p.material.pages.map((x) => x.text).join('\n\n').slice(0, 6000), pageCount: p.material.pages.length, isSlides: p.isSlides }));
  let results = classifyHeuristic(inputs);
  let aiUsed = false;
  if (inputs.length) {
    try {
      const res = await callTaskRetry<{ files: ClassifyResult[] }>({ task: 'klassifikation', files: inputs.map(({ index, fileName, text }) => ({ index, fileName, text })) }, 1);
      if (!res.demo && Array.isArray(res.data.files)) {
        aiUsed = true;
        results = results.map((h) => {
          const k = res.data.files.find((f) => f.index === h.index);
          return k && isType(k.type) ? { ...h, ...k, confidence: k.confidence ?? 0.8 } : h;
        });
      }
    } catch { /* Heuristik behalten */ }
  }
  for (const r of results) {
    const p = parsed[r.index];
    p.material.type = r.type;
    p.material.caseKey = r.caseKey;
    p.material.title = r.title;
    p.material.typeSource = aiUsed ? 'ki' : 'heuristik';
    await db.materials.put(p.material);
    const it = items.find((x) => x.materialId === p.material.id)!;
    it.result = r;
  }
  onUpdate([...items]);
  return { batchId, items };
}

const isType = (t: string): t is MaterialType => ['sachverhalt', 'loesung', 'skizze', 'zusatz', 'folien', 'unbekannt'].includes(t);

const AREAS = ['BGB AT', 'Schuldrecht AT', 'Schuldrecht BT', 'Sachenrecht', 'Familienrecht', 'Erbrecht', 'ZPO', 'Strafrecht', 'Öffentliches Recht'];

/** Erstellt Fälle/Vorlesungen aus einem Upload-Batch und startet die Pipeline automatisch. */
export async function buildRecordsFromBatch(batchId: string, areaHint?: Record<string, string>): Promise<{ cases: string[]; lectures: string[] }> {
  // Vorherige, aus diesem Batch erzeugte Datensätze entfernen (bei manueller Korrektur)
  await db.cases.where('id').anyOf((await db.cases.toArray()).filter((c) => c.batchId === batchId).map((c) => c.id)).delete();
  await db.lectures.where('id').anyOf((await db.lectures.toArray()).filter((l) => l.batchId === batchId).map((l) => l.id)).delete();
  const mats = (await db.materials.toArray()).filter((m) => m.batchId === batchId && !m.parseError);
  const folders = await db.folders.toArray();
  const groups = new Map<string, Material[]>();
  for (const m of mats) {
    const key = m.caseKey || m.id;
    groups.set(key, [...(groups.get(key) || []), m]);
  }
  const caseIds: string[] = [], lectureIds: string[] = [];
  const now = Date.now();
  for (const [key, ms] of groups) {
    const area = areaHint?.[key];
    const folderId = folders.find((f) => f.name === area)?.id;
    const onlyFolien = ms.every((m) => m.type === 'folien');
    if (onlyFolien) {
      const l: LectureRecord = {
        id: uid(), title: ms[0].title || ms[0].fileName, folderId, materialIds: ms.map((m) => m.id), batchId, demo: false,
        createdAt: now, updatedAt: now, steps: { overview: 'pending', vertiefung: 'pending', klausur: 'pending', wiederholung: 'pending' },
        stepErrors: {}, sections: [], klausur: [], fallbezug: [], quiz: [], favorite: false,
      };
      await db.lectures.add(l);
      lectureIds.push(l.id);
      continue;
    }
    const sv = ms.find((m) => m.type === 'sachverhalt');
    const lsg = ms.find((m) => m.type === 'skizze') || ms.find((m) => m.type === 'loesung');
    let kind: CaseRecord['loesungKind'] = 'keine';
    if (lsg) kind = lsg.type === 'loesung' ? 'ausformuliert' : 'skizze';
    const c: CaseRecord = {
      id: uid(), title: (sv || lsg || ms[0]).title || key, folderId, sachverhaltId: sv?.id, loesungId: lsg?.id,
      zusatzIds: ms.filter((m) => m !== sv && m !== lsg).map((m) => m.id), loesungKind: kind, selfDrafted: false, demo: false,
      batchId, createdAt: now, updatedAt: now,
      steps: { sachverhalt: sv ? 'pending' : 'skipped', gutachten: lsg ? 'pending' : 'skipped', merksaetze: 'pending' },
      stepErrors: {}, svSegments: [], sections: [], kommentar: '', favorite: false,
    };
    await db.cases.add(c);
    caseIds.push(c.id);
  }
  caseIds.forEach((id) => void processCase(id));
  lectureIds.forEach((id) => void processLecture(id));
  return { cases: caseIds, lectures: lectureIds };
}
export { AREAS };

// ---------------- Fall-Pipeline ----------------
export function processCase(caseId: string) {
  return runExclusive(caseId, async () => {
    const c = await db.cases.get(caseId);
    if (!c) return;
    if (c.steps.sachverhalt === 'pending' || c.steps.sachverhalt === 'error' || c.steps.sachverhalt === 'running') await stepSachverhalt(caseId);
    const c2 = (await db.cases.get(caseId))!;
    if (c2.steps.gutachten !== 'skipped' && c2.steps.gutachten !== 'done') await stepGutachten(caseId);
    const c3 = (await db.cases.get(caseId))!;
    if (c3.steps.merksaetze !== 'done') await stepMerksaetze(caseId);
  });
}

async function materialText(id?: string) {
  if (!id) return '';
  const m = await db.materials.get(id);
  return m ? m.pages.map((p) => p.text).join('\n\n') : '';
}

async function stepSachverhalt(caseId: string) {
  const c = (await db.cases.get(caseId))!;
  const sv = c.sachverhaltId ? await db.materials.get(c.sachverhaltId) : undefined;
  if (!sv) { await mutateCase(caseId, (x) => { x.steps.sachverhalt = 'skipped'; }); return; }
  await mutateCase(caseId, (x) => { x.steps.sachverhalt = 'running'; delete x.stepErrors.sachverhalt; });
  try {
    const paras = sachverhaltParagraphs(sv.pages);
    // Absätze in Pakete ≤ 3500 Zeichen bündeln
    const chunks: { i: number; de: string }[][] = [];
    let cur: { i: number; de: string }[] = [], len = 0;
    paras.forEach((p, i) => {
      if (len + p.de.length > 3500 && cur.length) { chunks.push(cur); cur = []; len = 0; }
      cur.push({ i, de: p.de }); len += p.de.length;
    });
    if (cur.length) chunks.push(cur);
    const out = new Map<number, { zh: string; hints: SvSegment['hints'] }>();
    let demo = false;
    await mapLimit(chunks, 3, async (chunk) => {
      const context = chunk[0].i > 0 ? paras.slice(Math.max(0, chunk[0].i - 2), chunk[0].i).map((p) => p.de).join('\n') : undefined;
      const res = await callTaskRetry<{ segments: { i: number; zh: string; hints?: SvSegment['hints'] }[] }>({ task: 'sachverhalt', segments: chunk, context });
      demo = demo || res.demo;
      for (const s of res.data.segments || []) out.set(Number(s.i), { zh: s.zh || '', hints: s.hints || [] });
    });
    const missing = paras.filter((_, i) => !out.has(i)).length;
    const segments: SvSegment[] = paras.map((p, i) => ({
      id: `sv-${i}`, de: p.de, page: p.page, zh: out.get(i)?.zh ?? '',
      hints: out.get(i)?.hints ?? [{ title: '⚠️ 待核对', text: '本段未收到翻译，请在“重试”中重新生成。' }],
    }));
    await mutateCase(caseId, (x) => {
      x.svSegments = segments;
      x.demo = x.demo || demo;
      x.steps.sachverhalt = missing ? 'error' : 'done';
      if (missing) x.stepErrors.sachverhalt = `${missing} Absatz/Absätze ohne Übersetzung`;
    });
  } catch (e) {
    await mutateCase(caseId, (x) => { x.steps.sachverhalt = 'error'; x.stepErrors.sachverhalt = (e as Error).message; });
  }
}

async function stepGutachten(caseId: string) {
  await mutateCase(caseId, (x) => { x.steps.gutachten = 'running'; delete x.stepErrors.gutachten; });
  try {
    let c = (await db.cases.get(caseId))!;
    const svText = await materialText(c.sachverhaltId);
    const lsgText = await materialText(c.loesungId);
    if (!c.sections.length) {
      let sections: GutachtenSection[] = [];
      if (c.loesungKind === 'skizze') {
        const res = await callTaskRetry<{ sections: { title: string; skizzeExcerpt: string }[] }>({ task: 'gliederung', skizze: lsgText });
        sections = res.data.sections.map((s, index) => ({ id: uid(), index, title: s.title, skizzeExcerpt: s.skizzeExcerpt, status: 'pending', units: [], attempts: 0 }));
      } else if (c.loesungKind === 'ausformuliert') {
        sections = groupAusformuliert(lsgText);
      } else if (c.selfDrafted) {
        sections = [{ id: uid(), index: 0, title: 'Gutachten (自拟)', skizzeExcerpt: '', status: 'pending', units: [], attempts: 0 }];
      }
      await mutateCase(caseId, (x) => { x.sections = sections; });
      c = (await db.cases.get(caseId))!;
    }
    const todo = c.sections.filter((s) => s.status !== 'done');
    await mapLimit(todo, 2, (s) => runSection(caseId, s.id, svText, lsgText));
    c = (await db.cases.get(caseId))!;
    const failed = c.sections.filter((s) => s.status === 'error').length;
    if (!failed && c.sections.length) {
      try {
        const outline = c.sections.flatMap((s) => s.units.map((u) => `${'  '.repeat(u.depth)}${u.marker} ${u.heading} — ${u.de.length} Zeichen${u.checks.length ? ` — ⚠️ ${u.checks.length}` : ''}`)).join('\n');
        const res = await callTaskRetry<{ kommentar: string }>({ task: 'kommentar', outline });
        await mutateCase(caseId, (x) => { x.kommentar = res.data.kommentar || ''; });
      } catch { /* Kommentar optional */ }
    }
    await mutateCase(caseId, (x) => {
      x.steps.gutachten = failed ? 'error' : 'done';
      if (failed) x.stepErrors.gutachten = `${failed} Abschnitt(e) fehlgeschlagen – einzeln wiederholen`;
    });
  } catch (e) {
    await mutateCase(caseId, (x) => { x.steps.gutachten = 'error'; x.stepErrors.gutachten = (e as Error).message; });
  }
}

function groupAusformuliert(text: string): GutachtenSection[] {
  const units = splitAusformuliert(text);
  const sections: GutachtenSection[] = [];
  let cur: typeof units = [], len = 0;
  const top = Math.min(...units.filter((u) => u.marker).map((u) => u.depth), 9);
  const flush = () => {
    if (!cur.length) return;
    sections.push({
      id: uid(), index: sections.length, title: `${cur[0].marker} ${cur[0].heading}`.trim() || 'Lösung', status: 'pending', attempts: 0,
      skizzeExcerpt: JSON.stringify(cur), // ausformulierte Einheiten (wortgetreu)
      units: [],
    });
    cur = []; len = 0;
  };
  for (const u of units) {
    if ((u.depth === top && u.marker && cur.length) || len + u.de.length > 7000) flush();
    cur.push(u); len += u.de.length;
  }
  flush();
  return sections;
}

const toSource = (s: string): UnitSource => (s === 'original' || s === 'ki-ergaenzt' ? s : 'ki-ausformuliert');
const toChecks = (x: unknown): Check[] => (Array.isArray(x) ? x.filter(Boolean).map((k: { text?: string; reason?: string } | string) => (typeof k === 'string' ? { text: k, reason: '' } : { text: k.text || '', reason: k.reason || '' })) : []);
const toArr = (x: unknown): string[] => (Array.isArray(x) ? x.map(String) : x ? [String(x)] : []);

async function runSection(caseId: string, sectionId: string, svText: string, lsgText: string) {
  await mutateCase(caseId, (x) => {
    const s = x.sections.find((s) => s.id === sectionId)!;
    s.status = 'running'; s.attempts++; delete s.error;
  });
  const c = (await db.cases.get(caseId))!;
  const section = c.sections.find((s) => s.id === sectionId)!;
  try {
    let units: GutachtenUnit[];
    let demo: boolean;
    if (c.loesungKind === 'ausformuliert') {
      const einheiten = (JSON.parse(section.skizzeExcerpt) as { marker: string; depth: number; heading: string; de: string }[]);
      const res = await callTaskRetry<{ units: { i: number; headingVorschlag?: string; zh: string; lernhinweis: string; originalNotes?: string[]; checks?: unknown }[] }>({
        task: 'ausformuliert', sachverhalt: svText, einheiten: einheiten.map((e, i) => ({ i, heading: `${e.marker} ${e.heading}`.trim(), de: e.de })),
      });
      demo = res.demo;
      units = einheiten.map((e, i) => {
        const r = res.data.units?.find((u) => Number(u.i) === i);
        return {
          id: uid(), marker: e.marker, depth: e.depth, heading: e.heading, de: e.de, zh: r?.zh || '', source: 'original',
          lernhinweis: [r?.lernhinweis, r?.headingVorschlag ? `建议的实质标题：${r.headingVorschlag}` : ''].filter(Boolean).join('\n\n'),
          originalNotes: toArr(r?.originalNotes), checks: toChecks(r?.checks), skizzeRef: '',
        };
      });
    } else {
      const res = await callTaskRetry<{ units: Partial<GutachtenUnit>[] }>({
        task: 'abschnitt', mode: c.loesungKind === 'skizze' ? 'skizze' : 'selbst', sachverhalt: svText, skizze: lsgText,
        section: { title: section.title, skizzeExcerpt: section.skizzeExcerpt },
      }, 1);
      demo = res.demo;
      if (!Array.isArray(res.data.units) || !res.data.units.length) throw new Error('Leere KI-Antwort');
      units = res.data.units.map((u) => ({
        id: uid(), marker: String(u.marker ?? ''), depth: Math.max(0, Math.min(5, Number(u.depth ?? 0))), heading: String(u.heading ?? ''),
        de: String(u.de ?? ''), zh: String(u.zh ?? ''), lernhinweis: String(u.lernhinweis ?? ''), source: c.loesungKind === 'skizze' ? toSource(String(u.source)) : 'ki-ergaenzt',
        originalNotes: toArr(u.originalNotes), checks: toChecks(u.checks), skizzeRef: String(u.skizzeRef ?? ''),
      }));
    }
    await mutateCase(caseId, (x) => {
      const s = x.sections.find((s) => s.id === sectionId)!;
      s.units = units; s.status = 'done';
      x.demo = x.demo || demo;
    });
  } catch (e) {
    await mutateCase(caseId, (x) => {
      const s = x.sections.find((s) => s.id === sectionId)!;
      s.status = 'error'; s.error = (e as Error).message;
    });
  }
}

async function stepMerksaetze(caseId: string) {
  await mutateCase(caseId, (x) => { x.steps.merksaetze = 'running'; delete x.stepErrors.merksaetze; });
  try {
    const c = (await db.cases.get(caseId))!;
    const folder = c.folderId ? await db.folders.get(c.folderId) : undefined;
    let text = c.sections.flatMap((s) => s.units.map((u) => `${u.marker} ${u.heading}\n${u.de}`)).join('\n\n');
    if (!text.trim()) text = c.svSegments.map((s) => s.de).join('\n\n');
    await extractMerksaetze(text, { kind: 'case', refId: c.id, title: c.title }, folder?.name || '');
    await mutateCase(caseId, (x) => { x.steps.merksaetze = 'done'; });
  } catch (e) {
    await mutateCase(caseId, (x) => { x.steps.merksaetze = 'error'; x.stepErrors.merksaetze = (e as Error).message; });
  }
}

/** Einzelnen Gutachten-Abschnitt wiederholen */
export function retrySection(caseId: string, sectionId: string) {
  return runExclusive(`${caseId}:${sectionId}`, async () => {
    const c = (await db.cases.get(caseId))!;
    await runSection(caseId, sectionId, await materialText(c.sachverhaltId), await materialText(c.loesungId));
    const after = (await db.cases.get(caseId))!;
    const failed = after.sections.filter((s) => s.status === 'error').length;
    await mutateCase(caseId, (x) => {
      x.steps.gutachten = failed ? 'error' : 'done';
      if (!failed) delete x.stepErrors.gutachten;
    });
  });
}

export async function retryStep(caseId: string, step: 'sachverhalt' | 'gutachten' | 'merksaetze', reset = false) {
  await mutateCase(caseId, (x) => {
    x.steps[step] = 'pending';
    if (step === 'gutachten' && reset) { x.sections = []; x.kommentar = ''; }
  });
  return processCase(caseId);
}

export async function startSelfDrafted(caseId: string) {
  await mutateCase(caseId, (x) => { x.selfDrafted = true; x.sections = []; x.steps.gutachten = 'pending'; });
  return processCase(caseId);
}

/** Nach Neustart der App: unterbrochene Jobs fortsetzen */
export async function resumeInterrupted() {
  for (const c of await db.cases.toArray()) {
    if (Object.values(c.steps).some((s) => s === 'running' || s === 'pending') || c.sections.some((s) => s.status === 'running')) {
      await mutateCase(c.id, (x) => { x.sections.forEach((s) => { if (s.status === 'running') s.status = 'pending'; }); });
      void processCase(c.id);
    }
  }
  for (const l of await db.lectures.toArray()) {
    if (Object.values(l.steps).some((s) => s === 'running' || s === 'pending')) void processLecture(l.id);
  }
}

// ---------------- Vorlesungs-Pipeline ----------------
async function lectureText(l: LectureRecord, pages?: number[]) {
  const mats = (await db.materials.bulkGet(l.materialIds)).filter(Boolean) as Material[];
  // Mehrere Dateien: Seiten fortlaufend, aber Dateiname im Marker
  return mats.map((m) => (mats.length > 1 ? `### ${m.fileName}\n` : '') + pagesWithMarkers(pages ? m.pages.filter((p) => pages.includes(p.page)) : m.pages)).join('\n\n');
}

export function processLecture(id: string) {
  return runExclusive(id, async () => {
    let l = await db.lectures.get(id);
    if (!l) return;
    const fullText = await lectureText(l);
    const markDemo = (part: string, demo: boolean) => mutateLecture(id, (x) => { x.demo = x.demo || demo; if (demo) x.demoParts = Array.from(new Set([...(x.demoParts || []), part])); });
    // 1) Überblick
    if (l.steps.overview !== 'done') {
      await mutateLecture(id, (x) => { x.steps.overview = 'running'; delete x.stepErrors.overview; });
      try {
        const res = await callTaskRetry<LectureRecord['overview']>({ task: 'vl-ueberblick', text: fullText.slice(0, 60000), title: l.title });
        const o = res.data!;
        await markDemo('overview', res.demo);
        await mutateLecture(id, (x) => {
          x.overview = o;
          x.sections = (o.struktur || []).map((s) => ({ id: uid(), title: s.title, pages: s.pages || [], status: 'pending', blocks: [] }));
          x.steps.overview = 'done';
        });
      } catch (e) {
        await mutateLecture(id, (x) => { x.steps.overview = 'error'; x.stepErrors.overview = (e as Error).message; });
        return;
      }
    }
    // 2) Vertiefung (kapitelweise)
    l = (await db.lectures.get(id))!;
    if (l.steps.vertiefung !== 'done') {
      await mutateLecture(id, (x) => { x.steps.vertiefung = 'running'; delete x.stepErrors.vertiefung; });
      await mapLimit(l.sections.filter((s) => s.status !== 'done'), 2, (s) => runLectureSection(id, s.id));
      l = (await db.lectures.get(id))!;
      const failed = l.sections.filter((s) => s.status === 'error').length;
      await mutateLecture(id, (x) => { x.steps.vertiefung = failed ? 'error' : 'done'; if (failed) x.stepErrors.vertiefung = `${failed} Kapitel fehlgeschlagen`; });
    }
    // 3) Klausurrelevanz + Fallbezug + Wiederholung
    l = (await db.lectures.get(id))!;
    if (l.steps.klausur !== 'done') {
      await mutateLecture(id, (x) => { x.steps.klausur = 'running'; delete x.stepErrors.klausur; });
      try {
        const vertiefung = l.sections.flatMap((s) => s.blocks.map((b) => `${b.heading}: ${b.de.slice(0, 400)}`)).join('\n').slice(0, 20000);
        const faelle = (await db.cases.toArray()).map((c) => `caseId=${c.id} „${c.title}“\n${c.sections.flatMap((s) => s.units.map((u) => `  unitId=${u.id} ${u.marker} ${u.heading}`)).join('\n')}`).join('\n').slice(0, 20000);
        const res = await callTaskRetry<Pick<LectureRecord, 'klausur' | 'fallbezug' | 'kategorien' | 'quiz'>>({ task: 'vl-klausur', text: fullText.slice(0, 40000), vertiefung, faelle });
        const cases = await db.cases.toArray();
        await markDemo('klausur', res.demo);
        await mutateLecture(id, (x) => {
          x.klausur = res.data.klausur || [];
          // Nur tatsächlich existierende Fälle verlinken
          x.fallbezug = (res.data.fallbezug || []).map((f) => {
            const c = cases.find((c) => c.id === f.caseId);
            return c ? { ...f, caseTitle: c.title } : { ...f, caseId: undefined, unitId: undefined };
          });
          x.kategorien = res.data.kategorien;
          x.quiz = res.data.quiz || [];
          x.steps.klausur = 'done';
        });
      } catch (e) {
        await mutateLecture(id, (x) => { x.steps.klausur = 'error'; x.stepErrors.klausur = (e as Error).message; });
      }
    }
    // 4) Wiederholung: "建议背诵" → Merksätze
    l = (await db.lectures.get(id))!;
    if (l.steps.wiederholung !== 'done') {
      await mutateLecture(id, (x) => { x.steps.wiederholung = 'running'; delete x.stepErrors.wiederholung; });
      try {
        const folder = l.folderId ? await db.folders.get(l.folderId) : undefined;
        const text = l.sections.flatMap((s) => s.blocks.map((b) => `[S. ${b.pages.join(', ')}] ${b.heading}\n${b.de}`)).join('\n\n')
          + (l.kategorien?.auswendig?.length ? `\n\nAls „建议背诵“ markiert:\n${l.kategorien.auswendig.join('\n')}` : '');
        await extractMerksaetze(text, { kind: 'lecture', refId: l.id, title: l.title }, folder?.name || l.overview?.gebiet || '');
        await mutateLecture(id, (x) => { x.steps.wiederholung = 'done'; });
      } catch (e) {
        await mutateLecture(id, (x) => { x.steps.wiederholung = 'error'; x.stepErrors.wiederholung = (e as Error).message; });
      }
    }
  });
}

async function runLectureSection(lectureId: string, sectionId: string) {
  await mutateLecture(lectureId, (x) => { const s = x.sections.find((s) => s.id === sectionId)!; s.status = 'running'; delete s.error; });
  const l = (await db.lectures.get(lectureId))!;
  const s = l.sections.find((s) => s.id === sectionId)!;
  try {
    const text = await lectureText(l, s.pages.length ? s.pages : undefined);
    const res = await callTaskRetry<{ blocks: LectureSection['blocks'] }>({ task: 'vl-vertiefung', chapter: { title: s.title, text: text.slice(0, 30000) } }, 1);
    await mutateLecture(lectureId, (x) => {
      const t = x.sections.find((t) => t.id === sectionId)!;
      t.blocks = (res.data.blocks || []).map((b) => ({ ...b, id: uid(), pages: b.pages || [], mark: b.mark || 'ki-ausformuliert' }));
      t.status = 'done';
      x.demo = x.demo || res.demo;
      if (res.demo) x.demoParts = Array.from(new Set([...(x.demoParts || []), 'vertiefung']));
    });
  } catch (e) {
    await mutateLecture(lectureId, (x) => { const t = x.sections.find((t) => t.id === sectionId)!; t.status = 'error'; t.error = (e as Error).message; });
  }
}

export function retryLectureSection(lectureId: string, sectionId: string) {
  return runExclusive(`${lectureId}:${sectionId}`, async () => {
    await runLectureSection(lectureId, sectionId);
    const l = (await db.lectures.get(lectureId))!;
    const failed = l.sections.filter((s) => s.status === 'error').length;
    await mutateLecture(lectureId, (x) => { x.steps.vertiefung = failed ? 'error' : 'done'; if (!failed) delete x.stepErrors.vertiefung; });
  });
}

export async function retryLectureStep(id: string, step: keyof LectureRecord['steps']) {
  await mutateLecture(id, (x) => {
    x.steps[step] = 'pending';
    if (step === 'overview') { x.sections = []; x.steps.vertiefung = 'pending'; }
  });
  return processLecture(id);
}

/** Heuristik: ist der Text eher ausformuliert? (für manuelle Typwahl im UI) */
export const looksAusformuliert = (text: string) => proseRatio(text) > 0.35;
