import { NextResponse } from 'next/server';
import { errorResponse } from '@/lib/api-error';
import { requireUser } from '@/lib/auth';
import { isDemoMode } from '@/lib/db';
import { demoReport } from '@/lib/mock-store';
import {
  currentMonth,
  dailyOperations,
  defaultRange,
  followUpTracker,
  monthRange,
  programmeSummary,
  rate,
  resultsSummary,
  toCsv,
  turnaround,
  turnaroundBreaches
} from '@/lib/reports';
import { reportQuerySchema } from '@/lib/validators';
import { formatIstDate } from '@/lib/time';

const RESULT_LABELS: Record<string, string> = {
  NEGATIVE: 'Negative',
  POSITIVE_HPV_16: 'Positive HPV 16',
  POSITIVE_HPV_18: 'Positive HPV 18',
  POSITIVE_OTHER_HR_HPV: 'Positive other high-risk HPV',
  INVALID_REPEAT_REQUIRED: 'Inadequate / repeat required'
};

const FOLLOW_UP_LABELS: Record<string, string> = {
  PENDING_CONTACT: 'Pending contact',
  CONTACTED: 'Contacted',
  APPOINTMENT_GIVEN: 'Appointment given',
  VISITED: 'Visited',
  LOST_TO_FOLLOWUP: 'Lost to follow-up',
  COMPLETED: 'Completed'
};

function csvResponse(filename: string, csv: string) {
  return new NextResponse(csv, {
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="${filename}"`
    }
  });
}

export async function GET(request: Request) {
  try {
    const user = await requireUser();
    // Brief section 3.6 scopes programme reporting to admin and hub.
    if (!['admin', 'hub'].includes(user.role)) {
      return NextResponse.json(
        { error: 'Programme reports are available to hub and admin users only.' },
        { status: 403 }
      );
    }

    const url = new URL(request.url);
    const params = reportQuerySchema.parse({
      tab: url.searchParams.get('tab') || undefined,
      from: url.searchParams.get('from') || undefined,
      to: url.searchParams.get('to') || undefined,
      month: url.searchParams.get('month') || undefined,
      centerId: url.searchParams.get('centerId') || undefined,
      format: url.searchParams.get('format') || undefined
    });

    const centerId = params.centerId || null;
    const month = params.month || currentMonth();
    const range = params.tab === 'daily'
      ? (params.from && params.to ? { from: params.from, to: params.to } : defaultRange(7))
      : monthRange(month);

    if (isDemoMode) {
      const payload = demoReport(params.tab, range, centerId);
      if (params.format === 'csv') return csvResponse(`hpv-${params.tab}.csv`, demoCsv(params.tab, payload));
      return NextResponse.json({ ...payload, range, month });
    }

    if (params.tab === 'daily') {
      const rows = await dailyOperations(range, centerId);
      if (params.format === 'csv') {
        return csvResponse(
          `hpv-daily-operations-${range.from}-to-${range.to}.csv`,
          toCsv(
            ['Spoke', 'Registered', 'Dispatched', 'Received at hub', 'Resulted', 'Pending result'],
            rows.map((r) => [r.centerName, r.registered, r.dispatched, r.receivedAtHub, r.resulted, r.pendingResult])
          )
        );
      }
      return NextResponse.json({ rows, range });
    }

    if (params.tab === 'results') {
      const rows = (await resultsSummary(range, centerId)).map((r) => ({
        ...r,
        positivityRate: rate(r.positive, r.screened)
      }));
      const summary = await programmeSummary(centerId);
      if (params.format === 'csv') {
        return csvResponse(
          `hpv-results-summary-${month}.csv`,
          toCsv(
            ['Spoke', 'Total screened', 'HPV positive', 'HPV 16', 'HPV 18', 'Other high-risk', 'HPV negative', 'Inadequate', 'Positivity rate %'],
            rows.map((r) => [r.centerName, r.screened, r.positive, r.hpv16, r.hpv18, r.otherHighRisk, r.negative, r.inadequate, r.positivityRate])
          )
        );
      }
      return NextResponse.json({ rows, month, range, summary: { ...summary, positivityRate: rate(summary.totalPositive, summary.totalScreened), referralConversionRate: rate(summary.referralsAttended, summary.totalReferrals) } });
    }

    if (params.tab === 'followup') {
      const rows = await followUpTracker(centerId);
      if (params.format === 'csv') {
        return csvResponse(
          'hpv-followup-tracker.csv',
          toCsv(
            ['Patient name', 'UHID', 'Mobile', 'Sample ID', 'Spoke', 'Result', 'Result date', 'Referral status', 'Days since result'],
            rows.map((r) => [
              r.patientName, r.uhid, r.mobile, r.sampleCode, r.centerName,
              RESULT_LABELS[r.result] || r.result,
              formatIstDate(r.resultDate),
              FOLLOW_UP_LABELS[r.followUpStatus] || r.followUpStatus,
              r.daysSinceResult
            ])
          )
        );
      }
      return NextResponse.json({ rows });
    }

    // turnaround
    const rows = await turnaround(range, centerId);
    const breaches = await turnaroundBreaches(range, centerId);
    if (params.format === 'csv') {
      return csvResponse(
        `hpv-turnaround-${month}.csv`,
        toCsv(
          ['Spoke', 'Resulted', 'Collection to dispatch (days)', 'Dispatch to hub receipt (days)', 'Hub receipt to result (days)', 'Total (days)', 'Over 7 days'],
          rows.map((r) => [r.centerName, r.resulted, r.collectionToDispatch, r.dispatchToReceipt, r.receiptToResult, r.totalDays, r.over7Days])
        )
      );
    }
    return NextResponse.json({ rows, breaches, month, range });
  } catch (error) {
    return errorResponse(error, 'reports');
  }
}

function demoCsv(tab: string, payload: any) {
  if (tab === 'daily') {
    return toCsv(
      ['Spoke', 'Registered', 'Dispatched', 'Received at hub', 'Resulted', 'Pending result'],
      (payload.rows || []).map((r: any) => [r.centerName, r.registered, r.dispatched, r.receivedAtHub, r.resulted, r.pendingResult])
    );
  }
  if (tab === 'results') {
    return toCsv(
      ['Spoke', 'Total screened', 'HPV positive', 'HPV 16', 'HPV 18', 'Other high-risk', 'HPV negative', 'Inadequate', 'Positivity rate %'],
      (payload.rows || []).map((r: any) => [r.centerName, r.screened, r.positive, r.hpv16, r.hpv18, r.otherHighRisk, r.negative, r.inadequate, r.positivityRate])
    );
  }
  if (tab === 'followup') {
    return toCsv(
      ['Patient name', 'UHID', 'Mobile', 'Sample ID', 'Spoke', 'Result', 'Result date', 'Referral status', 'Days since result'],
      (payload.rows || []).map((r: any) => [
        r.patientName, r.uhid, r.mobile, r.sampleCode, r.centerName,
        RESULT_LABELS[r.result] || r.result, formatIstDate(r.resultDate),
        FOLLOW_UP_LABELS[r.followUpStatus] || r.followUpStatus, r.daysSinceResult
      ])
    );
  }
  return toCsv(
    ['Spoke', 'Resulted', 'Collection to dispatch (days)', 'Dispatch to hub receipt (days)', 'Hub receipt to result (days)', 'Total (days)', 'Over 7 days'],
    (payload.rows || []).map((r: any) => [r.centerName, r.resulted, r.collectionToDispatch, r.dispatchToReceipt, r.receiptToResult, r.totalDays, r.over7Days])
  );
}
