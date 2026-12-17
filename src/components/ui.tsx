'use client';
import Link from 'next/link';
import type { StepStatus } from '@/lib/types';

export function PageHeader({ title, sub, actions }: { title: React.ReactNode; sub?: React.ReactNode; actions?: React.ReactNode }) {
  return (
    <header className="flex flex-wrap items-end justify-between gap-3 px-6 pb-4 pl-16 pt-6 lg:pl-10 lg:pt-10">
      <div className="min-w-0">
        <h1 className="font-serif text-[26px] font-semibold leading-tight tracking-tight">{title}</h1>
        {sub && <div className="mt-1 text-sm text-muted">{sub}</div>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </header>
  );
}

export function Section({ title, children, action }: { title: string; children: React.ReactNode; action?: React.ReactNode }) {
  return (
    <section className="px-6 pb-8 lg:px-10">
      <div className="mb-2 flex items-center justify-between border-b border-line pb-1.5">
        <h2 className="text-[13px] font-semibold uppercase tracking-wide text-muted">{title}</h2>
        {action}
      </div>
      {children}
    </section>
  );
}

const STATUS: Record<StepStatus, { label: string; cls: string }> = {
  pending: { label: 'wartet', cls: 'bg-panel text-muted' },
  running: { label: 'läuft …', cls: 'bg-accent/15 text-accent' },
  done: { label: 'fertig', cls: 'bg-emerald-600/10 text-emerald-700 dark:text-emerald-400' },
  error: { label: 'Fehler', cls: 'bg-red-600/10 text-red-700 dark:text-red-400' },
  skipped: { label: '—', cls: 'bg-panel text-muted' },
};
export function StatusChip({ status, label }: { status: StepStatus; label?: string }) {
  const s = STATUS[status];
  return <span className={`chip ${s.cls}`}>{label ? `${label}: ` : ''}{s.label}</span>;
}

export function Row({ href, title, meta, right }: { href: string; title: React.ReactNode; meta?: React.ReactNode; right?: React.ReactNode }) {
  return (
    <Link href={href} className="flex items-center gap-3 border-b border-line/70 py-2.5 hover:bg-panel/50">
      <div className="min-w-0 flex-1">
        <div className="truncate text-[15px]">{title}</div>
        {meta && <div className="truncate text-xs text-muted">{meta}</div>}
      </div>
      {right}
    </Link>
  );
}

export function Empty({ children }: { children: React.ReactNode }) {
  return <p className="py-6 text-sm text-muted">{children}</p>;
}

export const fmtDate = (t: number) => new Date(t).toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric' });

export const SOURCE_BADGE: Record<string, { label: string; cls: string }> = {
  original: { label: 'Original', cls: 'bg-ink/10 text-ink' },
  'ki-ausformuliert': { label: 'KI-ausformuliert', cls: 'bg-accent/12 text-accent' },
  'ki-ergaenzt': { label: 'KI-ergänzt', cls: 'bg-warn/12 text-warn' },
  import: { label: 'Import', cls: 'bg-panel text-muted' },
};
export const LECTURE_MARK: Record<string, string> = { original: '📄', 'ki-ausformuliert': '✍️', 'ki-ergaenzt': '➕' };
