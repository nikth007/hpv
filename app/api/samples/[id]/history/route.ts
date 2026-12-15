import { NextResponse } from 'next/server';
import { errorResponse } from '@/lib/api-error';
import { requireUser } from '@/lib/auth';
import { isDemoMode, query } from '@/lib/db';
import { sampleHistory } from '@/lib/mock-store';

// Case-to-case traceability: the full status trail for one sample, oldest first.
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const user = await requireUser();
    const { id } = await params;
    if (isDemoMode) {
      const demo = sampleHistory(user, id);
      if (!demo) return NextResponse.json({ error: 'That sample could not be found.' }, { status: 404 });
      return NextResponse.json(demo);
    }

    const sampleRows = await query<any>(
      `SELECT s.id, s.sample_id as "sampleId", s.center_id as "centerId", s.status,
              p.full_name as "patientName", p.uhid, s.his_visit_id as "hisVisitId", c.name as "centerName"
       FROM samples s
       JOIN patients p ON p.id = s.patient_id
       JOIN centers c ON c.id = s.center_id
       WHERE s.id::text = $1 OR s.sample_id = $1
       LIMIT 1`,
      [id]
    );
    if (!sampleRows.length) return NextResponse.json({ error: 'That sample could not be found.' }, { status: 404 });
    const sample = sampleRows[0];
    if (user.role === 'spoke' && sample.centerId !== user.centerId) {
      return NextResponse.json({ error: 'This sample belongs to another centre.' }, { status: 403 });
    }

    const history = await query<any>(
      `SELECT l.id,
              l.from_status as "fromStatus",
              l.to_status as "toStatus",
              l.performed_at as "performedAt",
              l.notes,
              u.full_name as "performedBy",
              u.role as "performedByRole"
       FROM sample_status_log l
       LEFT JOIN users u ON u.id = l.performed_by_user_id
       WHERE l.sample_id = $1
       ORDER BY l.performed_at ASC, l.id ASC`,
      [sample.id]
    );

    return NextResponse.json({ sample, history });
  } catch (error) {
    return errorResponse(error, 'samples/history');
  }
}
