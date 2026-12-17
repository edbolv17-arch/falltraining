'use client';
import { Suspense, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '@/lib/db';
import { callTask } from '@/lib/api';
import { conceptKey, conceptSimilarity } from '@/lib/concept';
import { containsConcept } from '@/lib/search';
import { unitHeading } from '@/lib/export';
import { Empty, PageHeader, Section } from '@/components/ui';
import { Markdown } from '@/components/Markdown';

export default function Page() { return <Suspense><Konzept /></Suspense>; }

function Konzept() {
  const k = useSearchParams().get('k') ?? '';
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const data = useLiveQuery(async () => {
    const [merks, cases, lectures, notes, cache] = await Promise.all([db.merksaetze.toArray(), db.cases.toArray(), db.lectures.toArray(), db.annotations.toArray(), db.concepts.get(conceptKey(k))]);
    const defs = merks.filter((m) => conceptSimilarity(m.concept, k) >= 0.5 || containsConcept(m.concept, k));
    const caseHits = cases.map((c) => ({
      c, units: c.sections.flatMap((s) => s.units).filter((u) => containsConcept(u.heading, k) || containsConcept(u.de, k)),
    })).filter((x) => x.units.length);
    const formulations = caseHits.flatMap(({ c, units }) => units.flatMap((u) =>
      u.de.split(/(?<=[.!?])\s+/).filter((s) => containsConcept(s, k) && s.length < 400).slice(0, 2).map((s) => ({ s, c, u })))).slice(0, 8);
    const lectureHits = lectures.flatMap((l) => l.sections.flatMap((s) => s.blocks.filter((b) => containsConcept(b.heading, k) || containsConcept(b.de, k)).map((b) => ({ l, b }))));
    const schemaHits = lectures.flatMap((l) => l.klausur.filter((x) => containsConcept(x.thema, k)).map((x) => ({ l, x })));
    const norms = new Map<string, number>();
    defs.forEach((d) => d.norms.forEach((n) => norms.set(n, (norms.get(n) ?? 0) + 3)));
    caseHits.forEach(({ units }) => units.forEach((u) => (u.heading.match(/§§?\s?\d+[a-z]?(?:\s[IVX]+)?(?:\sS\.\s?\d)?\s(?:BGB|ZPO|StGB|HGB|GG)/g) || []).forEach((n) => norms.set(n, (norms.get(n) ?? 0) + 1))));
    const unitIds = new Set(caseHits.flatMap((x) => x.units.map((u) => u.id)));
    const myNotes = notes.filter((n) => unitIds.has(n.anchorId) || containsConcept(n.quote + ' ' + n.note, k));
    return { defs, caseHits, formulations, lectureHits, schemaHits, norms: Array.from(norms.entries()).sort((a, b) => b[1] - a[1]).map(([n]) => n), myNotes, cache };
  }, [k]);

  async function genSchema() {
    setBusy(true); setErr('');
    try {
      const res = await callTask<{ schema: string }>({ task: 'schema', concept: k });
      await db.concepts.put({ id: conceptKey(k), concept: k, schema: (res.demo ? '> Demo\n\n' : '') + res.data.schema, updatedAt: Date.now() });
    } catch (e) { setErr((e as Error).message); }
    setBusy(false);
  }

  if (!data) return null;
  return (
    <div className="pb-16">
      <PageHeader title={k} sub={<Link href="/wissen" className="hover:underline">← Wissensbibliothek</Link>} />
      <Section title="Normen">
        {data.norms.length ? <div className="flex flex-wrap gap-2">{data.norms.map((n) => <Link key={n} href={`/konzept?k=${encodeURIComponent(n)}`} className="rounded border border-line px-2 py-0.5 text-sm hover:bg-panel">{n}</Link>)}</div> : <Empty>—</Empty>}
      </Section>
      <Section title="Definitionen & Merksätze">
        {!data.defs.length && <Empty>Noch keine Merksätze zu diesem Begriff.</Empty>}
        {data.defs.map((m) => <div key={m.id} className="border-b border-line py-2"><Link href={`/merksaetze#${m.id}`} className="text-sm font-semibold">{m.concept}</Link><p className="font-serif text-[17px]">{m.sentenceDe}</p>{m.zh && <p className="text-sm text-muted">{m.zh}</p>}</div>)}
      </Section>
      <Section title="Prüfungsschema" action={<button className="btn-ghost" onClick={genSchema} disabled={busy}>{busy ? '…' : data.cache?.schema ? 'neu erzeugen' : 'mit KI erzeugen'}</button>}>
        {data.schemaHits.map(({ l, x }, i) => <div key={i} className="mb-2 text-sm"><b>{x.thema}</b> ({l.title}): {x.schema}</div>)}
        {data.cache?.schema ? <div className="rounded-md bg-panel/50 p-3 text-sm"><span className="chip mb-1 bg-accent/12 text-accent">KI-ergänzt</span><Markdown text={data.cache.schema} /></div> : !data.schemaHits.length && <Empty>—</Empty>}
        {err && <p className="text-sm text-red-600">{err}</p>}
      </Section>
      <Section title="Gelernte Fälle">
        {!data.caseHits.length && <Empty>—</Empty>}
        {data.caseHits.map(({ c, units }) => (
          <div key={c.id} className="border-b border-line py-2">
            <Link href={`/fall?id=${c.id}`} className="font-medium">{c.title}</Link>
            <ul className="mt-1 text-sm">{units.slice(0, 6).map((u) => <li key={u.id}><Link className="text-muted hover:underline" href={`/fall?id=${c.id}&tab=gutachten#${u.id}`}>{unitHeading(u)}</Link></li>)}</ul>
          </div>
        ))}
      </Section>
      <Section title="Vorlesungen (mit Seiten)">
        {!data.lectureHits.length && <Empty>—</Empty>}
        {data.lectureHits.map(({ l, b }) => <div key={b.id} className="py-1 text-sm"><Link href={`/vorlesung?id=${l.id}&tab=vertiefung#${b.id}`} className="hover:underline">{l.title} · {b.heading}</Link> <span className="text-muted">S. {b.pages.join(', ')}</span></div>)}
      </Section>
      <Section title="Typische Gutachten-Formulierungen">
        {!data.formulations.length && <Empty>—</Empty>}
        {data.formulations.map(({ s, c, u }, i) => <div key={i} className="border-b border-line/60 py-2"><p className="font-serif">{s}</p><Link className="text-xs text-muted hover:underline" href={`/fall?id=${c.id}&tab=gutachten#${u.id}`}>{c.title} · {unitHeading(u)}</Link></div>)}
      </Section>
      <Section title="Meine Notizen">
        {!data.myNotes.length && <Empty>—</Empty>}
        {data.myNotes.map((n) => <div key={n.id} className="py-1 text-sm"><span className="text-muted">„{n.quote.slice(0, 100)}“</span> {n.note}</div>)}
      </Section>
    </div>
  );
}
