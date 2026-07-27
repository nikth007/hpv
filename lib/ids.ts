import { istToday } from './time';

// One ID format for the whole programme (brief section 4.2):
//
//   HPV-[SHORT_CODE]-[YYYYMMDD]-[4-digit sequence]     e.g. HPV-STN-20260723-0042
//   PT-[SHORT_CODE]-[YYYYMMDD]-[4-digit sequence]
//   BATCH-[SHORT_CODE]-[YYYYMMDD]-[4-digit sequence]
//
// The sequence resets daily per centre, so a physical label can be traced to a
// centre and a date without a database lookup. Dates are IST calendar dates.
//
// Sequence values come from allocateSequence() in lib/sequence.ts, which is
// race-free. Never derive a sequence from COUNT(*): concurrent coordinators
// read the same count and collide.

export function istDateCode(now = new Date()) {
  return istToday(now).replaceAll('-', '');
}

// Short codes live in centers.short_code. This fallback matches the SQL
// backfill in migration 001 so application and database agree.
export function shortCodeFor(code?: string | null, shortCode?: string | null) {
  if (shortCode) return shortCode.toUpperCase();
  const cleaned = (code || 'HPV').replace(/[^A-Za-z0-9]/g, '');
  return (cleaned.slice(0, 3) || 'HPV').toUpperCase();
}

function formatId(prefix: string, shortCode: string, sequence: number, now?: Date) {
  return `${prefix}-${shortCode}-${istDateCode(now)}-${String(sequence).padStart(4, '0')}`;
}

export function sampleId(shortCode: string, sequence: number, now?: Date) {
  return formatId('HPV', shortCode, sequence, now);
}

export function patientCode(shortCode: string, sequence: number, now?: Date) {
  return formatId('PT', shortCode, sequence, now);
}

export function batchCode(shortCode: string, sequence: number, now?: Date) {
  return formatId('BATCH', shortCode, sequence, now);
}

export function scopeFor(kind: 'sample' | 'patient' | 'batch', centerId?: string | null) {
  return `${kind}:${centerId || 'unknown'}`;
}
