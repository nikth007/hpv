import { NextResponse } from 'next/server';
import { AppError, errorResponse } from '@/lib/api-error';
import { auditLog, outboxEvent, recordStatusChange } from '@/lib/audit';
import { requireUser, roleCan } from '@/lib/auth';
import { isDemoMode, query } from '@/lib/db';
import { createSample, listSamples } from '@/lib/mock-store';
import { sampleSchema } from '@/lib/validators';
import { IST_TODAY, istDate } from '@/lib/time';
import { nextSampleId } from '@/lib/sequence';

function sampleSelect() {
  return `
    SELECT s.id,
           s.sample_id as "sampleId",
           s.patient_id as "patientId",
           p.full_name as "patientName",
           p.uhid,
           s.his_visit_id as "hisVisitId",
           pi.aadhaar_last4 as "aadhaarLast4",
           s.center_id as "centerId",
           c.name as "centerName",
           s.collection_mode as "collectionMode",
           s.collection_date as "collectionDate",
           s.status,
           s.condition_status as "conditionStatus",
           lr.result,
           lr.reported_at as "reportedAt",
           hub.received_at as "receivedAt",
           CASE WHEN hub.received_at IS NULL THEN NULL
                ELSE (${IST_TODAY} - ${istDate('hub.received_at')}) END as "daysWaiting"
    FROM samples s
    JOIN patients p ON p.id = s.patient_id
    LEFT JOIN patient_identifiers pi ON pi.patient_id = p.id
    JOIN centers c ON c.id = s.center_id
    LEFT JOIN lab_results lr ON lr.sample_id = s.id
    LEFT JOIN LATERAL (
      SELECT b.received_at
      FROM dispatch_batch_samples dbs
      JOIN dispatch_batches b ON b.id = dbs.dispatch_batch_id
      WHERE dbs.sample_id = s.id AND b.received_at IS NOT NULL
      ORDER BY b.received_at DESC LIMIT 1
    ) hub ON TRUE
  `;
}

export async function POST(request: Request) {
  try {
    const user = await requireUser();
    if (!roleCan(user, 'collect')) return NextResponse.json({ error: 'Your role cannot collect samples.' }, { status: 403 });
    const body = sampleSchema.parse(await request.json());
    if (isDemoMode) {
      const sample = createSample(body, user);
      return NextResponse.json({ sample }, { status: 201 });
    }

    const patientRows = await query<any>(`SELECT id, center_id FROM patients WHERE id = $1 LIMIT 1`, [body.patientId]);
    if (!patientRows.length) return NextResponse.json({ error: 'That patient could not be found.' }, { status: 404 });
    if (user.role === 'spoke' && patientRows[0].center_id !== user.centerId) {
      return NextResponse.json({ error: 'This patient belongs to another centre, so you cannot collect their sample.' }, { status: 403 });
    }

    // Sequence allocation is atomic, so concurrent coordinators at the same spoke
    // cannot be handed the same barcode. One retry covers the case where the
    // sequence table was seeded behind an ID issued by the old scheme.
    let rows: any[] = [];
    for (let attempt = 0; attempt < 3 && !rows.length; attempt += 1) {
      const sampleCode = await nextSampleId(user.centerId);
      try {
        rows = await query<any>(
          `INSERT INTO samples(sample_id, patient_id, center_id, collection_mode, collected_by, his_visit_id)
           VALUES($1,$2,$3,$4,$5,$6)
           RETURNING id`,
          [sampleCode, body.patientId, user.centerId, body.collectionMode, user.id, body.hisVisitId || null]
        );
      } catch (error: any) {
        if (!String(error?.message || '').includes('duplicate key')) throw error;
      }
    }
    if (!rows.length) throw new AppError('Could not generate a sample barcode just now. Please try again.', 409);

    const sampleId = rows[0].id;
    const sampleRows = await query<any>(`${sampleSelect()} WHERE s.id = $1`, [sampleId]);
    await recordStatusChange(user, sampleId, null, 'COLLECTED', `Collected at ${user.centerName || 'spoke'}`);
    await auditLog(user, 'SAMPLE_CREATED', 'sample', sampleId, { sampleId: sampleRows[0].sampleId, patientId: body.patientId });
    await outboxEvent('SAMPLE_COLLECTED', 'sample', sampleId, sampleRows[0], 'his');
    return NextResponse.json({ sample: sampleRows[0] }, { status: 201 });
  } catch (error) {
    return errorResponse(error, 'samples');
  }
}

export async function GET(request: Request) {
  try {
    const user = await requireUser();
    const url = new URL(request.url);
    const id = url.searchParams.get('id') || undefined;
    const ids = url.searchParams.get('ids')?.split(',').map((item) => item.trim()).filter(Boolean) || [];
    const labPending = url.searchParams.get('labPending') === 'true';
    const status = url.searchParams.get('status') || undefined;
    const q = url.searchParams.get('q') || undefined;
    const today = url.searchParams.get('today') === 'true';
    const resulted = url.searchParams.get('resulted') === 'true';
    if (isDemoMode) return NextResponse.json({ samples: listSamples(user, { id, ids, labPending, status, q, today, resulted }) });

    const params: any[] = [];
    let where = 'WHERE TRUE';
    if (ids.length) {
      params.push(ids);
      where += ` AND s.id = ANY($${params.length}::uuid[])`;
    }
    if (id) {
      params.push(id);
      where += ` AND (s.id::text = $${params.length} OR s.sample_id = $${params.length})`;
    }
    if (q) {
      params.push(`%${q}%`);
      where += ` AND (s.sample_id ILIKE $${params.length} OR p.full_name ILIKE $${params.length} OR p.mobile ILIKE $${params.length} OR p.uhid ILIKE $${params.length})`;
    }
    if (status) {
      params.push(status);
      where += ` AND s.status = $${params.length}`;
    }
    if (today) {
      where += ` AND ${istDate('s.collection_date')} = ${IST_TODAY}`;
    }
    if (resulted) {
      where += ` AND lr.id IS NOT NULL`;
    }
    if (labPending) {
      where += ` AND s.status IN ('RECEIVED_AT_HUB','IN_PROCESS')`;
      where += ` AND NOT EXISTS (SELECT 1 FROM lab_results lr WHERE lr.sample_id = s.id)`;
    }
    if (user.role === 'spoke') {
      params.push(user.centerId);
      where += ` AND s.center_id = $${params.length}`;
    }

    // Brief section 3.5: the lab works the queue oldest-first, so the longest
    // waiting sample is reported first. Other views stay newest-first.
    const order = labPending
      ? 'ORDER BY hub.received_at ASC NULLS LAST, s.collection_date ASC'
      : 'ORDER BY s.created_at DESC';
    const samples = await query<any>(`${sampleSelect()} ${where} ${order} LIMIT 200`, params);
    return NextResponse.json({ samples });
  } catch (error) {
    return errorResponse(error, 'samples');
  }
}
