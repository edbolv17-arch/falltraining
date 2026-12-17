'use client';
import { Suspense, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { search } from '@/lib/search';
import { useT } from '@/lib/i18n';
import { Empty, PageHeader } from '@/components/ui';

export default function Page() { return <Suspense><Suche /></Suspense>; }

const KIND: Record<string, string> = { fall: 'Fall', gutachten: 'Gutachten', sachverhalt: 'Sachverhalt', material: 'Originaldatei', vorlesung: 'Vorlesung', merksatz: 'Merksatz', notiz: 'Notiz' };

function Suche() {
  const t = useT();
  const params = useSearchParams();
  const router = useRouter();
  const [q, setQ] = useState(params.get('q') ?? '');
  const [results, setResults] = useState<Awaited<ReturnType<typeof search>> | null>(null);
  const [kind, setKind] = useState('');
  useEffect(() => {
    const query = params.get('q') ?? '';
    if (query.trim()) search(query).then(setResults); else setResults(null);
  }, [params]);
  const list = results?.filter((r) => !kind || r.kind === kind) ?? [];
  return (
    <div className="pb-16">
      <PageHeader title={t.suche} />
      <div className="px-6 lg:px-10">
        <form onSubmit={(e) => { e.preventDefault(); router.replace(`/suche?q=${encodeURIComponent(q)}`); }} className="flex max-w-2xl gap-2">
          <input className="input text-[15px]" autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="Begriff, §, Person, chinesisches Stichwort …" data-testid="search-input" />
          <button className="btn">Suchen</button>
        </form>
        {results && (
          <div className="mt-3 flex flex-wrap gap-1 text-sm">
            <button className={`btn-ghost ${!kind ? 'bg-panel text-ink' : ''}`} onClick={() => setKind('')}>Alle ({results.length})</button>
            {Object.keys(KIND).filter((k) => results.some((r) => r.kind === k)).map((k) => <button key={k} className={`btn-ghost ${kind === k ? 'bg-panel text-ink' : ''}`} onClick={() => setKind(k)}>{KIND[k]} ({results.filter((r) => r.kind === k).length})</button>)}
          </div>
        )}
        <div className="mt-4" data-testid="search-results">
          {results && !list.length && <Empty>Keine Treffer.</Empty>}
          {list.map((r) => (
            <Link key={r.id} href={r.href} className="block border-b border-line/70 py-3 hover:bg-panel/50">
              <div className="text-xs text-muted">{KIND[r.kind]}</div>
              <div className="text-[15px] font-medium">{r.title}</div>
              <div className="mt-0.5 text-sm text-muted">{r.snippet}</div>
            </Link>
          ))}
        </div>
      </div>
    </div>
  );
}
