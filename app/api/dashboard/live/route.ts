import { NextResponse } from 'next/server';
import { errorResponse } from '@/lib/api-error';
import { requireUser } from '@/lib/auth';
import { isDemoMode, query } from '@/lib/db';
import { liveDashboardFor } from '@/lib/mock-store';
import { IST_TODAY, istDate } from '@/lib/time';

// Polled once a second by the dashboard, so it is deliberately ONE round trip:
// a single statement returning one JSON document. Every count is a subquery over
// an indexed column on small tables.
//
// Spokes see only their own centre; hub and admin see the whole programme.
export const dynamic = 'force-dynamic';

const POSITIVE = `('POSITIVE_HPV_16','POSITIVE_HPV_18','POSITIVE_OTHER_HR_HPV')`;

export async function GET() {
  try {
    const user = await requireUser();
    const scope = user.role === 'spoke' ? user.centerId : null;

    if (isDemoMode) {
      return NextResponse.json({ ...liveDashboardFor(user), serverTime: new Date().toISOString() });
    }

    const rows = await query<any>(
      `SELECT json_build_object(
        'today', json_build_object(
          'registered', (SELECT count(*)::int FROM samples s
             WHERE ($1::uuid IS NULL OR s.center_id = $1)
               AND ${istDate('s.collection_date')} = ${IST_TODAY}),
          'dispatched', (SELECT count(*)::int FROM samples s
             JOIN dispatch_batch_samples dbs ON dbs.sample_id = s.id
             JOIN dispatch_batches b ON b.id = dbs.dispatch_batch_id
             WHERE ($1::uuid IS NULL OR s.center_id = $1)
               AND ${istDate('b.dispatched_at')} = ${IST_TODAY}),
          'pendingDispatch', (SELECT count(*)::int FROM samples s
             WHERE ($1::uuid IS NULL OR s.center_id = $1) AND s.status = 'COLLECTED'),
          'resultsToday', (SELECT count(*)::int FROM lab_results lr
             JOIN samples s ON s.id = lr.sample_id
             WHERE ($1::uuid IS NULL OR s.center_id = $1)
               AND ${istDate('lr.reported_at')} = ${IST_TODAY}),
          'awaitingResults', (SELECT count(*)::int FROM samples s
             WHERE ($1::uuid IS NULL OR s.center_id = $1)
               AND s.status IN ('DISPATCHED','RECEIVED_AT_HUB','IN_PROCESS')
               AND NOT EXISTS (SELECT 1 FROM lab_results lr WHERE lr.sample_id = s.id))
        ),
        'programme', json_build_object(
          'patients', (SELECT count(*)::int FROM patients p WHERE ($1::uuid IS NULL OR p.center_id = $1)),
          'samples', (SELECT count(*)::int FROM samples s WHERE ($1::uuid IS NULL OR s.center_id = $1)),
          'screened', (SELECT count(*)::int FROM lab_results lr JOIN samples s ON s.id = lr.sample_id
             WHERE ($1::uuid IS NULL OR s.center_id = $1)),
          'positive', (SELECT count(*)::int FROM lab_results lr JOIN samples s ON s.id = lr.sample_id
             WHERE ($1::uuid IS NULL OR s.center_id = $1) AND lr.result IN ${POSITIVE}),
          'referrals', (SELECT count(*)::int FROM referrals r LEFT JOIN samples s ON s.id = r.sample_id
             WHERE ($1::uuid IS NULL OR s.center_id = $1)),
          'referralsAttended', (SELECT count(*)::int FROM referrals r LEFT JOIN samples s ON s.id = r.sample_id
             WHERE ($1::uuid IS NULL OR s.center_id = $1) AND r.follow_up_status IN ('VISITED','COMPLETED')),
          'lostToFollowUp', (SELECT count(*)::int FROM referrals r LEFT JOIN samples s ON s.id = r.sample_id
             WHERE ($1::uuid IS NULL OR s.center_id = $1) AND r.follow_up_status = 'LOST_TO_FOLLOWUP'),
          'overdueReferrals', (SELECT count(*)::int FROM referrals r
             LEFT JOIN samples s ON s.id = r.sample_id
             LEFT JOIN lab_results lr ON lr.sample_id = r.sample_id
             WHERE ($1::uuid IS NULL OR s.center_id = $1)
               AND r.follow_up_status = 'PENDING_CONTACT'
               AND lr.reported_at IS NOT NULL
               AND (${IST_TODAY} - ${istDate('lr.reported_at')}) > 14)
        ),
        'pipeline', (SELECT COALESCE(json_agg(x ORDER BY x.ord), '[]'::json) FROM (
            SELECT 1 ord, 'Collected' stage, count(*) FILTER (WHERE s.status = 'COLLECTED')::int n FROM samples s WHERE ($1::uuid IS NULL OR s.center_id = $1)
            UNION ALL SELECT 2, 'In transit', count(*) FILTER (WHERE s.status = 'DISPATCHED')::int FROM samples s WHERE ($1::uuid IS NULL OR s.center_id = $1)
            UNION ALL SELECT 3, 'At hub', count(*) FILTER (WHERE s.status IN ('RECEIVED_AT_HUB','IN_PROCESS'))::int FROM samples s WHERE ($1::uuid IS NULL OR s.center_id = $1)
            UNION ALL SELECT 4, 'Resulted', count(*) FILTER (WHERE s.status IN ('REPORTED','REFERRED'))::int FROM samples s WHERE ($1::uuid IS NULL OR s.center_id = $1)
          ) x),
        'resultMix', json_build_object(
          'negative', (SELECT count(*)::int FROM lab_results lr JOIN samples s ON s.id = lr.sample_id
             WHERE ($1::uuid IS NULL OR s.center_id = $1) AND lr.result = 'NEGATIVE'),
          'positive', (SELECT count(*)::int FROM lab_results lr JOIN samples s ON s.id = lr.sample_id
             WHERE ($1::uuid IS NULL OR s.center_id = $1) AND lr.result IN ${POSITIVE}),
          'inadequate', (SELECT count(*)::int FROM lab_results lr JOIN samples s ON s.id = lr.sample_id
             WHERE ($1::uuid IS NULL OR s.center_id = $1) AND lr.result = 'INVALID_REPEAT_REQUIRED')
        ),
        'genotypes', (SELECT COALESCE(json_agg(g ORDER BY g.label), '[]'::json) FROM (
            SELECT 'HPV 16' label, count(*) FILTER (WHERE lr.result='POSITIVE_HPV_16')::int n FROM lab_results lr JOIN samples s ON s.id=lr.sample_id WHERE ($1::uuid IS NULL OR s.center_id = $1)
            UNION ALL SELECT 'HPV 18', count(*) FILTER (WHERE lr.result='POSITIVE_HPV_18')::int FROM lab_results lr JOIN samples s ON s.id=lr.sample_id WHERE ($1::uuid IS NULL OR s.center_id = $1)
            UNION ALL SELECT 'Other high-risk', count(*) FILTER (WHERE lr.result='POSITIVE_OTHER_HR_HPV')::int FROM lab_results lr JOIN samples s ON s.id=lr.sample_id WHERE ($1::uuid IS NULL OR s.center_id = $1)
          ) g),
        'trend', (SELECT COALESCE(json_agg(t ORDER BY t.day), '[]'::json) FROM (
            SELECT to_char(d, 'YYYY-MM-DD') AS "day",
                   (SELECT count(*)::int FROM samples s
                      WHERE ($1::uuid IS NULL OR s.center_id = $1)
                        AND ${istDate('s.collection_date')} = d::date) n
            FROM generate_series(${IST_TODAY} - 13, ${IST_TODAY}, interval '1 day') d
          ) t),
        'ageBands', (SELECT COALESCE(json_agg(a ORDER BY a.ord), '[]'::json) FROM (
            SELECT 1 ord, 'Under 30' band, count(*)::int n FROM patients p WHERE ($1::uuid IS NULL OR p.center_id = $1) AND COALESCE(p.age_years, 0) < 30
            UNION ALL SELECT 2, '30-39', count(*)::int FROM patients p WHERE ($1::uuid IS NULL OR p.center_id = $1) AND p.age_years BETWEEN 30 AND 39
            UNION ALL SELECT 3, '40-49', count(*)::int FROM patients p WHERE ($1::uuid IS NULL OR p.center_id = $1) AND p.age_years BETWEEN 40 AND 49
            UNION ALL SELECT 4, '50-59', count(*)::int FROM patients p WHERE ($1::uuid IS NULL OR p.center_id = $1) AND p.age_years BETWEEN 50 AND 59
            UNION ALL SELECT 5, '60 and over', count(*)::int FROM patients p WHERE ($1::uuid IS NULL OR p.center_id = $1) AND p.age_years >= 60
          ) a),
        'funnel', (SELECT COALESCE(json_agg(f ORDER BY f.ord), '[]'::json) FROM (
            SELECT 1 ord, 'Referred' stage, count(*) FILTER (WHERE r.follow_up_status IN ('PENDING_CONTACT','CONTACTED','APPOINTMENT_GIVEN','VISITED','COMPLETED'))::int n
              FROM referrals r LEFT JOIN samples s ON s.id = r.sample_id WHERE ($1::uuid IS NULL OR s.center_id = $1)
            UNION ALL SELECT 2, 'Appointment given', count(*) FILTER (WHERE r.follow_up_status IN ('APPOINTMENT_GIVEN','VISITED','COMPLETED'))::int
              FROM referrals r LEFT JOIN samples s ON s.id = r.sample_id WHERE ($1::uuid IS NULL OR s.center_id = $1)
            UNION ALL SELECT 3, 'Attended', count(*) FILTER (WHERE r.follow_up_status IN ('VISITED','COMPLETED'))::int
              FROM referrals r LEFT JOIN samples s ON s.id = r.sample_id WHERE ($1::uuid IS NULL OR s.center_id = $1)
          ) f),
        'bySpoke', (SELECT COALESCE(json_agg(b ORDER BY b.registered DESC, b."centerName"), '[]'::json) FROM (
            SELECT c.name "centerName",
                   (SELECT count(*)::int FROM samples s WHERE s.center_id = c.id) registered,
                   (SELECT count(*)::int FROM lab_results lr JOIN samples s ON s.id = lr.sample_id WHERE s.center_id = c.id) resulted,
                   (SELECT count(*)::int FROM lab_results lr JOIN samples s ON s.id = lr.sample_id WHERE s.center_id = c.id AND lr.result IN ${POSITIVE}) positive,
                   (SELECT count(*)::int FROM samples s WHERE s.center_id = c.id AND ${istDate('s.collection_date')} = ${IST_TODAY}) today
            FROM centers c WHERE c.center_type = 'spoke' AND c.active AND ($1::uuid IS NULL OR c.id = $1)
          ) b)
      ) AS payload`,
      [scope]
    );

    return NextResponse.json({ ...rows[0].payload, serverTime: new Date().toISOString() });
  } catch (error) {
    return errorResponse(error, 'dashboard/live');
  }
}
