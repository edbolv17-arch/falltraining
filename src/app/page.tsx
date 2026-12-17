'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '@/lib/db';
import { useT } from '@/lib/i18n';
import { Empty, PageHeader, Row, Section, StatusChip, fmtDate } from '@/components/ui';
import { Icon } from '@/components/icons';
import { typeLabel } from '@/lib/labels';

export default function Startseite() {
  const t = useT();
  const router = useRouter();
  const [q, setQ] = useState('');
  const data = useLiveQuery(async () => {
    const progress = await db.progress.orderBy('updatedAt').reverse().limit(4).toArray();
    const last = await Promise.all(progress.map(async (p) => {
      const rec = p.targetType === 'case' ? await db.cases.get(p.targetId) : await db.lectures.get(p.targetId);
      return rec ? { p, title: rec.title } : null;
    }));
    const materials = await db.materials.orderBy('createdAt').reverse().limit(6).toArray();
    const due = await db.merksaetze.where('nextReview').below(Date.now()).limit(6).toArray();
    const dueCount = await db.merksaetze.where('nextReview').below(Date.now()).count();
    const recentCases = await db.cases.orderBy('updatedAt').reverse().limit(5).toArray();
    return { last: last.filter(Boolean) as { p: (typeof progress)[0]; title: string }[], materials, due, dueCount, recentCases };
  }, []);

  return (
    <div className="pb-16">
      <PageHeader title={t.start} sub={new Date().toLocaleDateString('de-DE', { weekday: 'long', day: 'numeric', month: 'long' })} />
      <div className="px-6 pb-8 lg:px-10">
        <form onSubmit={(e) => { e.preventDefault(); router.push(`/suche?q=${encodeURIComponent(q)}`); }} className="relative max-w-2xl">
          <Icon name="search" className="absolute left-3 top-2.5 text-muted" />
          <input className="input pl-10 text-[15px]" placeholder={t.allesDurchsuchen} value={q} onChange={(e) => setQ(e.target.value)} />
        </form>
        <div className="mt-4 flex flex-wrap gap-2">
          <Link href="/upload" className="btn btn-primary"><Icon name="plus" size={16} />{t.neuerFall}</Link>
          <Link href="/upload?modus=folien" className="btn"><Icon name="upload" size={16} />{t.folienHochladen}</Link>
        </div>
      </div>

      <div className="grid gap-x-4 xl:grid-cols-2">
        <Section title={t.weiterlernen}>
          {!data?.last.length && <Empty>{t.keineDaten}</Empty>}
          {data?.last.map(({ p, title }) => (
            <Row key={p.id} href={`/${p.targetType === 'case' ? 'fall' : 'vorlesung'}?id=${p.targetId}${p.tab ? `&tab=${p.tab}` : ''}#${p.anchorId}`} title={title}
              meta={`${p.targetType === 'case' ? 'Fall' : 'Vorlesung'} · ${fmtDate(p.updatedAt)}`} right={<Icon name="chevron" className="text-muted" />} />
          ))}
        </Section>

        <Section title={`${t.faellig}${data?.dueCount ? ` (${data.dueCount})` : ''}`} action={data?.dueCount ? <Link href="/wiederholung" className="btn-ghost">Starten →</Link> : null}>
          {!data?.due.length && <Empty>{t.keineDaten}</Empty>}
          {data?.due.map((m) => <Row key={m.id} href={`/merksaetze#${m.id}`} title={m.concept} meta={m.sentenceDe} />)}
        </Section>

        <Section title={t.faelle}>
          {!data?.recentCases.length && <Empty>{t.keineDaten}</Empty>}
          {data?.recentCases.map((c) => (
            <Row key={c.id} href={`/fall?id=${c.id}`} title={c.title} meta={fmtDate(c.updatedAt)}
              right={<div className="flex gap-1">{(['sachverhalt', 'gutachten', 'merksaetze'] as const).map((s) => c.steps[s] !== 'done' && c.steps[s] !== 'skipped' ? <StatusChip key={s} status={c.steps[s]} /> : null)}</div>} />
          ))}
        </Section>

        <Section title={t.zuletztHochgeladen}>
          {!data?.materials.length && <Empty>{t.keineDaten}</Empty>}
          {data?.materials.map((m) => (
            <Row key={m.id} href={`/material?id=${m.id}`} title={m.fileName} meta={`${typeLabel(m.type)} · ${m.pages.length} S. · ${fmtDate(m.createdAt)}`} />
          ))}
        </Section>
      </div>
    </div>
  );
}

