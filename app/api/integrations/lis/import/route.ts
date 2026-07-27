import { NextResponse } from 'next/server';
import { errorResponse } from '@/lib/api-error';
import { auditLog } from '@/lib/audit';
import { requireUser, roleCan } from '@/lib/auth';
import { isDatabaseEnabled, query } from '@/lib/db';
import { lisImportSchema } from '@/lib/validators';

export async function POST(request: Request) {
  try {
    const user = await requireUser();
    if (!roleCan(user, 'result')) return NextResponse.json({ error: 'Only lab users can import LIS results.' }, { status: 403 });
    const body = lisImportSchema.parse(await request.json());

    if (isDatabaseEnabled) {
      await query(
        `INSERT INTO outbox_events(event_type, aggregate_type, aggregate_id, payload, target_system)
         VALUES('LIS_RESULT_IMPORT_STAGED','integration',gen_random_uuid(),$1,'lis')`,
        [JSON.stringify(body)]
      );
    }

    await auditLog(user, 'LIS_RESULT_IMPORT_STAGED', 'integration', null, { itemCount: Array.isArray(body?.results) ? body.results.length : 1 });
    return NextResponse.json({
      accepted: true,
      message: 'LIS result import is staged for future activation. MVP manual result entry remains the source of truth.'
    });
  } catch (error) {
    return errorResponse(error, 'integrations/lis/import');
  }
}
