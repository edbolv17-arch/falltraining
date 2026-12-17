export function typeLabel(t: string) {
  return ({ sachverhalt: 'Sachverhalt', loesung: 'Lösung (ausformuliert)', skizze: 'Lösungsskizze', zusatz: 'Ergänzung', folien: 'Folien/Skript', markdown: 'Markdown (Import)', unbekannt: 'unbekannt' } as Record<string, string>)[t] ?? t;
}
export const TYPE_OPTIONS = ['sachverhalt', 'loesung', 'skizze', 'zusatz', 'folien', 'markdown', 'unbekannt'] as const;
