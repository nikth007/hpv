import { query } from './db';
import { istToday } from './time';
import { patientCode, sampleId, batchCode, scopeFor, shortCodeFor } from './ids';

// Atomic daily counter allocation.
//
// INSERT ... ON CONFLICT DO UPDATE ... RETURNING is a single statement, so the
// row lock is held for its whole duration and two concurrent coordinators can
// never be handed the same value. This replaces the previous
// `SELECT count(*) ... WHERE sample_id LIKE 'prefix%'` approach, which both
// raced and forced a sequential scan of `samples` on every registration.
export async function allocateSequence(scope: string, day = istToday()) {
  const rows = await query<{ next_value: number }>(
    `INSERT INTO id_sequences(scope, seq_date, next_value)
     VALUES($1, $2::date, 1)
     ON CONFLICT (scope, seq_date)
       DO UPDATE SET next_value = id_sequences.next_value + 1, updated_at = now()
     RETURNING next_value`,
    [scope, day]
  );
  return rows[0].next_value;
}

// Centres own their short code; falling back to a derivation of `code` keeps
// convention #6 intact (a new spoke needs a database insert, not a code change).
export async function centerShortCode(centerId?: string | null) {
  if (!centerId) return 'HPV';
  const rows = await query<{ code: string; shortCode: string | null }>(
    `SELECT code, short_code as "shortCode" FROM centers WHERE id = $1 LIMIT 1`,
    [centerId]
  );
  const row = rows[0];
  return shortCodeFor(row?.code, row?.shortCode);
}

export async function nextSampleId(centerId?: string | null, shortCode?: string) {
  const code = shortCode || (await centerShortCode(centerId));
  return sampleId(code, await allocateSequence(scopeFor('sample', centerId)));
}

export async function nextPatientCode(centerId?: string | null, shortCode?: string) {
  const code = shortCode || (await centerShortCode(centerId));
  return patientCode(code, await allocateSequence(scopeFor('patient', centerId)));
}

export async function nextBatchCode(centerId?: string | null, shortCode?: string) {
  const code = shortCode || (await centerShortCode(centerId));
  return batchCode(code, await allocateSequence(scopeFor('batch', centerId)));
}
