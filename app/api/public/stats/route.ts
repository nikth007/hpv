import { NextResponse } from 'next/server';
import { isDemoMode, isDatabaseEnabled, query } from '@/lib/db';
import { publicStats } from '@/lib/mock-store';

// Programme reach for the public homepage. Unauthenticated, so it is
// deliberately narrow:
//
//  * aggregate counts only -- never a per-centre or per-patient figure;
//  * operational reach only (women screened, samples, results delivered,
//    centres live). No positivity rate: that is a clinical figure which
//    invites misreading out of context, and a public page is exactly the wrong
//    place for it. Positivity stays behind the /reports role guard.
//
// Failure is not an error here. If the database is unreachable the homepage
// still renders; it simply omits the numbers rather than showing an error to a
// member of the public.
export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    if (isDemoMode) return NextResponse.json(publicStats());
    if (!isDatabaseEnabled) return NextResponse.json({ available: false });

    const rows = await query<any>(
      `SELECT json_build_object(
        'womenScreened', (SELECT count(DISTINCT p.id)::int FROM patients p),
        'samplesCollected', (SELECT count(*)::int FROM samples),
        'resultsDelivered', (SELECT count(*)::int FROM lab_results),
        'centresLive', (SELECT count(*)::int FROM centers WHERE active),
        'districts', (SELECT count(DISTINCT district)::int FROM centers WHERE active AND district IS NOT NULL)
      ) AS payload`
    );

    return NextResponse.json({ available: true, ...rows[0].payload });
  } catch {
    // Never surface an internal error on a public page.
    return NextResponse.json({ available: false });
  }
}
