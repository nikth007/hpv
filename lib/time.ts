// All timestamps are stored in UTC and displayed in IST (Asia/Kolkata, UTC+5:30).
// Day boundaries for "today" counts must also be IST, otherwise the day rolls over
// at 05:30 IST because Postgres and Vercel both run in UTC.

export const IST_TIMEZONE = 'Asia/Kolkata';

// SQL fragment for "this timestamptz column, as an IST calendar date".
export function istDate(column: string) {
  return `(${column} AT TIME ZONE '${IST_TIMEZONE}')::date`;
}

// SQL fragment for today's IST calendar date.
export const IST_TODAY = `(now() AT TIME ZONE '${IST_TIMEZONE}')::date`;

export function istToday(now = new Date()) {
  return istDayKey(now);
}

// YYYY-MM-DD for the IST calendar day a given instant falls in.
export function istDayKey(value: string | number | Date) {
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: IST_TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  }).format(date);
}

export function isIstToday(value?: string | number | Date | null, now = new Date()) {
  if (!value) return false;
  return istDayKey(value) === istDayKey(now);
}

// "27 Jul 2026" — the format used in the spoke dashboard header.
export function formatIstDate(value?: string | number | Date | null) {
  if (!value) return '-';
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return '-';
  return new Intl.DateTimeFormat('en-IN', {
    timeZone: IST_TIMEZONE,
    day: '2-digit',
    month: 'short',
    year: 'numeric'
  }).format(date);
}

// "27 Jul 2026, 14:35" — for tables and audit views.
export function formatIstDateTime(value?: string | number | Date | null) {
  if (!value) return '-';
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return '-';
  return new Intl.DateTimeFormat('en-IN', {
    timeZone: IST_TIMEZONE,
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false
  }).format(date);
}
