// Heuristische Dateiklassifikation und Paarung (läuft immer; KI verfeinert, wenn konfiguriert)
import type { MaterialType } from './types';
import { proseRatio } from './skizze';

export interface ClassifyInput {
  index: number;
  fileName: string;
  text: string; // erste Seiten
  pageCount: number;
  isSlides: boolean;
}

export interface ClassifyResult {
  index: number;
  type: MaterialType;
  caseKey: string;
  title: string;
  area?: string;
  confidence: number;
}

const norm = (s: string) =>
  s.toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/ß/g, 'ss');

export function guessType(fileName: string, text: string, isSlides: boolean): { type: MaterialType; confidence: number } {
  const f = norm(fileName);
  const t = norm(text.slice(0, 4000));
  if (isSlides) return { type: 'folien', confidence: 0.85 };
  if (/(skizze|losungsskizze|loesungsskizze|gliederung|outline)/.test(f)) return { type: 'skizze', confidence: 0.9 };
  if (/(sachverhalt|\bsv\b|aufgabe|angabe|_sv|sv_)/.test(f)) return { type: 'sachverhalt', confidence: 0.9 };
  if (/(folie|vorlesung|skript|slides|vl\d|vl_|vl-|praesentation)/.test(f)) return { type: 'folien', confidence: 0.85 };
  if (/(beachte|hinweis|zusatz|erganzung|ergaenzung|anhang)/.test(f)) return { type: 'zusatz', confidence: 0.7 };
  const isLsg = /(losung|loesung|\blsg|musterlosung|solution)/.test(f) || /^\s*(musterlosung|losung|losungsvorschlag|losungsskizze)/.test(t);
  if (isLsg) {
    const r = proseRatio(text);
    return { type: r > 0.35 ? 'loesung' : 'skizze', confidence: 0.75 };
  }
  // Inhalt
  if (/(bearbeitervermerk|fallfrage|wie ist die rechtslage|hat .{1,40} einen anspruch\s*\?|kann .{1,60} verlangen\s*\?)/.test(t) && t.length < 8000)
    return { type: 'sachverhalt', confidence: 0.7 };
  if (/(anspruch .{0,60} aus §|anspruchsgrundlage|zwischenergebnis|\(\+\)|\(-\))/.test(t)) {
    const r = proseRatio(text);
    return { type: r > 0.35 ? 'loesung' : 'skizze', confidence: 0.6 };
  }
  return { type: 'unbekannt', confidence: 0.3 };
}

const STOP = new Set(['sachverhalt', 'sv', 'losung', 'loesung', 'lsg', 'skizze', 'losungsskizze', 'musterlosung', 'pdf', 'docx', 'pptx', 'final', 'neu', 'und', 'der', 'die', 'das', 'zu', 'ag', 'v1', 'v2']);

export function fileTokens(fileName: string): string[] {
  return norm(fileName.replace(/\.[a-z0-9]+$/i, ''))
    .split(/[^a-z0-9]+/)
    .filter((w) => w && !STOP.has(w));
}

function caseNumber(fileName: string): string | null {
  const m = norm(fileName).match(/(?:fall|case|klausur|aufgabe)\s*[_\- ]?\s*(\d+)/);
  return m ? m[1] : null;
}

function nameTokens(text: string): Set<string> {
  // Großgeschriebene Personen / Einzelbuchstaben (A, B, K, V) und Gegenstände
  const s = new Set<string>();
  for (const m of text.slice(0, 6000).matchAll(/\b([A-ZÄÖÜ][a-zäöüß]{3,}|[A-Z])\b/g)) s.add(m[1]);
  return s;
}

function jaccard(a: Set<string>, b: Set<string>) {
  if (!a.size || !b.size) return 0;
  let i = 0;
  a.forEach((x) => b.has(x) && i++);
  return i / (a.size + b.size - i);
}

/** Paart Dateien zu Fällen: gleiche Fallnummer > Dateinamen-Token > Personen/Gegenstände im Text */
export function pairFiles(items: ClassifyInput[], types: MaterialType[]): string[] {
  const keys: string[] = items.map(() => '');
  const caseLike = items.map((_, i) => ['sachverhalt', 'loesung', 'skizze', 'zusatz', 'unbekannt'].includes(types[i]));
  const names = items.map((it) => nameTokens(it.text));
  const toks = items.map((it) => new Set(fileTokens(it.fileName)));
  // 1) Fallnummer
  items.forEach((it, i) => {
    if (!caseLike[i]) return;
    const n = caseNumber(it.fileName);
    if (n) keys[i] = `fall-${n}`;
  });
  // 2) Sachverhalte als Anker
  const anchors = items.map((_, i) => i).filter((i) => types[i] === 'sachverhalt');
  anchors.forEach((i) => { if (!keys[i]) keys[i] = `fall-${fileTokens(items[i].fileName).join('-') || i}`; });
  items.forEach((it, i) => {
    if (!caseLike[i] || keys[i]) return;
    let best = -1, score = 0;
    for (const a of anchors) {
      const s = jaccard(toks[i], toks[a]) * 2 + jaccard(names[i], names[a]);
      if (s > score) { score = s; best = a; }
    }
    if (best >= 0 && score > 0.15) keys[i] = keys[best];
    else if (anchors.length === 1) keys[i] = keys[anchors[0]];
    else keys[i] = `fall-${fileTokens(it.fileName).join('-') || i}`;
  });
  items.forEach((it, i) => {
    if (!caseLike[i]) keys[i] = `vl-${fileTokens(it.fileName).join('-') || i}`;
  });
  return keys;
}

export function classifyHeuristic(items: ClassifyInput[]): ClassifyResult[] {
  const guesses = items.map((it) => guessType(it.fileName, it.text, it.isSlides));
  const keys = pairFiles(items, guesses.map((g) => g.type));
  return items.map((it, i) => ({
    index: it.index,
    type: guesses[i].type,
    caseKey: keys[i],
    title: titleFromKey(it.fileName, guesses[i].type),
    confidence: guesses[i].confidence,
  }));
}

function titleFromKey(fileName: string, type: MaterialType) {
  const base = fileName.replace(/\.[a-z0-9]+$/i, '').replace(/[_]+/g, ' ');
  const cleaned = base.replace(/\b(Sachverhalt|SV|Lösungsskizze|Loesungsskizze|Lösung|Loesung|Lsg\.?|Skizze|Musterlösung)\b/gi, '').replace(/\s*[-–]\s*$/, '').replace(/\s{2,}/g, ' ').trim();
  return type === 'folien' ? base : cleaned || base;
}
