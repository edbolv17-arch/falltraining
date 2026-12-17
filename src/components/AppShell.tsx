'use client';
import { createContext, useContext, useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useLiveQuery } from 'dexie-react-hooks';
import { db, DEFAULT_SETTINGS, ensureDefaults, updateSettings } from '@/lib/db';
import { LangContext, useT } from '@/lib/i18n';
import { apiStatus } from '@/lib/api';
import { resumeInterrupted } from '@/lib/pipeline';
import type { Settings } from '@/lib/types';
import { Icon } from './icons';

interface AppCtx { settings: Settings; apiConfigured: boolean | null }
const Ctx = createContext<AppCtx>({ settings: DEFAULT_SETTINGS, apiConfigured: null });
export const useApp = () => useContext(Ctx);

let resumed = false;

export default function AppShell({ children }: { children: React.ReactNode }) {
  const [ready, setReady] = useState(false);
  const [apiConfigured, setApi] = useState<boolean | null>(null);
  const settings = useLiveQuery(() => db.settings.get('settings'), []) ?? DEFAULT_SETTINGS;

  useEffect(() => {
    ensureDefaults().then(() => {
      setReady(true);
      if (!resumed) { resumed = true; void resumeInterrupted(); }
    });
    apiStatus().then((s) => setApi(s ? s.configured : null));
    // Offene Menüs beim Tippen außerhalb schließen
    const close = (e: PointerEvent) => document.querySelectorAll<HTMLDetailsElement>('details[data-menu][open]').forEach((d) => { if (!d.contains(e.target as Node)) d.open = false; });
    document.addEventListener('pointerdown', close);
    if ('serviceWorker' in navigator && process.env.NODE_ENV === 'production') navigator.serviceWorker.register('/sw.js').catch(() => {});
    return () => document.removeEventListener('pointerdown', close);
  }, []);

  // Theme + Lesetypografie als CSS-Variablen
  useEffect(() => {
    const root = document.documentElement;
    const dark = settings.theme === 'dark' || (settings.theme === 'system' && matchMedia('(prefers-color-scheme: dark)').matches);
    root.classList.toggle('dark', dark);
    root.style.setProperty('--reader-size', `${settings.fontSize}px`);
    root.style.setProperty('--reader-lh', String(settings.lineHeight));
    root.style.setProperty('--reader-width', `${settings.readingWidth}ch`);
    root.lang = settings.uiLang === 'zh' ? 'zh' : 'de';
  }, [settings]);

  return (
    <LangContext.Provider value={settings.uiLang}>
      <Ctx.Provider value={{ settings, apiConfigured }}>
        <div className="flex h-[100dvh] overflow-hidden">
          <Sidebar collapsed={settings.sidebarCollapsed} />
          <main className="relative flex-1 overflow-y-auto" id="main-scroll">
            {ready ? children : <div className="p-10 text-muted">…</div>}
          </main>
        </div>
      </Ctx.Provider>
    </LangContext.Provider>
  );
}


const NAV = [
  { href: '/', key: 'start', icon: 'home' },
  { href: '/faelle', key: 'faelle', icon: 'case' },
  { href: '/vorlesungen', key: 'vorlesungen', icon: 'slides' },
  { href: '/wissen', key: 'wissen', icon: 'graph' },
  { href: '/merksaetze', key: 'merksaetze', icon: 'cards' },
  { href: '/wiederholung', key: 'wiederholung', icon: 'repeat' },
  { href: '/einstellungen', key: 'einstellungen', icon: 'gear' },
] as const;

function Sidebar({ collapsed }: { collapsed: boolean }) {
  const t = useT();
  const path = usePathname();
  const [open, setOpen] = useState(false); // Overlay auf schmalen Bildschirmen
  const active = useLiveQuery(async () => {
    const [c, l, p] = await Promise.all([db.cases.toArray(), db.lectures.toArray(), db.proposals.count()]);
    const jobs = c.filter((x) => Object.values(x.steps).includes('running')).length + l.filter((x) => Object.values(x.steps).includes('running')).length;
    const due = await db.merksaetze.where('nextReview').below(Date.now()).count();
    return { jobs, proposals: p, due };
  }, []);
  useEffect(() => setOpen(false), [path]);

  const isActive = (href: string) => (href === '/' ? path === '/' : path.startsWith(href) || (href === '/faelle' && path.startsWith('/fall')) || (href === '/vorlesungen' && path.startsWith('/vorlesung')) || (href === '/wissen' && path.startsWith('/konzept')));
  const nav = (
    <nav className="flex h-full flex-col gap-0.5 p-2">
      <div className="mb-3 flex items-center justify-between px-2 pt-2">
        {!collapsed && <span className="font-serif text-[17px] font-semibold tracking-tight">Falltraining</span>}
        <button className="btn-ghost hidden lg:inline-flex" aria-label="Seitenleiste umschalten" onClick={() => updateSettings({ sidebarCollapsed: !collapsed })}>
          <Icon name={collapsed ? 'expand' : 'collapse'} />
        </button>
      </div>
      {NAV.map((n) => (
        <Link key={n.href} href={n.href} title={t[n.key]}
          className={`flex items-center gap-3 rounded-md px-2.5 py-2 text-[15px] ${isActive(n.href) ? 'bg-panel font-medium text-ink' : 'text-muted hover:bg-panel/60 hover:text-ink'}`}>
          <Icon name={n.icon} />
          {!collapsed && <span className="flex-1">{t[n.key]}</span>}
          {!collapsed && n.key === 'merksaetze' && !!active?.proposals && <span className="chip bg-accent/15 text-accent">{active.proposals}</span>}
          {!collapsed && n.key === 'wiederholung' && !!active?.due && <span className="chip bg-panel text-muted">{active.due}</span>}
        </Link>
      ))}
      <div className="mt-auto space-y-1 px-1 pb-2">
        <Link href="/suche" className="flex items-center gap-3 rounded-md px-1.5 py-2 text-[15px] text-muted hover:bg-panel/60 hover:text-ink"><Icon name="search" />{!collapsed && t.suche}</Link>
        <Link href="/upload" className="flex items-center gap-3 rounded-md px-1.5 py-2 text-[15px] text-muted hover:bg-panel/60 hover:text-ink"><Icon name="upload" />{!collapsed && t.hochladen}</Link>
        {!!active?.jobs && !collapsed && (
          <div className="flex items-center gap-2 px-2 pt-2 text-xs text-muted"><span className="h-1.5 w-1.5 animate-pulse rounded-full bg-accent" />{active.jobs} Analyse(n) laufen</div>
        )}
      </div>
    </nav>
  );
  return (
    <>
      <aside className={`no-print hidden shrink-0 border-r border-line bg-paper lg:block ${collapsed ? 'w-[60px]' : 'w-[230px]'}`}>{nav}</aside>
      {/* schmale Ansicht (iPad hochkant / Split View) */}
      <button className="no-print fixed left-3 top-3 z-30 rounded-md border border-line bg-paper/90 p-2 backdrop-blur lg:hidden" aria-label="Menü" onClick={() => setOpen(true)}>
        <Icon name="menu" />
      </button>
      {open && (
        <div className="fixed inset-0 z-40 lg:hidden" onClick={() => setOpen(false)}>
          <div className="absolute inset-0 bg-black/20" />
          <aside className="absolute inset-y-0 left-0 w-[250px] border-r border-line bg-paper shadow-xl" onClick={(e) => e.stopPropagation()}>{nav}</aside>
        </div>
      )}
    </>
  );
}
