// Zentrale Datentypen der App (in IndexedDB gespeichert)

export type MaterialType =
  | 'sachverhalt'
  | 'loesung' // ausformulierte Lösung
  | 'skizze' // Lösungsskizze
  | 'zusatz' // Ergänzungsmaterial
  | 'folien' // Vorlesungsfolien / Skript
  | 'markdown' // fertig aufbereitete Markdown-Datei (Import ohne KI)
  | 'unbekannt';

export interface Page {
  page: number; // Originalseite (1-basiert) bzw. Folie
  text: string;
  headings?: { level: number; text: string }[];
}

export interface Material {
  id: string;
  fileName: string;
  mime: string;
  size: number;
  type: MaterialType;
  typeSource: 'heuristik' | 'ki' | 'manuell';
  caseKey?: string; // Paarungsschlüssel
  title?: string;
  pages: Page[];
  ocr: boolean;
  blobId: string; // Originaldatei in Tabelle blobs
  folderId?: string;
  createdAt: number;
  parseError?: string;
  batchId?: string;
}

export interface BlobRow {
  id: string;
  blob: Blob;
}

export interface Folder {
  id: string;
  name: string;
  parentId?: string;
  order: number;
}

export interface Hint {
  title: string;
  text: string;
}

export interface SvSegment {
  id: string;
  de: string; // Originaltext, unverändert
  zh: string;
  hints: Hint[]; // 💡 Verständnishinweise
  page?: number;
}

export interface Check {
  // ⚠️ zu prüfen
  text: string;
  reason: string;
}

export type UnitSource = 'original' | 'ki-ausformuliert' | 'ki-ergaenzt' | 'import';

export interface GutachtenUnit {
  id: string;
  marker: string; // "A." "I." "1." "a)" "aa)" "(1)"
  depth: number; // 0..5
  heading: string; // substantieller Titel (Deutsch)
  de: string; // deutscher Gutachtentext (Absätze durch \n\n)
  zh: string;
  lernhinweis: string;
  source: UnitSource;
  originalNotes: string[]; // 📎 原解析补充（中文转述）
  checks: Check[];
  skizzeRef: string; // 🔎 zugehöriger Skizzentext
}

export type StepStatus = 'pending' | 'running' | 'done' | 'error' | 'skipped';

export interface GutachtenSection {
  id: string;
  index: number;
  title: string; // z.B. "A. Anspruch der B gegen D aus § 985 BGB"
  skizzeExcerpt: string;
  status: StepStatus;
  error?: string;
  units: GutachtenUnit[];
  attempts: number;
}

export interface CaseRecord {
  id: string;
  title: string;
  folderId?: string;
  sachverhaltId?: string;
  loesungId?: string; // Lösung oder Skizze
  zusatzIds: string[];
  loesungKind?: 'skizze' | 'ausformuliert' | 'keine' | 'import';
  importFile?: string; // Dateiname bei Markdown-Import
  selfDrafted: boolean; // 自拟 Gutachten
  batchId?: string;
  demo: boolean;
  createdAt: number;
  updatedAt: number;
  steps: {
    sachverhalt: StepStatus;
    gutachten: StepStatus;
    merksaetze: StepStatus;
  };
  stepErrors: Partial<Record<'sachverhalt' | 'gutachten' | 'merksaetze', string>>;
  svSegments: SvSegment[];
  sections: GutachtenSection[];
  kommentar: string; // 点评
  favorite: boolean;
}

export interface LectureSection {
  id: string;
  title: string;
  pages: number[];
  status: StepStatus;
  error?: string;
  blocks: LectureBlock[];
}

export type LectureMark = 'original' | 'ki-ausformuliert' | 'ki-ergaenzt'; // 📄 ✍️ ➕

export interface LectureBlock {
  id: string;
  kind: string; // Definition, Voraussetzungen, Rechtsfolge, …
  heading: string;
  de: string;
  zh: string;
  mark: LectureMark;
  pages: number[];
}

export interface LectureOverview {
  gebiet: string;
  kernthemen: string[];
  struktur: { title: string; pages: number[]; beschreibung: string }[];
  zusammenhang: string;
}

export interface KlausurItem {
  thema: string;
  schema: string;
  wann: string;
  einleitung: string;
  subsumtion: string;
  fehler: string[];
  verwechslung: string[];
  pages: number[];
}

export interface Fallbezug {
  thema: string;
  caseId?: string;
  caseTitle?: string;
  unitId?: string;
  erklaerung: string;
  miniFall?: { sachverhalt: string; loesung: string }; // 自拟 Mini-Fall
}

export interface QuizItem {
  frage: string;
  antwort: string;
  typ: string;
}

export interface LectureRecord {
  id: string;
  title: string;
  folderId?: string;
  materialIds: string[];
  batchId?: string;
  demo: boolean;
  createdAt: number;
  updatedAt: number;
  steps: { overview: StepStatus; vertiefung: StepStatus; klausur: StepStatus; wiederholung: StepStatus };
  stepErrors: Record<string, string>;
  overview?: LectureOverview;
  sections: LectureSection[];
  klausur: KlausurItem[];
  fallbezug: Fallbezug[];
  kategorien?: { verstehen: string[]; auswendig: string[]; fallUebung: string[]; verwechslung: string[] };
  quiz: QuizItem[];
  favorite: boolean;
  demoParts?: string[]; // Schritte, die im Demo-Modus erzeugt wurden
}

export interface MerksatzSource {
  kind: 'case' | 'lecture' | 'manuell';
  refId?: string;
  title: string;
  page?: number | string;
}

export interface MerksatzVariant {
  id: string;
  sentenceDe: string;
  source: MerksatzSource;
  addedAt: number;
}

export interface Merksatz {
  id: string;
  kind: 'definition' | 'meinung';
  concept: string; // deutscher Begriff
  conceptKey: string; // normalisiert
  sentenceDe: string; // Hauptversion
  zh: string;
  norms: string[];
  area: string;
  sources: MerksatzSource[];
  variants: MerksatzVariant[];
  reasoning: string; // 取舍理由
  mastery: number; // 0..5
  interval: number; // Tage
  ease: number;
  nextReview: number; // timestamp
  createdAt: number;
  updatedAt: number;
}

// Vorschlag, der noch vom Nutzer bestätigt werden muss (keine stille Ersetzung)
export interface MerksatzProposal {
  id: string;
  candidate: {
    kind: 'definition' | 'meinung';
    concept: string;
    sentenceDe: string;
    zh: string;
    norms: string[];
    area: string;
    source: MerksatzSource;
  };
  matchId?: string; // existierender Eintrag mit gleichem Begriff
  recommendation: 'neu' | 'kandidat' | 'bestehend';
  comparison: string; // Vergleich (中文)
  reasoning: string;
  createdAt: number;
  demo: boolean;
}

export interface Annotation {
  id: string;
  targetType: 'case' | 'lecture';
  targetId: string;
  anchorId: string; // Unit/Segment-ID
  quote: string;
  note: string;
  createdAt: number;
}

export interface Bookmark {
  id: string;
  targetType: 'case' | 'lecture' | 'unit';
  targetId: string;
  anchorId?: string;
  label: string;
  createdAt: number;
}

export interface Progress {
  id: string; // `${type}:${id}`
  targetType: 'case' | 'lecture';
  targetId: string;
  anchorId: string;
  tab?: string;
  updatedAt: number;
}

export interface ConceptCache {
  id: string; // conceptKey
  concept: string;
  schema?: string;
  updatedAt: number;
}

export type ReadingMode = 'deutsch' | 'bilingual' | 'lern' | 'vergleich';

export interface Settings {
  id: 'settings';
  uiLang: 'de' | 'zh';
  theme: 'light' | 'dark' | 'system';
  fontFamily: 'serif' | 'sans';
  fontSize: number;
  lineHeight: number;
  readingWidth: number; // ch
  hideChinese: boolean;
  readingMode: ReadingMode;
  sidebarCollapsed: boolean;
}
