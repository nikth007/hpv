import { NextResponse } from 'next/server';
import { errorResponse } from '@/lib/api-error';
import { auditLog } from '@/lib/audit';
import { requireUser, roleCan } from '@/lib/auth';
import { isDemoMode, query } from '@/lib/db';
import { DUPLICATE_WINDOW_DAYS, summarise } from '@/lib/duplicates';
import { hisMode, lookupHisPatient } from '@/lib/his';
import { localUhidMatches } from '@/lib/mock-store';
import { isValidUhid, normalizeUhid } from '@/lib/uhid';

// GET /api/patients/uhid?uhid=...
//
// Called when a coordinator types or scans a UHID at the collection desk.
// Answers two questions at once:
//   his    -- who HIS says this UHID is (name, age, phone, today's visit), so
//             the form fills itself and nothing is typed twice;
//   local  -- whether HPV Sethu already holds her (this centre or another),
//             so the coordinator knows before pressing Register whether this
//             is a new woman, a rescreen, a cross-centre link or a block.
export async function GET(request: Request) {
  try {
    const user = await requireUser();
    if (!roleCan(user, 'register')) {
      return NextResponse.json({ error: 'Your role cannot register patients.' }, { status: 403 });
    }
    const uhid = normalizeUhid(new URL(request.url).searchParams.get('uhid'));
    if (!uhid || !isValidUhid(uhid)) {
      return NextResponse.json({ error: 'UHID must be 4 to 30 letters or digits (hyphen and / allowed).' }, { status: 400 });
    }

    const rows = isDemoMode
      ? localUhidMatches(uhid)
      : await query<any>(
          `SELECT p.id as "patientId",
                  p.patient_code as "patientCode",
                  p.full_name as "fullName",
                  p.uhid,
                  p.center_id as "centerId",
                  c.name as "centerName",
                  last.sample_id as "lastSampleId",
                  last.collection_date as "lastCollectionDate",
                  CASE WHEN last.collection_date IS NULL THEN NULL
                       ELSE (now()::date - last.collection_date::date) END as "daysSinceLastSample"
           FROM patients p
           LEFT JOIN centers c ON c.id = p.center_id
           LEFT JOIN LATERAL (
             SELECT s.sample_id, s.collection_date FROM samples s
             WHERE s.patient_id = p.id ORDER BY s.collection_date DESC LIMIT 1
           ) last ON TRUE
           WHERE p.uhid = $1
           ORDER BY last.collection_date DESC NULLS LAST
           LIMIT 10`,
          [uhid]
        );

    const local = rows.map((row) => summarise(row, user));
    const here = local.find((match) => match.sameCenter);
    const days = here?.daysSinceLastSample;
    const outcome = here
      ? (days !== null && days !== undefined && days < DUPLICATE_WINDOW_DAYS ? 'BLOCK' : 'RESCREEN')
      : local.length ? 'LINK' : 'NEW';

    const his = await lookupHisPatient(uhid);

    await auditLog(user, 'HIS_UHID_LOOKUP', 'patient', here?.patientId || null, {
      hisStatus: his.status,
      hisSource: his.source,
      localMatches: local.length,
      outcome
    });

    return NextResponse.json({ uhid, outcome, windowDays: DUPLICATE_WINDOW_DAYS, local, his, hisMode });
  } catch (error) {
    return errorResponse(error, 'patients/uhid');
  }
}
