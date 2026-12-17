'use client';
import { db } from './db';
import type { CaseRecord, GutachtenUnit, LectureRecord } from './types';

const SOURCE_LABEL: Record<string, string> = { original: '学校原文', 'ki-ausformuliert': 'AI 扩写', 'ki-ergaenzt': 'AI 补充', import: '导入' };

export function unitHeading(u: GutachtenUnit) {
  return `${u.marker ? u.marker + ' ' : ''}${u.heading}`.trim();
}

function details(summary: string, body: string) {
  // Leerzeilen nach <summary> und vor </details> (5.6)
  return `<details><summary>${summary}</summary>\n\n${body.trim()}\n\n</details>`;
}

export function allUnits(c: CaseRecord) {
  return c.sections.flatMap((s) => s.units);
}

/** Hauptdatei <Fall>_Gutachten.md: Deutsch als normale Absätze, alles andere in <details>. */
export function caseToMarkdown(c: CaseRecord): string {
  const out: string[] = [`# ${c.title}`, ''];
  if (c.selfDrafted) out.push('> 自拟、无官方 Lösung 校对', '');
  if (c.demo) out.push('> 演示模式生成（非 AI 内容）', '');
  if (c.svSegments.length) {
    out.push('## Sachverhalt', '');
    for (const s of c.svSegments) {
      out.push(s.de, '');
      if (s.zh) out.push(details('中文', s.zh), '');
      if (s.hints.length) out.push(details('💡 理解提示', s.hints.map((h) => `- **${h.title}**：${h.text}`).join('\n')), '');
    }
  }
  const units = allUnits(c);
  if (units.length) {
    out.push('## Gutachten', '');
    for (const u of units) {
      const level = Math.min(6, 3 + u.depth);
      if (u.heading || u.marker) out.push(`${'#'.repeat(level)} ${unitHeading(u)}`, '');
      if (u.de) out.push(u.de, '');
      if (u.zh) out.push(details('中文', u.zh), '');
      if (u.lernhinweis) out.push(details('💡 Lernhinweis', u.source === 'import' ? u.lernhinweis : `*来源：${SOURCE_LABEL[u.source]}*\n\n${u.lernhinweis}`), '');
      if (u.originalNotes.length) out.push(details('📎 原解析补充', u.originalNotes.map((n) => `- ${n}`).join('\n')), '');
      if (u.checks.length) out.push(details('⚠️ 待核对', u.checks.map((k) => `- **${k.text}**：${k.reason}`).join('\n')), '');
      if (u.skizzeRef) out.push(details('🔎 Skizze', '```\n' + u.skizzeRef + '\n```'), '');
    }
  }
  if (c.kommentar || units.some((u) => u.checks.length)) {
    const checks = units.flatMap((u) => u.checks.map((k) => `- ${unitHeading(u)} — **${k.text}**：${k.reason}`));
    out.push(details('点评', [c.kommentar, checks.length ? `**⚠️ 待核对汇总**\n\n${checks.join('\n')}` : ''].filter(Boolean).join('\n\n')), '');
  }
  return out.join('\n').replace(/\n{3,}/g, '\n\n');
}

/** <Fall>_Nur-Deutsch.md: Hauptdatei ohne alle <details>-Blöcke. */
export function stripDetails(md: string) {
  return md
    .replace(/<details>[\s\S]*?<\/details>\n*/g, '')
    .replace(/^> (自拟|演示).*$\n?/gm, '') // chinesische Hinweise entfernen
    .replace(/\n{3,}/g, '\n\n')
    .trim() + '\n';
}

export function safeFileName(s: string) {
  return s.replace(/[^\p{L}\p{N} ._-]+/gu, ' ').replace(/\s+/g, ' ').trim().slice(0, 80) || 'Fall';
}

export function download(name: string, content: string | Blob, type = 'text/markdown;charset=utf-8') {
  const blob = typeof content === 'string' ? new Blob([content], { type }) : content;
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

export function lectureToMarkdown(l: LectureRecord): string {
  const mark = { original: '📄', 'ki-ausformuliert': '✍️', 'ki-ergaenzt': '➕' } as const;
  const out = [`# ${l.title}`, ''];
  if (l.overview) {
    out.push('## Überblick', '', `**Gebiet:** ${l.overview.gebiet}`, '', `**Kernthemen:** ${l.overview.kernthemen.join(', ')}`, '');
    for (const s of l.overview.struktur) out.push(`- ${s.title} (S. ${s.pages.join(', ')}) — ${s.beschreibung}`);
    out.push('', l.overview.zusammenhang, '');
  }
  out.push('## Inhaltliche Vertiefung', '');
  for (const s of l.sections) {
    out.push(`### ${s.title}`, '');
    for (const b of s.blocks) {
      out.push(`#### ${mark[b.mark] ?? ''} ${b.kind}: ${b.heading} ${b.pages.length ? `(S. ${b.pages.join(', ')})` : ''}`, '', b.de, '');
      if (b.zh) out.push(details('中文', b.zh), '');
    }
  }
  if (l.klausur.length) {
    out.push('## Klausurrelevanz', '');
    for (const k of l.klausur) {
      out.push(`### ${k.thema}`, '', `- **Schema:** ${k.schema}`, `- **Wann prüfen:** ${k.wann}`, `- **Einleitung:** ${k.einleitung}`, `- **Subsumtion:** ${k.subsumtion}`, `- **Fehler:** ${k.fehler.join('; ')}`, `- **Verwechslung:** ${k.verwechslung.join('; ')}`, '');
    }
  }
  if (l.fallbezug.length) {
    out.push('## Fallbezug', '');
    for (const f of l.fallbezug) {
      out.push(`### ${f.thema}${f.miniFall ? ' (自拟 Mini-Fall)' : ''}`, '', f.erklaerung, '');
      if (f.miniFall) out.push('**Sachverhalt:** ' + f.miniFall.sachverhalt, '', '**Lösung:** ' + f.miniFall.loesung, '');
    }
  }
  if (l.quiz.length) {
    out.push('## Selbsttest', '');
    l.quiz.forEach((q, i) => out.push(`${i + 1}. ${q.frage}`, '', details('Antwort', q.antwort), ''));
  }
  return out.join('\n').replace(/\n{3,}/g, '\n\n');
}

// ---------- Backup / Restore ----------
async function blobToBase64(b: Blob): Promise<string> {
  const buf = new Uint8Array(await b.arrayBuffer());
  let s = '';
  for (let i = 0; i < buf.length; i += 0x8000) s += String.fromCharCode(...buf.subarray(i, i + 0x8000));
  return btoa(s);
}
function base64ToBlob(b64: string, type: string) {
  const bin = atob(b64);
  const arr = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
  return new Blob([arr], { type });
}

export async function createBackup(includeFiles = true): Promise<Blob> {
  const data: Record<string, unknown[]> = {};
  for (const t of db.tables) {
    if (t.name === 'blobs') continue;
    data[t.name] = await t.toArray();
  }
  if (includeFiles) {
    const blobs = await db.blobs.toArray();
    data.blobs = await Promise.all(blobs.map(async (b) => ({ id: b.id, type: b.blob.type, b64: await blobToBase64(b.blob) })));
  }
  return new Blob([JSON.stringify({ app: 'falltraining', version: 1, createdAt: new Date().toISOString(), data })], { type: 'application/json' });
}

export async function restoreBackup(file: File, mode: 'replace' | 'merge' = 'replace') {
  const json = JSON.parse(await file.text());
  if (json.app !== 'falltraining' || !json.data) throw new Error('Keine gültige Falltraining-Sicherung');
  await db.transaction('rw', db.tables, async () => {
    for (const t of db.tables) {
      const rows = json.data[t.name];
      if (mode === 'replace') await t.clear();
      if (!Array.isArray(rows)) continue;
      if (t.name === 'blobs') await t.bulkPut(rows.map((r: { id: string; type: string; b64: string }) => ({ id: r.id, blob: base64ToBlob(r.b64, r.type) })));
      else await t.bulkPut(rows);
    }
  });
}
