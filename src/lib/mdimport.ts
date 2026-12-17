// Markdown-Import ohne KI: liest fertig aufbereitete Fälle (Format wie Export 5.6) ein.
// Deutsch = normale Absätze; Übersetzung und Erläuterungen in <details><summary>…</summary> … </details>.
import { detectMarker } from './skizze';
import type { Check, GutachtenUnit, Hint, SvSegment, UnitSource } from './types';

export interface ImportedMerksatz { concept: string; sentenceDe: string; zh: string; norms: string[]; kind: 'definition' | 'meinung' }

export interface ParsedCase {
  title: string;
  svSegments: SvSegment[];
  units: GutachtenUnit[];
  kommentar: string;
  merksaetze: ImportedMerksatz[];
  warnings: string[];
}

type Block =
  | { t: 'h'; level: number; text: string }
  | { t: 'p'; text: string }
  | { t: 'd'; summary: string; body: string };

type Kind = 'zh' | 'lern' | 'notes' | 'checks' | 'skizze' | 'kommentar' | 'other';

export function summaryKind(summary: string): Kind {
  const s = summary.replace(/<[^>]+>/g, '').trim();
  if (/中文|chinesisch|翻译|übersetzung/i.test(s)) return 'zh';
  if (/📎|原解析|补充说明/.test(s)) return 'notes';
  if (/⚠️|⚠|待核对|zu prüfen/i.test(s)) return 'checks';
  if (/🔎|skizze/i.test(s)) return 'skizze';
  if (/点评|kommentar/i.test(s)) return 'kommentar';
  if (/💡|lernhinweis|理解提示|提示|讲解|解释/i.test(s)) return 'lern';
  return 'other';
}

/** Zerlegt Markdown in Überschriften, Absätze und <details>-Blöcke */
export function tokenize(md: string): Block[] {
  const lines = md.replace(/\r\n?/g, '\n').split('\n');
  const blocks: Block[] = [];
  let i = 0;
  // YAML-Frontmatter überspringen
  if (lines[0]?.trim() === '---') { const end = lines.indexOf('---', 1); if (end > 0) i = end + 1; }
  let para: string[] = [];
  const flush = () => {
    if (!para.length) return;
    const text = joinPara(para);
    if (text.trim()) blocks.push({ t: 'p', text });
    para = [];
  };
  while (i < lines.length) {
    const line = lines[i];
    const trimmed = line.trim();
    // <details> … </details> (auch mehrzeilig, auch mit Text in derselben Zeile)
    if (/^<details[\s>]/i.test(trimmed)) {
      flush();
      const buf: string[] = [];
      let depth = 0;
      for (; i < lines.length; i++) {
        buf.push(lines[i]);
        depth += (lines[i].match(/<details[\s>]/gi) || []).length - (lines[i].match(/<\/details>/gi) || []).length;
        if (depth <= 0) break;
      }
      i++;
      const raw = buf.join('\n');
      const sm = raw.match(/<summary[^>]*>([\s\S]*?)<\/summary>/i);
      const summary = sm ? sm[1].trim() : '';
      let body = sm ? raw.slice(raw.indexOf(sm[0]) + sm[0].length) : raw.replace(/^<details[^>]*>/i, '');
      body = body.replace(/<\/details>\s*$/i, '').trim();
      blocks.push({ t: 'd', summary, body });
      continue;
    }
    // Codeblock außerhalb von details: als Absatz übernehmen
    if (trimmed.startsWith('```')) {
      flush();
      const buf: string[] = [];
      for (i++; i < lines.length && !lines[i].trim().startsWith('```'); i++) buf.push(lines[i]);
      i++;
      blocks.push({ t: 'p', text: buf.join('\n') });
      continue;
    }
    const h = trimmed.match(/^(#{1,6})\s+(.+?)\s*#*$/);
    if (h) { flush(); blocks.push({ t: 'h', level: h[1].length, text: stripInline(h[2]) }); i++; continue; }
    if (!trimmed) { flush(); i++; continue; }
    if (/^(-{3,}|\*{3,}|_{3,})$/.test(trimmed)) { flush(); i++; continue; }
    // Hinweise aus dem eigenen Export (自拟 / 演示) nicht als Gutachtentext übernehmen
    if (/^>\s*(自拟|演示)/.test(trimmed)) { i++; continue; }
    para.push(line.replace(/^>\s?/, ''));
    i++;
  }
  flush();
  return blocks;
}

function joinPara(lines: string[]) {
  // Listen behalten Zeilenumbrüche, Fließtext wird zusammengefügt
  if (lines.some((l) => /^\s*([-*+]|\d+[.)])\s+/.test(l))) return lines.map((l) => l.trimEnd()).join('\n');
  return lines.map((l) => l.trim()).join(' ').replace(/\s{2,}/g, ' ');
}

const stripInline = (s: string) => s.replace(/\*\*(.+?)\*\*/g, '$1').replace(/(^|\s)\*(\S.*?)\*(?=\s|$)/g, '$1$2').replace(/`([^`]+)`/g, '$1').trim();

function listItems(body: string): string[] {
  const items = body.split('\n').filter((l) => /^\s*([-*+•]|\d+[.)])\s+/.test(l)).map((l) => l.replace(/^\s*([-*+•]|\d+[.)])\s+/, '').trim());
  return items.length ? items : body.trim() ? [body.trim()] : [];
}

function parseChecks(body: string): Check[] {
  return listItems(body).map((l) => {
    const m = l.match(/^\*\*(.+?)\*\*\s*[：:—–-]\s*(.*)$/) || l.match(/^(.+?)\s*[：:]\s*(.+)$/) || l.match(/^(.+?)\s+[—–]\s+(.+)$/);
    return m ? { text: stripInline(m[1]), reason: m[2].trim() } : { text: stripInline(l), reason: '' };
  });
}

const SOURCE_BY_LABEL: Record<string, UnitSource> = { '学校原文': 'original', 'AI 扩写': 'ki-ausformuliert', 'AI 补充': 'ki-ergaenzt', '导入': 'import' };

function hash(s: string) {
  let h = 5381;
  for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0;
  return (h >>> 0).toString(36);
}

const END = '(?![\\p{L}\\p{N}])';
const SECTION_RE = {
  sv: new RegExp(`^(sachverhalt|案情|案件事实|sv)${END}`, 'iu'),
  gutachten: new RegExp(`^(gutachten|lösung|loesung|musterlösung|答案)${END}`, 'iu'),
  merk: new RegExp(`^(merksätze|merksaetze|merksatz|背诵|背诵库|definitionen)`, 'iu'),
  kommentar: new RegExp(`^(点评|kommentar|anmerkungen)${END}`, 'iu'),
};

export function parseMarkdownCase(md: string, fileName: string): ParsedCase {
  const blocks = tokenize(md);
  const warnings: string[] = [];
  let title = '';
  let mode: 'sv' | 'gutachten' | 'merk' | 'kommentar' = 'gutachten';
  const sv: SvSegment[] = [];
  const raw: (GutachtenUnit & { level: number; marked: boolean })[] = [];
  const merk: ImportedMerksatz[] = [];
  const kommentar: string[] = [];
  const seen = new Map<string, number>();
  let sawSvHeading = false;

  const newUnit = (marker: string, depth: number, heading: string, level: number, marked: boolean) => {
    const key = hash(`${marker}|${heading}`);
    const n = seen.get(key) ?? 0;
    seen.set(key, n + 1);
    raw.push({ id: `h-${key}-${n}`, marker, depth, heading, de: '', zh: '', lernhinweis: '', source: 'import', originalNotes: [], checks: [], skizzeRef: '', level, marked });
  };
  const current = () => {
    if (!raw.length) newUnit('', 0, '', 2, false);
    return raw[raw.length - 1];
  };
  const add = (a: string, b: string) => (a ? `${a}\n\n${b}` : b);

  for (const b of blocks) {
    if (b.t === 'h') {
      const plain = b.text.replace(/^[^\p{L}\p{N}§]+/u, '');
      const marker = detectMarker(b.text);
      const isSection = !marker && b.level <= 2 && Object.values(SECTION_RE).some((r) => r.test(plain));
      if (b.level === 1 && !title && !marker && !isSection) { title = b.text; continue; }
      if (isSection) {
        if (SECTION_RE.sv.test(plain)) { mode = 'sv'; sawSvHeading = true; continue; }
        if (SECTION_RE.gutachten.test(plain)) { mode = 'gutachten'; continue; }
        if (SECTION_RE.merk.test(plain)) { mode = 'merk'; continue; }
        if (SECTION_RE.kommentar.test(plain)) { mode = 'kommentar'; continue; }
      }
      if (mode === 'sv') {
        // Zwischenüberschriften im Sachverhalt (z.B. „### Bearbeitervermerk“) bleiben Teil des Sachverhalts
        if (!marker && b.level >= 3) { sv.push({ id: `sv-${sv.length}`, de: b.text, zh: '', hints: [] }); continue; }
        mode = 'gutachten'; // Gliederungsüberschrift nach dem Sachverhalt beginnt das Gutachten
      }
      if (mode === 'merk') {
        merk.push({ concept: marker ? marker.rest : b.text, sentenceDe: '', zh: '', norms: [], kind: /meinung|streit|ansicht|观点|争议/i.test(b.text) ? 'meinung' : 'definition' });
        continue;
      }
      if (mode === 'kommentar') { kommentar.push(`**${b.text}**`); continue; }
      if (marker) newUnit(marker.marker, marker.depth, marker.rest, b.level, true);
      else newUnit('', 0, b.text, b.level, false);
      continue;
    }

    if (b.t === 'p') {
      if (mode === 'sv') { sv.push({ id: `sv-${sv.length}`, de: b.text, zh: '', hints: [] }); continue; }
      if (mode === 'kommentar') { kommentar.push(b.text); continue; }
      if (mode === 'merk') {
        const m = merk[merk.length - 1];
        if (!m) continue;
        const norms = b.text.match(/^(?:Normen?|Vorschriften?|法条)\s*[:：]\s*(.+)$/i);
        if (norms) m.norms = norms[1].split(/[,;，；]/).map((x) => x.trim()).filter(Boolean);
        else if (!m.sentenceDe) m.sentenceDe = b.text.replace(/^[-*•]\s+/, '');
        else m.sentenceDe = add(m.sentenceDe, b.text);
        continue;
      }
      const u = current();
      u.de = add(u.de, b.text);
      continue;
    }

    // details
    const kind = summaryKind(b.summary);
    const body = b.body;
    if (kind === 'kommentar' || mode === 'kommentar') {
      // Abgeleitete ⚠️-Zusammenfassung aus dem eigenen Export nicht doppelt übernehmen
      kommentar.push(body.split(/\*\*⚠️\s*待核对汇总\*\*/)[0].trim());
      continue;
    }
    if (mode === 'sv') {
      const seg = sv[sv.length - 1];
      if (!seg) { warnings.push(`„${b.summary}“ vor dem ersten Sachverhaltsabsatz – ignoriert`); continue; }
      if (kind === 'zh') seg.zh = add(seg.zh, body);
      else if (kind === 'checks') seg.hints.push(...parseChecks(body).map((c): Hint => ({ title: '⚠️ 待核对', text: c.reason ? `${c.text}：${c.reason}` : c.text })));
      else seg.hints.push(...listItems(body).map((l): Hint => {
        const m = l.match(/^\*\*(.+?)\*\*\s*[：:]\s*([\s\S]*)$/);
        return m ? { title: m[1], text: m[2] } : { title: kind === 'lern' ? '💡' : stripInline(b.summary), text: l };
      }));
      continue;
    }
    if (mode === 'merk') {
      const m = merk[merk.length - 1];
      if (m && kind === 'zh') m.zh = add(m.zh, body);
      continue;
    }
    const u = current();
    if (kind === 'zh') u.zh = add(u.zh, body);
    else if (kind === 'lern' || kind === 'other') {
      let text = body;
      const src = text.match(/^\*来源：(.+?)\*\s*/);
      if (src) { u.source = SOURCE_BY_LABEL[src[1]] ?? u.source; text = text.slice(src[0].length); }
      u.lernhinweis = add(u.lernhinweis, kind === 'other' ? `**${stripInline(b.summary)}**\n\n${text}` : text);
    } else if (kind === 'notes') u.originalNotes.push(...listItems(body));
    else if (kind === 'checks') u.checks.push(...parseChecks(body));
    else if (kind === 'skizze') u.skizzeRef = add(u.skizzeRef, body.replace(/^```\w*\n?|\n?```$/g, '').trim());
  }

  // Tiefe für Überschriften ohne Gliederungsmarker aus der Markdown-Ebene ableiten
  const levels = raw.filter((u) => !u.marked && u.heading).map((u) => u.level);
  const base = levels.length ? Math.min(...levels) : 2;
  const units: GutachtenUnit[] = raw
    .filter((u) => u.heading || u.de || u.zh || u.lernhinweis || u.checks.length || u.originalNotes.length)
    .map(({ level, marked, ...u }) => ({ ...u, depth: marked ? u.depth : Math.max(0, Math.min(5, level - base)) }));

  if (!units.length && !sv.length) warnings.push('Keine Inhalte erkannt (keine Überschriften oder Absätze).');
  if (!sawSvHeading && !units.length) warnings.push('Weder „## Sachverhalt“ noch Gutachten-Überschriften gefunden.');

  return {
    title: title || fileName.replace(/\.(md|markdown|txt)$/i, '').replace(/_(Gutachten|Nur-Deutsch)$/i, '').replace(/_/g, ' '),
    svSegments: sv,
    units,
    kommentar: kommentar.filter(Boolean).join('\n\n'),
    merksaetze: merk.filter((m) => m.concept && m.sentenceDe),
    warnings,
  };
}
