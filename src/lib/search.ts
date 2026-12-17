'use client';
import MiniSearch from 'minisearch';
import { db } from './db';

export interface SearchDoc {
  id: string;
  kind: 'fall' | 'gutachten' | 'sachverhalt' | 'material' | 'vorlesung' | 'merksatz' | 'notiz';
  title: string;
  text: string;
  href: string;
  page?: number;
}

const normalize = (t: string) => t.toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/ß/g, 'ss');

export async function buildDocs(): Promise<SearchDoc[]> {
  const docs: SearchDoc[] = [];
  const [cases, lectures, merks, mats, notes] = await Promise.all([db.cases.toArray(), db.lectures.toArray(), db.merksaetze.toArray(), db.materials.toArray(), db.annotations.toArray()]);
  for (const c of cases) {
    docs.push({ id: `c:${c.id}`, kind: 'fall', title: c.title, text: c.title, href: `/fall?id=${c.id}` });
    for (const s of c.svSegments) docs.push({ id: `sv:${c.id}:${s.id}`, kind: 'sachverhalt', title: c.title, text: `${s.de}\n${s.zh}`, href: `/fall?id=${c.id}&tab=sv#${s.id}` });
    for (const sec of c.sections) for (const u of sec.units)
      docs.push({ id: `u:${u.id}`, kind: 'gutachten', title: `${c.title} · ${u.marker} ${u.heading}`, text: `${u.heading}\n${u.de}\n${u.zh}\n${u.lernhinweis}`, href: `/fall?id=${c.id}&tab=gutachten#${u.id}` });
  }
  for (const l of lectures) {
    docs.push({ id: `l:${l.id}`, kind: 'vorlesung', title: l.title, text: `${l.title}\n${l.overview?.kernthemen.join(' ') ?? ''}`, href: `/vorlesung?id=${l.id}` });
    for (const s of l.sections) for (const b of s.blocks)
      docs.push({ id: `b:${b.id}`, kind: 'vorlesung', title: `${l.title} · ${b.heading}`, text: `${b.heading}\n${b.de}\n${b.zh}`, href: `/vorlesung?id=${l.id}&tab=vertiefung#${b.id}`, page: b.pages[0] });
  }
  for (const m of merks) docs.push({ id: `m:${m.id}`, kind: 'merksatz', title: m.concept, text: `${m.concept}\n${m.sentenceDe}\n${m.zh}\n${m.norms.join(' ')}`, href: `/merksaetze#${m.id}` });
  for (const m of mats) for (const p of m.pages)
    docs.push({ id: `p:${m.id}:${p.page}`, kind: 'material', title: `${m.fileName} · S. ${p.page}`, text: p.text, href: `/material?id=${m.id}#p${p.page}`, page: p.page });
  for (const n of notes) docs.push({ id: `n:${n.id}`, kind: 'notiz', title: n.quote.slice(0, 60), text: `${n.quote}\n${n.note}`, href: `/${n.targetType === 'case' ? 'fall' : 'vorlesung'}?id=${n.targetId}#${n.anchorId}` });
  return docs;
}

export async function search(query: string, limit = 60) {
  const docs = await buildDocs();
  const ms = new MiniSearch<SearchDoc>({
    fields: ['title', 'text'], storeFields: ['kind', 'title', 'text', 'href', 'page'],
    processTerm: (t) => normalize(t),
    searchOptions: { prefix: true, fuzzy: 0.15, boost: { title: 2 }, combineWith: 'AND' },
  });
  ms.addAll(docs);
  return ms.search(query).slice(0, limit).map((r) => {
    const d = r as unknown as SearchDoc & { score: number };
    return { ...d, snippet: snippet(d.text, query) };
  });
}

export function snippet(text: string, q: string) {
  const terms = q.toLowerCase().split(/\s+/).filter(Boolean);
  const lower = text.toLowerCase();
  const pos = Math.max(0, Math.min(...terms.map((t) => { const i = lower.indexOf(t); return i < 0 ? Infinity : i; })));
  const start = Number.isFinite(pos) ? Math.max(0, pos - 80) : 0;
  return (start > 0 ? '…' : '') + text.slice(start, start + 220).replace(/\s+/g, ' ') + '…';
}

/** Volltextsuche ohne Index für Konzeptseiten */
export function containsConcept(text: string, concept: string) {
  return normalize(text).includes(normalize(concept));
}
