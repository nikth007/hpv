import { NextResponse } from 'next/server';
import { errorResponse } from '@/lib/api-error';
import { auditLog } from '@/lib/audit';
import { requireUser } from '@/lib/auth';
import { isDatabaseEnabled, query } from '@/lib/db';
import { abdmLinkSchema } from '@/lib/validators';

export async function POST(request: Request) {
  try {
    const user = await requireUser();
    if (!['admin', 'hub'].includes(user.role)) return NextResponse.json({ error: 'Only hub and admin users can stage ABDM activity.' }, { status: 403 });
    const body = abdmLinkSchema.parse(await request.json());

    if (isDatabaseEnabled) {
      await query(
        `INSERT INTO outbox_events(event_type, aggregate_type, aggregate_id, payload, target_system)
         VALUES('ABDM_ABHA_LINK_STAGED','integration',gen_random_uuid(),$1,'abdm')`,
        [JSON.stringify(body)]
      );
    }

    await auditLog(user, 'ABDM_ABHA_LINK_STAGED', 'integration', null, { patientId: body?.patientId });
    return NextResponse.json({
      accepted: true,
      message: 'ABDM/ABHA integration is prepared but not activated in this MVP.'
    });
  } catch (error) {
    return errorResponse(error, 'integrations/abdm');
  }
}
