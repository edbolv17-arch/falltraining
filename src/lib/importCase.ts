'use client';
import { db, uid } from './db';
import { parseMarkdownCase } from './mdimport';
import { proposeMerksatz } from './merksaetze';
import type { CaseRecord } from './types';

export interface MdImportResult {
  fileName: string;
  caseId?: string;
  updated: boolean;
  units: number;
  svSegments: number;
  merksaetze: number;
  warnings: string[];
  error?: string;
}

export const isMarkdownFile = (f: File) => /\.(md|markdown)$/i.test(f.name) || f.type === 'text/markdown';

/**
 * Importiert eine fertig aufbereitete Markdown-Datei als Fall – ohne KI.
 * Eine erneut hochgeladene Datei gleichen Namens aktualisiert den bestehenden Fall
 * (Ordner, Favorit, Notizen und Leseposition bleiben erhalten).
 */
export async function importMarkdownFile(file: File): Promise<MdImportResult> {
  try {
    const text = await file.text();
    const parsed = parseMarkdownCase(text, file.name);
    const now = Date.now();
    const existing = (await db.cases.toArray()).find((c) => c.importFile === file.name);
    const blobId = uid();
    await db.blobs.put({ id: blobId, blob: file });
    const materialId = uid();
    await db.materials.put({
      id: materialId, fileName: file.name, mime: 'text/markdown', size: file.size, type: 'markdown', typeSource: 'manuell',
      pages: [{ page: 1, text }], ocr: false, blobId, createdAt: now,
    });
    if (existing?.loesungId) {
      const old = await db.materials.get(existing.loesungId);
      if (old) { await db.blobs.delete(old.blobId); await db.materials.delete(old.id); }
    }
    const record: CaseRecord = {
      id: existing?.id ?? uid(),
      title: existing?.title && existing.title !== parsed.title ? existing.title : parsed.title,
      folderId: existing?.folderId,
      loesungId: materialId,
      zusatzIds: [],
      loesungKind: 'import',
      importFile: file.name,
      selfDrafted: false,
      demo: false,
      createdAt: existing?.createdAt ?? now,
      updatedAt: now,
      steps: { sachverhalt: parsed.svSegments.length ? 'done' : 'skipped', gutachten: parsed.units.length ? 'done' : 'skipped', merksaetze: 'done' },
      stepErrors: {},
      svSegments: parsed.svSegments,
      sections: parsed.units.length ? [{ id: 'import', index: 0, title: 'Gutachten', skizzeExcerpt: '', status: 'done', units: parsed.units, attempts: 0 }] : [],
      kommentar: parsed.kommentar,
      favorite: existing?.favorite ?? false,
    };
    await db.cases.put(record);
    // Merksätze aus einem „## Merksätze“-Abschnitt → wie immer erst „Zu prüfen“
    for (const m of parsed.merksaetze) {
      await proposeMerksatz({ ...m, area: '', source: { kind: 'case', refId: record.id, title: record.title } }).catch(() => undefined);
    }
    return { fileName: file.name, caseId: record.id, updated: !!existing, units: parsed.units.length, svSegments: parsed.svSegments.length, merksaetze: parsed.merksaetze.length, warnings: parsed.warnings };
  } catch (e) {
    return { fileName: file.name, updated: false, units: 0, svSegments: 0, merksaetze: 0, warnings: [], error: (e as Error).message };
  }
}
