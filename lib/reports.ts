import { query } from './db';
import { IST_TIMEZONE, istDate, istToday } from './time';

// Programme reporting (brief section 3.6). Every timestamp these need was
// already being captured; the gap was entirely in the query layer.
//
// All day boundaries are IST calendar dates so a report for "1-31 July" means
// July in Chennai, not July in UTC.

export type DateRange = { from: string; to: string };

export function defaultRange(days = 7): DateRange {
  const to = istToday();
  const start = new Date(`${to}T00:00:00Z`);
  start.setUTCDate(start.getUTCDate() - (days - 1));
  return { from: start.toISOString().slice(0, 10), to };
}

export function monthRange(month: string): DateRange {
  // month is YYYY-MM
  const [year, mon] = month.split('-').map(Number);
  const from = `${month}-01`;
  const lastDay = new Date(Date.UTC(year, mon, 0)).getUTCDate();
  return { from, to: `${month}-${String(lastDay).padStart(2, '0')}` };
}

export function currentMonth() {
  return istToday().slice(0, 7);
}

const POSITIVE = `('POSITIVE_HPV_16','POSITIVE_HPV_18','POSITIVE_OTHER_HR_HPV')`;

function centerScope(centerId?: string | null) {
  return centerId ? ` AND c.id = $3` : '';
}

// Tab 1 -- Daily operations: Spoke | Registered | Dispatched | Received | Resulted | Pending
export async function dailyOperations(range: DateRange, centerId?: string | null) {
  const params: any[] = [range.from, range.to];
  if (centerId) params.push(centerId);
  return query<any>(
    `SELECT c.id as "centerId",
            c.name as "centerName",
            (SELECT count(*)::int FROM samples s
              WHERE s.center_id = c.id
                AND ${istDate('s.collection_date')} BETWEEN $1::date AND $2::date) as registered,
            (SELECT count(*)::int FROM samples s
              JOIN dispatch_batch_samples dbs ON dbs.sample_id = s.id
              JOIN dispatch_batches b ON b.id = dbs.dispatch_batch_id
              WHERE s.center_id = c.id
                AND ${istDate('b.dispatched_at')} BETWEEN $1::date AND $2::date) as dispatched,
            (SELECT count(*)::int FROM samples s
              JOIN dispatch_batch_samples dbs ON dbs.sample_id = s.id
              JOIN dispatch_batches b ON b.id = dbs.dispatch_batch_id
              WHERE s.center_id = c.id
                AND b.received_at IS NOT NULL
                AND dbs.receive_status IN ('RECEIVED','DAMAGED')
                AND ${istDate('b.received_at')} BETWEEN $1::date AND $2::date) as "receivedAtHub",
            (SELECT count(*)::int FROM lab_results lr
              JOIN samples s ON s.id = lr.sample_id
              WHERE s.center_id = c.id
                AND ${istDate('lr.reported_at')} BETWEEN $1::date AND $2::date) as resulted,
            (SELECT count(*)::int FROM samples s
              WHERE s.center_id = c.id
                AND s.status IN ('DISPATCHED','RECEIVED_AT_HUB','IN_PROCESS')
                AND NOT EXISTS (SELECT 1 FROM lab_results lr WHERE lr.sample_id = s.id)) as "pendingResult"
     FROM centers c
     WHERE c.center_type = 'spoke' AND c.active${centerScope(centerId)}
     ORDER BY c.name`,
    params
  );
}

// Tab 2 -- Results summary per spoke for a month, with positivity rate.
export async function resultsSummary(range: DateRange, centerId?: string | null) {
  const params: any[] = [range.from, range.to];
  if (centerId) params.push(centerId);
  return query<any>(
    `SELECT c.id as "centerId",
            c.name as "centerName",
            count(lr.id)::int as screened,
            count(*) FILTER (WHERE lr.result IN ${POSITIVE})::int as positive,
            count(*) FILTER (WHERE lr.result = 'POSITIVE_HPV_16')::int as "hpv16",
            count(*) FILTER (WHERE lr.result = 'POSITIVE_HPV_18')::int as "hpv18",
            count(*) FILTER (WHERE lr.result = 'POSITIVE_OTHER_HR_HPV')::int as "otherHighRisk",
            count(*) FILTER (WHERE lr.result = 'NEGATIVE')::int as negative,
            count(*) FILTER (WHERE lr.result = 'INVALID_REPEAT_REQUIRED')::int as inadequate
     FROM centers c
     LEFT JOIN samples s ON s.center_id = c.id
     LEFT JOIN lab_results lr ON lr.sample_id = s.id
       AND ${istDate('lr.reported_at')} BETWEEN $1::date AND $2::date
     WHERE c.center_type = 'spoke' AND c.active${centerScope(centerId)}
     GROUP BY c.id, c.name
     ORDER BY c.name`,
    params
  );
}

// Tab 3 -- Follow-up tracker for every HPV-positive patient.
export async function followUpTracker(centerId?: string | null) {
  const params: any[] = [];
  let scope = '';
  if (centerId) {
    params.push(centerId);
    scope = ` AND s.center_id = $${params.length}`;
  }
  return query<any>(
    `SELECT r.id,
            p.full_name as "patientName",
            p.uhid,
            p.mobile,
            s.sample_id as "sampleCode",
            c.name as "centerName",
            r.result,
            lr.reported_at as "resultDate",
            r.follow_up_status as "followUpStatus",
            r.follow_up_date as "followUpDate",
            r.notes,
            (${istDate('now()')} - ${istDate('lr.reported_at')})::int as "daysSinceResult"
     FROM referrals r
     JOIN patients p ON p.id = r.patient_id
     LEFT JOIN samples s ON s.id = r.sample_id
     LEFT JOIN centers c ON c.id = s.center_id
     LEFT JOIN lab_results lr ON lr.sample_id = r.sample_id
     WHERE r.result IN ${POSITIVE}${scope}
     ORDER BY lr.reported_at ASC NULLS LAST`,
    params
  );
}

// Tab 4 -- Turnaround time per spoke, in days, for samples resulted in range.
export async function turnaround(range: DateRange, centerId?: string | null) {
  const params: any[] = [range.from, range.to];
  if (centerId) params.push(centerId);
  const days = (a: string, b: string) => `EXTRACT(EPOCH FROM (${a} - ${b})) / 86400.0`;
  return query<any>(
    `SELECT c.id as "centerId",
            c.name as "centerName",
            count(lr.id)::int as resulted,
            round(avg(${days('b.dispatched_at', 's.collection_date')})::numeric, 1) as "collectionToDispatch",
            round(avg(${days('b.received_at', 'b.dispatched_at')})::numeric, 1) as "dispatchToReceipt",
            round(avg(${days('lr.reported_at', 'b.received_at')})::numeric, 1) as "receiptToResult",
            round(avg(${days('lr.reported_at', 's.collection_date')})::numeric, 1) as "totalDays",
            count(*) FILTER (WHERE lr.reported_at - s.collection_date > interval '7 days')::int as "over7Days"
     FROM centers c
     LEFT JOIN samples s ON s.center_id = c.id
     LEFT JOIN lab_results lr ON lr.sample_id = s.id
       AND ${istDate('lr.reported_at')} BETWEEN $1::date AND $2::date
     LEFT JOIN dispatch_batch_samples dbs ON dbs.sample_id = s.id
     LEFT JOIN dispatch_batches b ON b.id = dbs.dispatch_batch_id
     WHERE c.center_type = 'spoke' AND c.active${centerScope(centerId)}
     GROUP BY c.id, c.name
     ORDER BY c.name`,
    params
  );
}

// Samples breaching the 7-day collection-to-result target, listed so a
// programme manager can chase them individually.
export async function turnaroundBreaches(range: DateRange, centerId?: string | null) {
  const params: any[] = [range.from, range.to];
  let scope = '';
  if (centerId) {
    params.push(centerId);
    scope = ` AND s.center_id = $${params.length}`;
  }
  return query<any>(
    `SELECT s.sample_id as "sampleCode",
            p.full_name as "patientName",
            c.name as "centerName",
            s.collection_date as "collectionDate",
            lr.reported_at as "reportedAt",
            round((EXTRACT(EPOCH FROM (lr.reported_at - s.collection_date)) / 86400.0)::numeric, 1) as "totalDays"
     FROM samples s
     JOIN lab_results lr ON lr.sample_id = s.id
     JOIN patients p ON p.id = s.patient_id
     JOIN centers c ON c.id = s.center_id
     WHERE ${istDate('lr.reported_at')} BETWEEN $1::date AND $2::date
       AND lr.reported_at - s.collection_date > interval '7 days'${scope}
     ORDER BY (lr.reported_at - s.collection_date) DESC
     LIMIT 200`,
    params
  );
}

// Cumulative programme summary: total screened, positivity, referral conversion.
export async function programmeSummary(centerId?: string | null) {
  const params: any[] = [];
  let scope = '';
  if (centerId) {
    params.push(centerId);
    scope = ` AND s.center_id = $${params.length}`;
  }
  const rows = await query<any>(
    `SELECT
      (SELECT count(*)::int FROM samples s WHERE TRUE${scope}) as "totalSamples",
      (SELECT count(*)::int FROM lab_results lr JOIN samples s ON s.id = lr.sample_id WHERE TRUE${scope}) as "totalScreened",
      (SELECT count(*)::int FROM lab_results lr JOIN samples s ON s.id = lr.sample_id
        WHERE lr.result IN ${POSITIVE}${scope}) as "totalPositive",
      (SELECT count(*)::int FROM referrals r LEFT JOIN samples s ON s.id = r.sample_id
        WHERE r.result IN ${POSITIVE}${scope}) as "totalReferrals",
      (SELECT count(*)::int FROM referrals r LEFT JOIN samples s ON s.id = r.sample_id
        WHERE r.result IN ${POSITIVE} AND r.follow_up_status IN ('VISITED','COMPLETED')${scope}) as "referralsAttended",
      (SELECT count(*)::int FROM referrals r LEFT JOIN samples s ON s.id = r.sample_id
        WHERE r.result IN ${POSITIVE} AND r.follow_up_status = 'LOST_TO_FOLLOWUP'${scope}) as "referralsLost"`,
    params
  );
  return rows[0];
}

export function rate(numerator: number, denominator: number) {
  if (!denominator) return 0;
  return Math.round((numerator / denominator) * 1000) / 10;
}

// Server-side CSV so an export is the whole report, not just the rows that
// happened to be loaded on screen.
export function toCsv(headers: string[], rows: Array<Array<string | number | null | undefined>>) {
  const escape = (cell: string | number | null | undefined) =>
    `"${String(cell ?? '').replaceAll('"', '""')}"`;
  return [headers.map(escape).join(','), ...rows.map((row) => row.map(escape).join(','))].join('\r\n');
}

export const REPORT_TIMEZONE_NOTE = `All dates are ${IST_TIMEZONE} (IST) calendar dates.`;
