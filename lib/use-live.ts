'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { fetchJson } from './fetch-json';

// Polls an endpoint on an interval and keeps the last good payload on screen.
//
// Two things stop this being wasteful:
//  * polling pauses while the tab is hidden (Page Visibility) and resumes with
//    an immediate fetch, so a backgrounded dashboard costs nothing;
//  * a request is never issued while the previous one is still in flight.
//
// A failed poll does NOT blank the dashboard -- the last known numbers stay up
// and the header shows the connection has dropped, which is the useful
// behaviour on a spoke's unreliable link.
export function useLive<T = any>(url: string, intervalMs = 1000) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [updatedAt, setUpdatedAt] = useState<number | null>(null);
  const [paused, setPaused] = useState(false);
  const inFlight = useRef(false);

  const poll = useCallback(async () => {
    if (inFlight.current) return;
    inFlight.current = true;
    try {
      const res = await fetchJson<T>(url);
      if (res.ok) {
        setData(res.data);
        setError('');
        setUpdatedAt(Date.now());
      } else {
        setError(res.error || 'Live updates interrupted.');
      }
    } finally {
      inFlight.current = false;
      setLoading(false);
    }
  }, [url]);

  useEffect(() => {
    let timer: ReturnType<typeof setInterval> | undefined;

    const start = () => {
      stop();
      poll();
      timer = setInterval(poll, intervalMs);
    };
    const stop = () => { if (timer) clearInterval(timer); timer = undefined; };

    const onVisibility = () => {
      if (document.hidden) { setPaused(true); stop(); }
      else { setPaused(false); start(); }
    };

    if (document.hidden) setPaused(true);
    else start();

    document.addEventListener('visibilitychange', onVisibility);
    return () => { stop(); document.removeEventListener('visibilitychange', onVisibility); };
  }, [poll, intervalMs]);

  return { data, error, loading, updatedAt, paused, refresh: poll };
}
