import { NextResponse } from 'next/server';
import { databaseConfigError, isDatabaseEnabled, isDemoMode, query } from '@/lib/db';

export async function GET() {
  if (databaseConfigError) {
    return NextResponse.json(
      {
        ok: false,
        mode: 'misconfigured',
        database: 'missing',
        error: databaseConfigError
      },
      { status: 500 }
    );
  }

  if (isDemoMode) {
    return NextResponse.json({
      ok: true,
      mode: 'demo',
      database: 'not used'
    });
  }

  if (!isDatabaseEnabled) {
    return NextResponse.json(
      {
        ok: false,
        mode: 'misconfigured',
        database: 'disabled'
      },
      { status: 500 }
    );
  }

  // This endpoint is unauthenticated, so it proves connectivity without
  // disclosing programme size. It previously returned the live patient count.
  try {
    await query(`SELECT 1`);
  } catch {
    return NextResponse.json({ ok: false, mode: 'database', database: 'unreachable' }, { status: 503 });
  }
  return NextResponse.json({
    ok: true,
    mode: 'database',
    database: 'connected'
  });
}
