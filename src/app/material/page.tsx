'use client';
import { Suspense, useEffect } from 'react';
import { useSearchParams } from 'next/navigation';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '@/lib/db';
import { download } from '@/lib/export';
import { typeLabel } from '@/lib/labels';
import { PageHeader } from '@/components/ui';

export default function Page() { return <Suspense><Material /></Suspense>; }

/** Originaltext einer hochgeladenen Datei mit Originalseitenzahlen */
function Material() {
  const id = useSearchParams().get('id') ?? '';
  const m = useLiveQuery(() => db.materials.get(id), [id]);
  useEffect(() => { if (m && location.hash) document.getElementById(location.hash.slice(1))?.scrollIntoView(); }, [m]);
  if (!m) return null;
  return (
    <div className="pb-16">
      <PageHeader title={m.fileName} sub={`${typeLabel(m.type)} · ${m.pages.length} Seite(n)${m.ocr ? ' · OCR' : ''}${m.parseError ? ` · Fehler: ${m.parseError}` : ''}`}
        actions={<button className="btn" onClick={async () => { const b = await db.blobs.get(m.blobId); if (b) download(m.fileName, b.blob); }}>Originaldatei herunterladen</button>} />
      <div className="reader mx-auto px-6 lg:px-10">
        {m.pages.map((p) => (
          <section key={p.page} id={`p${p.page}`} className="mb-8">
            <div className="meta mb-2 border-b border-line pb-1 text-muted">Seite {p.page}</div>
            <div className="de whitespace-pre-wrap">{p.text}</div>
          </section>
        ))}
      </div>
    </div>
  );
}
