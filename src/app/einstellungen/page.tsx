'use client';
import { useEffect, useRef, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db, deleteAllData, updateSettings } from '@/lib/db';
import { apiStatus } from '@/lib/api';
import { createBackup, download, restoreBackup } from '@/lib/export';
import { useApp } from '@/components/AppShell';
import { useT } from '@/lib/i18n';
import { PageHeader, Section } from '@/components/ui';
import { TypographyMenu } from '@/components/reader/ReaderControls';

export default function Einstellungen() {
  const t = useT();
  const { settings } = useApp();
  const [status, setStatus] = useState<Awaited<ReturnType<typeof apiStatus>>>(null);
  const [msg, setMsg] = useState('');
  const [usage, setUsage] = useState<string>('');
  const file = useRef<HTMLInputElement>(null);
  const counts = useLiveQuery(async () => ({ cases: await db.cases.count(), lectures: await db.lectures.count(), materials: await db.materials.count(), merks: await db.merksaetze.count() }), []);
  useEffect(() => {
    apiStatus().then(setStatus);
    navigator.storage?.estimate?.().then((e) => setUsage(`${((e.usage ?? 0) / 1048576).toFixed(1)} MB belegt`));
  }, []);

  return (
    <div className="pb-16">
      <PageHeader title={t.einstellungen} />
      <Section title="Sprache · 界面语言">
        <div className="seg">
          <button aria-pressed={settings.uiLang === 'de'} onClick={() => updateSettings({ uiLang: 'de' })}>Deutsch</button>
          <button aria-pressed={settings.uiLang === 'zh'} onClick={() => updateSettings({ uiLang: 'zh' })}>中文</button>
        </div>
      </Section>
      <Section title="Darstellung">
        <div className="flex items-center gap-3 text-sm"><TypographyMenu s={settings} align="left" /> Schrift, Größe, Zeilenabstand, Lesebreite, Hell/Dunkel</div>
        <label className="mt-3 flex items-center gap-2 text-sm"><input type="checkbox" checked={settings.hideChinese} onChange={(e) => updateSettings({ hideChinese: e.target.checked })} /> Chinesisch standardmäßig ausblenden</label>
      </Section>
      <Section title="KI-Anbindung">
        <div id="api" className="space-y-2 text-sm">
          {status?.configured ? (
            <p>✅ API-Key ist serverseitig konfiguriert. Modelle: <code>{status.models?.standard}</code> (Standard), <code>{status.models?.gutachten}</code> (Gutachten).</p>
          ) : (
            <div className="space-y-2">
              <p className="text-warn">⚠️ Kein API-Key – die App läuft im <b>Demo-Modus</b>. Alle so erzeugten Inhalte sind als „Demo“ markiert und keine KI-Analyse.</p>
              <ol className="list-decimal space-y-1 pl-5">
                <li>Im Projektordner <code>.env.example</code> nach <code>.env.local</code> kopieren.</li>
                <li><code>ANTHROPIC_API_KEY=…</code> eintragen (Schlüssel aus console.anthropic.com).</li>
                <li>Server neu starten (<code>npm run dev</code> bzw. <code>npm run build && npm start</code>).</li>
                <li>Bei bereits im Demo-Modus erzeugten Fällen: in der Analyse-Leiste „neu“ bzw. „komplett neu“ wählen.</li>
              </ol>
              <p className="text-muted">Der Schlüssel wird nie an den Browser übertragen.</p>
            </div>
          )}
          <p className="text-muted">Die Lehrregeln liegen als Textdateien im Ordner <code>prompts/</code> und können dort bearbeitet werden.</p>
        </div>
      </Section>
      <Section title="Daten">
        <p className="mb-3 text-sm text-muted">{counts?.cases} Fälle · {counts?.lectures} Vorlesungen · {counts?.materials} Dateien · {counts?.merks} Merksätze · {usage}. Alle Daten liegen nur lokal auf diesem Gerät (IndexedDB).</p>
        <div className="flex flex-wrap gap-2">
          <button className="btn" onClick={async () => { download(`falltraining-sicherung-${new Date().toISOString().slice(0, 10)}.json`, await createBackup(true), 'application/json'); }}>Sicherung exportieren (mit Originaldateien)</button>
          <button className="btn" onClick={async () => { download(`falltraining-sicherung-ohne-dateien-${new Date().toISOString().slice(0, 10)}.json`, await createBackup(false), 'application/json'); }}>Sicherung ohne Dateien</button>
          <button className="btn" onClick={() => file.current?.click()}>Sicherung wiederherstellen</button>
          <input ref={file} type="file" accept="application/json,.json" hidden onChange={async (e) => {
            const f = e.target.files?.[0]; if (!f) return;
            if (!confirm('Aktuelle Daten durch die Sicherung ersetzen?')) return;
            try { await restoreBackup(f, 'replace'); setMsg('Wiederhergestellt.'); } catch (err) { setMsg(`Fehler: ${(err as Error).message}`); }
          }} />
        </div>
        {msg && <p className="mt-2 text-sm">{msg}</p>}
        <div className="mt-6 rounded-lg border border-red-600/30 p-4">
          <p className="mb-2 text-sm font-semibold text-red-700">Persönliche Daten löschen</p>
          <p className="mb-3 text-sm text-muted">Löscht alle Fälle, Vorlesungen, Dateien, Merksätze, Notizen und Lernstände auf diesem Gerät. Nicht rückgängig zu machen – vorher ggf. eine Sicherung exportieren.</p>
          <button className="btn border-red-600/40 text-red-700" onClick={async () => {
            if (!confirm('Wirklich ALLE Daten unwiderruflich löschen?')) return;
            if (prompt('Zur Bestätigung LÖSCHEN eingeben') !== 'LÖSCHEN') return;
            await deleteAllData();
            if ('caches' in window) for (const k of await caches.keys()) await caches.delete(k);
            setMsg('Alle Daten gelöscht.');
          }}>Alle Daten löschen</button>
        </div>
      </Section>
    </div>
  );
}
