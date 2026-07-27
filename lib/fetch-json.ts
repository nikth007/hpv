'use client';

// Every page previously did `await fetch(...)` then `await res.json()` with no
// try/catch. On a dropped connection the fetch rejects, the "Saving..." flag is
// never cleared, and the coordinator is left with a dead button and no message --
// unable to tell whether the patient was saved. This helper makes that failure
// visible and keeps the typed data on screen.

export type JsonResult<T = any> = {
  ok: boolean;
  status: number;
  data: T | null;
  error: string | null;
  offline: boolean;
};

const OFFLINE_MESSAGE =
  'No internet connection. Your details are still on screen - reconnect and press save again.';
const TIMEOUT_MESSAGE =
  'The server is taking too long to respond. Your details are still on screen - please try again.';
const UNREACHABLE_MESSAGE =
  'Could not reach the server. Your details are still on screen - check your connection and try again.';

export async function fetchJson<T = any>(
  input: string,
  init: RequestInit & { timeoutMs?: number } = {}
): Promise<JsonResult<T>> {
  const { timeoutMs = 20000, ...requestInit } = init;

  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return { ok: false, status: 0, data: null, error: OFFLINE_MESSAGE, offline: true };
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const res = await fetch(input, { ...requestInit, signal: controller.signal });
    let data: any = null;
    try {
      data = await res.json();
    } catch {
      data = null;
    }
    if (!res.ok) {
      return {
        ok: false,
        status: res.status,
        data,
        error: data?.error || 'Something went wrong. Please try again.',
        offline: false
      };
    }
    return { ok: true, status: res.status, data, error: null, offline: false };
  } catch (error: any) {
    const aborted = error?.name === 'AbortError';
    const offline = typeof navigator !== 'undefined' && navigator.onLine === false;
    return {
      ok: false,
      status: 0,
      data: null,
      error: offline ? OFFLINE_MESSAGE : aborted ? TIMEOUT_MESSAGE : UNREACHABLE_MESSAGE,
      offline: true
    };
  } finally {
    clearTimeout(timer);
  }
}

export function postJson<T = any>(url: string, body: unknown, init: RequestInit = {}) {
  return fetchJson<T>(url, {
    ...init,
    method: init.method || 'POST',
    headers: { 'Content-Type': 'application/json', ...(init.headers || {}) },
    body: JSON.stringify(body)
  });
}
