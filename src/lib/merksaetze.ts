'use client';
import { db, uid } from './db';
import { callTaskRetry } from './api';
import { conceptKey, conceptSimilarity } from './concept';
import type { Merksatz, MerksatzProposal, MerksatzSource } from './types';

export interface Candidate {
  kind: 'definition' | 'meinung';
  concept: string;
  sentenceDe: string;
  zh: string;
  norms: string[];
  area: string;
  source: MerksatzSource;
}

const normSentence = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}§]+/gu, ' ').trim();

/**
 * Legt für einen Kandidaten einen Vorschlag an. Nichts wird still ersetzt:
 * jeder Vorschlag muss in „Merksätze → Zu prüfen“ bestätigt werden.
 */
export async function proposeMerksatz(c: Candidate): Promise<'proposal' | 'duplicate'> {
  const all = await db.merksaetze.toArray();
  // 1) Wortgleicher Satz existiert schon → nur Quelle ergänzen (keine inhaltliche Änderung)
  const ns = normSentence(c.sentenceDe);
  for (const m of all) {
    const same = normSentence(m.sentenceDe) === ns || m.variants.some((v) => normSentence(v.sentenceDe) === ns);
    if (same) {
      if (!m.sources.some((s) => s.refId === c.source.refId && s.title === c.source.title))
        await db.merksaetze.update(m.id, { sources: [...m.sources, c.source], updatedAt: Date.now() });
      return 'duplicate';
    }
  }
  const pending = await db.proposals.toArray();
  if (pending.some((p) => normSentence(p.candidate.sentenceDe) === ns)) return 'duplicate';

  let matchId: string | undefined;
  let recommendation: MerksatzProposal['recommendation'] = 'neu';
  let comparison = '';
  let reasoning = '';
  let demo = false;
  if (all.length) {
    // Begriffsbasierte Suche: lokale Vorauswahl + KI-Entscheidung über Begriffsidentität
    const ranked = all
      .map((m) => ({ m, s: Math.max(conceptSimilarity(m.concept, c.concept), m.conceptKey === conceptKey(c.concept) ? 1 : 0) }))
      .sort((a, b) => b.s - a.s);
    const existing = ranked.slice(0, 60).map(({ m }) => ({ id: m.id, concept: m.concept, sentenceDe: m.sentenceDe }));
    try {
      const res = await callTaskRetry<{ matchId: string | null; recommendation: MerksatzProposal['recommendation']; comparison: string; reasoning: string }>({
        task: 'vergleich', candidate: { concept: c.concept, sentenceDe: c.sentenceDe, kind: c.kind }, existing,
      });
      demo = res.demo;
      matchId = res.data.matchId && all.some((m) => m.id === res.data.matchId) ? res.data.matchId : undefined;
      recommendation = matchId ? (res.data.recommendation === 'kandidat' ? 'kandidat' : 'bestehend') : 'neu';
      comparison = res.data.comparison || '';
      reasoning = res.data.reasoning || '';
    } catch (e) {
      // Fallback: lokale Begriffsgleichheit, Vergleich bleibt dem Nutzer überlassen
      const top = ranked[0];
      if (top && top.s >= 0.99) { matchId = top.m.id; recommendation = 'bestehend'; }
      comparison = `KI-Vergleich fehlgeschlagen (${(e as Error).message}). Bitte selbst vergleichen.`;
    }
  }
  await db.proposals.add({ id: uid(), candidate: c, matchId, recommendation, comparison, reasoning, createdAt: Date.now(), demo });
  return 'proposal';
}

export type ProposalDecision =
  | { action: 'neu'; sentenceDe?: string }
  | { action: 'kandidat-als-haupt'; sentenceDe?: string } // neuer Satz wird Hauptversion, alter wird Variante
  | { action: 'bestehend-behalten' } // neuer Satz wird Variante
  | { action: 'verwerfen' };

export async function decideProposal(p: MerksatzProposal, d: ProposalDecision) {
  const now = Date.now();
  await db.transaction('rw', db.merksaetze, db.proposals, async () => {
    const c = p.candidate;
    if (d.action === 'neu' || (!p.matchId && d.action !== 'verwerfen')) {
      const sentence = ('sentenceDe' in d && d.sentenceDe) || c.sentenceDe;
      const m: Merksatz = {
        id: uid(), kind: c.kind, concept: c.concept, conceptKey: conceptKey(c.concept), sentenceDe: sentence, zh: c.zh,
        norms: c.norms, area: c.area, sources: [c.source], variants: [], reasoning: p.reasoning,
        mastery: 0, interval: 0, ease: 2.5, nextReview: now, createdAt: now, updatedAt: now,
      };
      await db.merksaetze.add(m);
    } else if (d.action === 'kandidat-als-haupt' && p.matchId) {
      const m = await db.merksaetze.get(p.matchId);
      if (m) {
        await db.merksaetze.put({
          ...m,
          variants: [...m.variants, { id: uid(), sentenceDe: m.sentenceDe, source: m.sources[0] ?? { kind: 'manuell', title: '–' }, addedAt: now }],
          sentenceDe: d.sentenceDe || c.sentenceDe,
          zh: c.zh || m.zh,
          norms: Array.from(new Set([...m.norms, ...c.norms])),
          sources: [c.source, ...m.sources],
          reasoning: p.reasoning || m.reasoning,
          updatedAt: now,
        });
      }
    } else if (d.action === 'bestehend-behalten' && p.matchId) {
      const m = await db.merksaetze.get(p.matchId);
      if (m) {
        await db.merksaetze.put({
          ...m,
          variants: [...m.variants, { id: uid(), sentenceDe: c.sentenceDe, source: c.source, addedAt: now }],
          norms: Array.from(new Set([...m.norms, ...c.norms])),
          sources: [...m.sources, c.source],
          reasoning: p.reasoning || m.reasoning,
          updatedAt: now,
        });
      }
    }
    await db.proposals.delete(p.id);
    // Andere offene Vorschläge zum selben Begriff jetzt mit diesem Eintrag vergleichen lassen (keine stille Zusammenführung)
    const key = conceptKey(c.concept);
    const target = (await db.merksaetze.where('conceptKey').equals(key).first());
    if (target && d.action !== 'verwerfen') {
      for (const other of await db.proposals.toArray()) {
        if (!other.matchId && conceptKey(other.candidate.concept) === key) {
          await db.proposals.update(other.id, {
            matchId: target.id, recommendation: 'bestehend',
            comparison: `${other.comparison ? other.comparison + '\n\n' : ''}同一概念的条目刚刚被确认，请与之比较后决定主版本。`,
          });
        }
      }
    }
  });
}

/** Vereinfachtes SM-2: grade 0 (vergessen) … 5 (perfekt) */
export async function reviewMerksatz(m: Merksatz, grade: number) {
  let { interval, ease } = m;
  if (grade < 3) interval = 1;
  else if (interval === 0) interval = 1;
  else if (interval === 1) interval = 3;
  else interval = Math.round(interval * ease);
  ease = Math.max(1.3, ease + (0.1 - (5 - grade) * (0.08 + (5 - grade) * 0.02)));
  const mastery = grade < 3 ? Math.max(0, m.mastery - 1) : Math.min(5, m.mastery + 1);
  await db.merksaetze.update(m.id, { interval, ease, mastery, nextReview: Date.now() + interval * 86400000, updatedAt: Date.now() });
}

/** Extrahiert Merksätze aus Text und legt Vorschläge an. */
export async function extractMerksaetze(text: string, source: MerksatzSource, area: string) {
  if (!text.trim()) return { proposals: 0, duplicates: 0, demo: false };
  const chunks: string[] = [];
  for (let i = 0; i < text.length; i += 24000) chunks.push(text.slice(i, i + 24000));
  let proposals = 0, duplicates = 0, demo = false;
  for (const chunk of chunks) {
    const res = await callTaskRetry<{ items: (Omit<Candidate, 'source'> & { anchor?: string })[] }>({ task: 'merksaetze', text: chunk, sourceTitle: source.title });
    demo = demo || res.demo;
    for (const it of res.data.items || []) {
      if (!it.sentenceDe || !it.concept) continue;
      const r = await proposeMerksatz({
        kind: it.kind === 'meinung' ? 'meinung' : 'definition',
        concept: it.concept.trim(), sentenceDe: it.sentenceDe.trim(), zh: it.zh || '', norms: it.norms || [],
        area: it.area || area, source: { ...source, page: it.anchor || source.page },
      });
      if (r === 'proposal') proposals++; else duplicates++;
    }
  }
  return { proposals, duplicates, demo };
}
