'use client';

import Link from 'next/link';
import { formatIstDate } from '@/lib/time';

type SpokeToday = {
  registeredToday?: number;
  dispatchedToday?: number;
  pendingDispatch?: number;
  resultsToday?: number;
  awaitingResults?: number;
};

type Row = {
  key: keyof SpokeToday;
  label: string;
  hint: string;
  action?: { label: string; href: string };
};

const rows: Row[] = [
  {
    key: 'registeredToday',
    label: 'Registered today',
    hint: 'Samples collected today',
    action: { label: '+ Register new', href: '/register/quick' }
  },
  {
    key: 'dispatchedToday',
    label: 'Dispatched today',
    hint: 'Sent to IOG hub today',
    action: { label: 'View manifest', href: '/batches' }
  },
  {
    key: 'pendingDispatch',
    label: 'Pending dispatch',
    hint: 'Collected, not yet sent',
    action: { label: 'Create manifest', href: '/batches' }
  },
  {
    key: 'resultsToday',
    label: 'Results received',
    hint: 'Reported by the lab today',
    action: { label: 'View results', href: '/samples?resulted=true&today=false' }
  },
  {
    key: 'awaitingResults',
    label: 'Awaiting results',
    hint: 'Sent, result not yet reported'
  }
];

export default function SpokeTodayCard({
  centerName,
  data,
  loading
}: {
  centerName?: string;
  data?: SpokeToday | null;
  loading?: boolean;
}) {
  return (
    <div className="today-card">
      <div className="today-head">
        <strong>{centerName || 'Your center'}</strong>
        <span>Today: {formatIstDate(new Date())}</span>
      </div>
      <ul className="today-rows">
        {rows.map((row) => (
          <li key={row.key}>
            <div className="today-label">
              <strong>{row.label}</strong>
              <span>{row.hint}</span>
            </div>
            <div className="today-num" aria-live="polite">
              {loading ? '—' : data?.[row.key] ?? 0}
            </div>
            <div className="today-action">
              {row.action && (
                <Link className="btn secondary" href={row.action.href}>
                  {row.action.label}
                </Link>
              )}
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}
