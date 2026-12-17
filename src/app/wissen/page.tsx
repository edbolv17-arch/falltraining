'use client';
import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '@/lib/db';
import { useT } from '@/lib/i18n';
import { Empty, PageHeader, Section } from '@/components/ui';

export default function Wissen() {
  const t = useT();
  const router = useRouter();
  const [q, setQ] = useState('');
  const data = useLiveQuery(async () => {
    const [merks, lectures, cases] = await Promise.all([db.merksaetze.toArray(), db.lectures.toArray(), db.cases.toArray()]);
    const byArea = new Map<string, Set<string>>();
    const add = (area: string, c: string) => { if (!c) return; const a = area || 'Sonstiges'; byArea.set(a, (byArea.get(a) ?? new Set()).add(c)); };
    merks.forEach((m) => add(m.area, m.concept));
    lectures.forEach((l) => { l.overview?.kernthemen.forEach((k) => add(l.overview!.gebiet, k)); l.klausur.forEach((k) => add(l.overview?.gebiet ?? '', k.thema)); });
    const norms = new Map<string, number>();
    for (const c of cases) for (const s of c.sections) for (const u of s.units)
      for (const n of (u.de.match(/§§?\s?\d+[a-z]?(?:\s[IVX]+)?\s(?:BGB|ZPO|StGB|HGB)/g) || [])) norms.set(n.replace(/\s+/g, ' '), (norms.get(n) ?? 0) + 1);
    return { areas: Array.from(byArea.entries()).sort(), norms: Array.from(norms.entries()).sort((a, b) => b[1] - a[1]).slice(0, 40) };
  }, []);
  return (
    <div className="pb-16">
      <PageHeader title={t.wissen} sub="Verknüpfungen zwischen Fällen, Normen, Definitionen, Streitständen und Vorlesungen" />
      <div className="px-6 pb-6 lg:px-10">
        <form onSubmit={(e) => { e.preventDefault(); if (q.trim()) router.push(`/konzept?k=${encodeURIComponent(q.trim())}`); }} className="flex max-w-xl gap-2">
          <input className="input" placeholder="Begriff öffnen, z.B. Stellvertretung" value={q} onChange={(e) => setQ(e.target.value)} />
          <button className="btn">Öffnen</button>
        </form>
      </div>
      {!data?.areas.length && <div className="px-6 lg:px-10"><Empty>Begriffe erscheinen hier, sobald Merksätze oder Vorlesungen vorhanden sind.</Empty></div>}
      {data?.areas.map(([area, set]) => (
        <Section key={area} title={area}>
          <div className="flex flex-wrap gap-2">
            {Array.from(set).sort((a, b) => a.localeCompare(b, 'de')).map((c) => <Link key={c} href={`/konzept?k=${encodeURIComponent(c)}`} className="rounded-md border border-line px-2.5 py-1 text-sm hover:bg-panel">{c}</Link>)}
          </div>
        </Section>
      ))}
      {!!data?.norms.length && (
        <Section title="Normen in deinen Gutachten">
          <div className="flex flex-wrap gap-2">
            {data.norms.map(([n, k]) => <Link key={n} href={`/konzept?k=${encodeURIComponent(n)}`} className="rounded-md border border-line px-2.5 py-1 text-sm hover:bg-panel">{n} <span className="text-muted">{k}</span></Link>)}
          </div>
        </Section>
      )}
    </div>
  );
}
