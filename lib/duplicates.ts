import { query } from './db';
import type { SessionUser } from './types';

// Brief section 4.1, extended for NHM HIS. Before saving a registration:
//   * the HIS UHID is matched first -- it is the woman's identity in HIS;
//   * then Aadhaar / ABHA hashes, for women registered before UHID capture;
//   * an Aadhaar/ABHA that already belongs to a DIFFERENT UHID is refused,
//     because one of the two identifiers has been entered for the wrong woman;
//   * same centre within 30 days -> block, showing the previous sample;
//   * same centre longer ago -> a later screening round: reuse the record
//     (and fill in her UHID if that record did not have one yet);
//   * another centre -> allowed, and the two records are linked.
//
// The previous behaviour was a blanket block backed by a global unique index,
// which made cross-spoke re-registration and rescreening impossible.

export const DUPLICATE_WINDOW_DAYS = 30;

export type MatchedBy = 'uhid' | 'identifier';

export type DuplicateDecision =
  | { action: 'BLOCK'; message: string; match: MatchSummary }
  | { action: 'REUSE'; patientId: string; match: MatchSummary; matchedBy: MatchedBy; setUhid?: string }
  | { action: 'LINK'; match: MatchSummary; matchedBy: MatchedBy }
  | { action: 'CREATE' };

export type MatchSummary = {
  patientId: string;
  patientCode: string;
  fullName?: string;
  uhid?: string | null;
  centerId: string | null;
  centerName?: string;
  sameCenter: boolean;
  lastSampleId?: string | null;
  lastCollectionDate?: string | null;
  daysSinceLastSample?: number | null;
};

async function findMatches(aadhaarHash: string | null, abhaHash: string | null, uhid: string | null) {
  if (!aadhaarHash && !abhaHash && !uhid) return [];
  return query<any>(
    `SELECT p.id as "patientId",
            p.patient_code as "patientCode",
            p.full_name as "fullName",
            p.uhid,
            ($3::text IS NOT NULL AND p.uhid = $3) as "matchedByUhid",
            p.center_id as "centerId",
            c.name as "centerName",
            last.sample_id as "lastSampleId",
            last.collection_date as "lastCollectionDate",
            CASE WHEN last.collection_date IS NULL THEN NULL
                 ELSE (now()::date - last.collection_date::date) END as "daysSinceLastSample"
     FROM patients p
     LEFT JOIN patient_identifiers pi ON pi.patient_id = p.id
     LEFT JOIN centers c ON c.id = p.center_id
     LEFT JOIN LATERAL (
       SELECT s.sample_id, s.collection_date
       FROM samples s WHERE s.patient_id = p.id
       ORDER BY s.collection_date DESC LIMIT 1
     ) last ON TRUE
     WHERE ($1::text IS NOT NULL AND pi.aadhaar_hash = $1)
        OR ($2::text IS NOT NULL AND pi.abha_hash = $2)
        OR ($3::text IS NOT NULL AND p.uhid = $3)
     ORDER BY last.collection_date DESC NULLS LAST`,
    [aadhaarHash, abhaHash, uhid]
  );
}

// Another centre's patient must not be disclosed in full to a spoke user, so a
// cross-centre match reports the centre and dates but withholds the name.
export function summarise(row: any, user: SessionUser): MatchSummary {
  const sameCenter = row.centerId === user.centerId;
  const canSee = sameCenter || user.role !== 'spoke';
  return {
    patientId: row.patientId,
    patientCode: row.patientCode,
    fullName: canSee ? row.fullName : undefined,
    uhid: row.uhid ?? null,
    centerId: row.centerId,
    centerName: row.centerName,
    sameCenter,
    lastSampleId: row.lastSampleId,
    lastCollectionDate: row.lastCollectionDate,
    daysSinceLastSample: row.daysSinceLastSample === null || row.daysSinceLastSample === undefined
      ? null
      : Number(row.daysSinceLastSample)
  };
}

function formatWhen(date?: string | null) {
  return date
    ? new Date(date).toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata', day: '2-digit', month: 'short', year: 'numeric' })
    : 'recently';
}

// Shared by the database path and the demo store, so both apply one rule set.
export function decideFromMatches(
  rows: any[],
  user: SessionUser,
  uhid: string | null
): DuplicateDecision {
  if (!rows.length) return { action: 'CREATE' };

  if (uhid) {
    const conflict = rows.find((row) => !row.matchedByUhid && row.uhid && row.uhid !== uhid);
    if (conflict) {
      const match = summarise(conflict, user);
      const where = match.sameCenter ? `UHID ${conflict.uhid} at this centre` : `a different UHID at ${match.centerName || 'another centre'}`;
      return {
        action: 'BLOCK',
        message: `This Aadhaar/ABHA is already recorded against ${where}. Check the UHID with HIS before registering.`,
        match
      };
    }
  }

  const uhidRows = uhid ? rows.filter((row) => row.matchedByUhid) : [];
  const matchedBy: MatchedBy = uhidRows.length ? 'uhid' : 'identifier';
  const candidates = uhidRows.length ? uhidRows : rows;

  const sameCenterRow = candidates.find((row) => row.centerId === user.centerId);
  if (sameCenterRow) {
    const match = summarise(sameCenterRow, user);
    const days = match.daysSinceLastSample;
    if (days !== null && days !== undefined && days < DUPLICATE_WINDOW_DAYS) {
      const who = matchedBy === 'uhid' ? `This woman (UHID ${uhid})` : 'This person';
      return {
        action: 'BLOCK',
        message: `${who} was already registered here ${days} day${days === 1 ? '' : 's'} ago. Sample ${match.lastSampleId} was collected on ${formatWhen(match.lastCollectionDate)}.`,
        match
      };
    }
    // A sample was last taken more than 30 days ago (or never): this is a new
    // screening round for a patient we already hold. Reuse the record, and
    // record her UHID on it if it was registered before UHID capture.
    return {
      action: 'REUSE',
      patientId: match.patientId,
      match,
      matchedBy,
      setUhid: uhid && !sameCenterRow.uhid ? uhid : undefined
    };
  }

  return { action: 'LINK', match: summarise(candidates[0], user), matchedBy };
}

export async function decideDuplicate(
  user: SessionUser,
  aadhaarHash: string | null,
  abhaHash: string | null,
  uhid: string | null = null
): Promise<DuplicateDecision> {
  const rows = await findMatches(aadhaarHash, abhaHash, uhid);
  return decideFromMatches(rows, user, uhid);
}

export async function linkPatients(
  user: SessionUser,
  patientId: string,
  linkedPatientId: string,
  reason: 'SAME_IDENTIFIER_DIFFERENT_CENTER' | 'SAME_UHID_DIFFERENT_CENTER' = 'SAME_IDENTIFIER_DIFFERENT_CENTER'
) {
  if (patientId === linkedPatientId) return;
  // Store both directions so a lookup from either centre finds the other.
  await query(
    `INSERT INTO patient_links(patient_id, linked_patient_id, link_reason, created_by)
     VALUES($1,$2,$3,$4), ($2,$1,$3,$4)
     ON CONFLICT (patient_id, linked_patient_id) DO NOTHING`,
    [patientId, linkedPatientId, reason, user.id]
  );
}
