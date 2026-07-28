'use client';

import { Activity, PauseCircle, WifiOff } from 'lucide-react';
import { useEffect, useState } from 'react';
import { formatIstDateTime } from '@/lib/time';

// Shows that the numbers on screen really are live, and -- more importantly --
// says so when they have stopped being live. A dashboard that silently freezes
// is worse than one that never claimed to update.
export default function LiveBadge({
  updatedAt, paused, error
}: { updatedAt: number | null; paused: boolean; error?: string }) {
  const [, tick] = useState(0);
  // Re-render every second so "3s ago" stays honest even between polls.
  useEffect(() => {
    const t = setInterval(() => tick((n) => n + 1), 1000);
    return () => clearInterval(t);
  }, []);

  if (error) {
    return (
      <span className="live-badge is-error" role="status">
        <WifiOff size={14} aria-hidden="true" />
        Not updating — showing last known figures
      </span>
    );
  }
  if (paused) {
    return (
      <span className="live-badge is-paused" role="status">
        <PauseCircle size={14} aria-hidden="true" />
        Paused while this tab is in the background
      </span>
    );
  }

  const seconds = updatedAt ? Math.max(0, Math.round((Date.now() - updatedAt) / 1000)) : null;
  return (
    <span className="live-badge" role="status" title={updatedAt ? `Last updated ${formatIstDateTime(updatedAt)} IST` : undefined}>
      <span className="live-dot" aria-hidden="true" />
      <Activity size={14} aria-hidden="true" />
      Live{seconds !== null && seconds > 1 ? ` · ${seconds}s ago` : ''}
    </span>
  );
}
