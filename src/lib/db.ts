import Dexie, { type Table } from 'dexie';
import type {
  Annotation, BlobRow, Bookmark, CaseRecord, ConceptCache, Folder, LectureRecord,
  Material, Merksatz, MerksatzProposal, Progress, Settings,
} from './types';

export class FalltrainingDB extends Dexie {
  materials!: Table<Material, string>;
  blobs!: Table<BlobRow, string>;
  folders!: Table<Folder, string>;
  cases!: Table<CaseRecord, string>;
  lectures!: Table<LectureRecord, string>;
  merksaetze!: Table<Merksatz, string>;
  proposals!: Table<MerksatzProposal, string>;
  annotations!: Table<Annotation, string>;
  bookmarks!: Table<Bookmark, string>;
  progress!: Table<Progress, string>;
  settings!: Table<Settings, string>;
  concepts!: Table<ConceptCache, string>;

  constructor() {
    super('falltraining');
    this.version(1).stores({
      materials: 'id, type, caseKey, folderId, createdAt',
      blobs: 'id',
      folders: 'id, parentId, order',
      cases: 'id, folderId, updatedAt, createdAt',
      lectures: 'id, folderId, updatedAt, createdAt',
      merksaetze: 'id, conceptKey, area, nextReview, kind',
      proposals: 'id, createdAt',
      annotations: 'id, targetId, anchorId, createdAt',
      bookmarks: 'id, targetId, createdAt',
      progress: 'id, updatedAt',
      settings: 'id',
      concepts: 'id',
    });
  }
}

export const db = new FalltrainingDB();

export const DEFAULT_FOLDERS = [
  'BGB AT', 'Schuldrecht AT', 'Schuldrecht BT', 'Sachenrecht', 'Familienrecht',
  'Erbrecht', 'ZPO', 'Strafrecht', 'Öffentliches Recht',
];

export const DEFAULT_SETTINGS: Settings = {
  id: 'settings',
  uiLang: 'de',
  theme: 'light',
  fontFamily: 'serif',
  fontSize: 19,
  lineHeight: 1.7,
  readingWidth: 70,
  hideChinese: false,
  readingMode: 'lern',
  sidebarCollapsed: false,
};

export async function ensureDefaults() {
  await db.transaction('rw', db.folders, db.settings, async () => {
    if ((await db.folders.count()) === 0) {
      await db.folders.bulkAdd(DEFAULT_FOLDERS.map((name, i) => ({ id: uid(), name, order: i })));
    }
    if (!(await db.settings.get('settings'))) await db.settings.put(DEFAULT_SETTINGS);
  });
  // Persistenten Speicher anfragen (Safari räumt sonst ggf. auf)
  try { await navigator.storage?.persist?.(); } catch { /* ignore */ }
}

export function uid() {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) return crypto.randomUUID();
  return Math.random().toString(36).slice(2) + Date.now().toString(36);
}

export async function getSettings(): Promise<Settings> {
  return (await db.settings.get('settings')) ?? DEFAULT_SETTINGS;
}

export async function updateSettings(patch: Partial<Settings>) {
  const s = await getSettings();
  await db.settings.put({ ...s, ...patch, id: 'settings' });
}

export async function deleteAllData() {
  await db.transaction('rw', db.tables, async () => {
    for (const t of db.tables) await t.clear();
  });
  await ensureDefaults();
}
