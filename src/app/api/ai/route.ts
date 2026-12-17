import { NextResponse } from 'next/server';
import { runTask, type TaskRequest } from '@/lib/server/tasks';
import { AiError } from '@/lib/server/ai';

export const runtime = 'nodejs';
export const maxDuration = 300;

const TASKS = new Set(['klassifikation', 'sachverhalt', 'gliederung', 'abschnitt', 'ausformuliert', 'kommentar', 'merksaetze', 'vergleich', 'vl-ueberblick', 'vl-vertiefung', 'vl-klausur', 'auswahl', 'schema']);

export async function POST(request: Request) {
  let body: TaskRequest;
  try { body = await request.json(); } catch { return NextResponse.json({ ok: false, error: 'Ungültige Anfrage' }, { status: 400 }); }
  if (!body || !TASKS.has(body.task)) return NextResponse.json({ ok: false, error: 'Unbekannte Aufgabe' }, { status: 400 });
  try {
    const { demo, data } = await runTask(body);
    return NextResponse.json({ ok: true, demo, data });
  } catch (e) {
    const err = e instanceof AiError ? e : new AiError(String((e as Error)?.message ?? e));
    console.error('[ai]', body.task, err.message);
    return NextResponse.json({ ok: false, error: err.message, retryable: err.retryable }, { status: 502 });
  }
}
