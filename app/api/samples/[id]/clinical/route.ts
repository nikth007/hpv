import { NextResponse } from 'next/server';
import { errorResponse } from '@/lib/api-error';
import { auditLog } from '@/lib/audit';
import { requireUser, roleCan } from '@/lib/auth';
import { isDemoMode, query } from '@/lib/db';
import { updateClinicalDetails } from '@/lib/mock-store';
import { clinicalDetailsSchema } from '@/lib/validators';

// Phase 2 of the two-phase flow: clinical detail added after the queue has
// moved on. Never required to create the sample.
export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const user = await requireUser();
    if (!roleCan(user, 'collect')) {
      return NextResponse.json({ error: 'Your role cannot update sample details.' }, { status: 403 });
    }
    const { id } = await params;
    const body = clinicalDetailsSchema.parse(await request.json());

    if (isDemoMode) {
      const sample = updateClinicalDetails(user, id, body);
      if (!sample) return NextResponse.json({ error: 'That sample could not be found.' }, { status: 404 });
      return NextResponse.json({ sample });
    }

    const existing = await query<any>(
      `SELECT id, center_id FROM samples WHERE id::text = $1 OR sample_id = $1 LIMIT 1`,
      [id]
    );
    if (!existing.length) return NextResponse.json({ error: 'That sample could not be found.' }, { status: 404 });
    if (user.role === 'spoke' && existing[0].center_id !== user.centerId) {
      return NextResponse.json({ error: 'This sample belongs to another centre.' }, { status: 403 });
    }

    const rows = await query<any>(
      `UPDATE samples
       SET clinical_indication = COALESCE($1, clinical_indication),
           referring_clinician = COALESCE($2, referring_clinician),
           previous_test_history = COALESCE($3, previous_test_history),
           clinical_details_updated_at = now(),
           updated_at = now()
       WHERE id = $4
       RETURNING id,
                 sample_id as "sampleId",
                 clinical_indication as "clinicalIndication",
                 referring_clinician as "referringClinician",
                 previous_test_history as "previousTestHistory"`,
      [body.clinicalIndication ?? null, body.referringClinician ?? null, body.previousTestHistory ?? null, existing[0].id]
    );

    await auditLog(user, 'SAMPLE_CLINICAL_DETAILS_UPDATED', 'sample', existing[0].id, {
      fields: Object.keys(body).filter((key) => (body as any)[key] !== undefined)
    });
    return NextResponse.json({ sample: rows[0] });
  } catch (error) {
    return errorResponse(error, 'samples/clinical');
  }
}
