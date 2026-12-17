'use client';
import type { TaskRequest } from './server/tasks';

export class TaskError extends Error {
  constructor(msg: string, public retryable = true) { super(msg); }
}

export interface TaskResponse<T> { demo: boolean; data: T }

export async function callTask<T>(req: TaskRequest, signal?: AbortSignal): Promise<TaskResponse<T>> {
  let res: Response;
  try {
    res = await fetch('/api/ai', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(req), signal });
  } catch (e) {
    throw new TaskError(navigator.onLine ? `Netzwerkfehler: ${(e as Error).message}` : 'Offline – KI-Analyse benötigt eine Internetverbindung.');
  }
  let json: { ok: boolean; demo?: boolean; data?: T; error?: string; retryable?: boolean };
  try { json = await res.json(); } catch { throw new TaskError(`Serverfehler (${res.status})`); }
  if (!json.ok) throw new TaskError(json.error || 'Unbekannter Fehler', json.retryable !== false);
  return { demo: !!json.demo, data: json.data as T };
}

/** Wiederholt automatisch bei vorübergehenden Fehlern (Netz, Überlastung). */
export async function callTaskRetry<T>(req: TaskRequest, tries = 2): Promise<TaskResponse<T>> {
  let last: unknown;
  for (let i = 0; i <= tries; i++) {
    try { return await callTask<T>(req); } catch (e) {
      last = e;
      if (e instanceof TaskError && !e.retryable) throw e;
      await new Promise((r) => setTimeout(r, 1500 * (i + 1)));
    }
  }
  throw last;
}

export async function apiStatus(): Promise<{ configured: boolean; models: { standard: string; gutachten: string } | null } | null> {
  try { return await (await fetch('/api/status', { cache: 'no-store' })).json(); } catch { return null; }
}
