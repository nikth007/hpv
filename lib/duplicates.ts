import { query } from './db';
import type { SessionUser } from './types';

// Brief section 4.1. Before saving a registration:
//   * identifier already used at THIS centre within 30 days -> block, showing
//     the previous sample ID and date;
//   * identifier already used at THIS centre longer ago -> this is a later
//     screening round: reuse the existing patient and add a new sample;
//   * identifier used at ANOTHER centre -> warn but allow, and link the two
//     records.
//
// The previous behaviour was a blanket block backed by a global unique index,
// which made cross-spoke re-registration and rescreening impossible.

export const DUPLICATE_WINDOW_DAYS = 30;

export type DuplicateDecision =
  | { action: 'BLOCK'; message: string; match: MatchSummary }
  | { action: 'REUSE'; patientId: string; match: MatchSummary }
  | { action: 'LINK'; match: MatchSummary }
  | { action: 'CREATE' };

export type MatchSummary = {
  patientId: string;
  patientCode: string;
  fullName?: string;
  centerId: string | null;
  centerName?: string;
  sameCenter: boolean;
  lastSampleId?: string | null;
  lastCollectionDate?: string | null;
  daysSinceLastSample?: number | null;
};

async function findMatches(aadhaarHash: string | null, abhaHash: string | null) {
  if (!aadhaarHash && !abhaHash) return [];
  return query<any>(
    `SELECT p.id as "patientId",
            p.patient_code as "patientCode",
            p.full_name as "fullName",
            p.center_id as "centerId",
            c.name as "centerName",
            last.sample_id as "lastSampleId",
            last.collection_date as "lastCollectionDate",
            CASE WHEN last.collection_date IS NULL THEN NULL
                 ELSE (now()::date - last.collection_date::date) END as "daysSinceLastSample"
     FROM patients p
     JOIN patient_identifiers pi ON pi.patient_id = p.id
     LEFT JOIN centers c ON c.id = p.center_id
     LEFT JOIN LATERAL (
       SELECT s.sample_id, s.collection_date
       FROM samples s WHERE s.patient_id = p.id
       ORDER BY s.collection_date DESC LIMIT 1
     ) last ON TRUE
     WHERE ($1::text IS NOT NULL AND pi.aadhaar_hash = $1)
        OR ($2::text IS NOT NULL AND pi.abha_hash = $2)
     ORDER BY (p.center_id IS NOT DISTINCT FROM $3) DESC, last.collection_date DESC NULLS LAST`,
    [aadhaarHash, abhaHash, null]
  );
}

// Another centre's patient must not be disclosed in full to a spoke user, so a
// cross-centre match reports the centre and dates but withholds the name.
function summarise(row: any, user: SessionUser): MatchSummary {
  const sameCenter = row.centerId === user.centerId;
  return {
    patientId: row.patientId,
    patientCode: row.patientCode,
    fullName: sameCenter || user.role !== 'spoke' ? row.fullName : undefined,
    centerId: row.centerId,
    centerName: row.centerName,
    sameCenter,
    lastSampleId: row.lastSampleId,
    lastCollectionDate: row.lastCollectionDate,
    daysSinceLastSample: row.daysSinceLastSample
  };
}

export async function decideDuplicate(
  user: SessionUser,
  aadhaarHash: string | null,
  abhaHash: string | null
): Promise<DuplicateDecision> {
  const rows = await findMatches(aadhaarHash, abhaHash);
  if (!rows.length) return { action: 'CREATE' };

  const sameCenterRow = rows.find((row) => row.centerId === user.centerId);
  if (sameCenterRow) {
    const match = summarise(sameCenterRow, user);
    const days = match.daysSinceLastSample;
    if (days !== null && days !== undefined && days < DUPLICATE_WINDOW_DAYS) {
      const when = match.lastCollectionDate
        ? new Date(match.lastCollectionDate).toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata', day: '2-digit', month: 'short', year: 'numeric' })
        : 'recently';
      return {
        action: 'BLOCK',
        message: `This person was already registered here ${days} day${days === 1 ? '' : 's'} ago. Sample ${match.lastSampleId} was collected on ${when}.`,
        match
      };
    }
    // A sample was last taken more than 30 days ago (or never): this is a new
    // screening round for a patient we already hold. Reuse the record.
    return { action: 'REUSE', patientId: match.patientId, match };
  }

  return { action: 'LINK', match: summarise(rows[0], user) };
}

export async function linkPatients(user: SessionUser, patientId: string, linkedPatientId: string) {
  if (patientId === linkedPatientId) return;
  // Store both directions so a lookup from either centre finds the other.
  await query(
    `INSERT INTO patient_links(patient_id, linked_patient_id, created_by)
     VALUES($1,$2,$3), ($2,$1,$3)
     ON CONFLICT (patient_id, linked_patient_id) DO NOTHING`,
    [patientId, linkedPatientId, user.id]
  );
}
