'use client';

import { AlertTriangle, Download, RefreshCcw, Save } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import PageHeader from '@/components/PageHeader';
import StatCard from '@/components/StatCard';
import { fetchJson, postJson } from '@/lib/fetch-json';
import { formatIstDate, istToday } from '@/lib/time';

type Tab = 'daily' | 'results' | 'followup' | 'turnaround';

const TABS: Array<{ key: Tab; label: string }> = [
  { key: 'daily', label: 'Daily operations' },
  { key: 'results', label: 'Results summary' },
  { key: 'followup', label: 'Follow-up tracker' },
  { key: 'turnaround', label: 'Turnaround time' }
];

const FOLLOW_UP_STATUSES: Array<[string, string]> = [
  ['PENDING_CONTACT', 'Pending contact'],
  ['CONTACTED', 'Contacted'],
  ['APPOINTMENT_GIVEN', 'Appointment given'],
  ['VISITED', 'Visited'],
  ['LOST_TO_FOLLOWUP', 'Lost to follow-up'],
  ['COMPLETED', 'Completed']
];

const RESULT_LABELS: Record<string, string> = {
  POSITIVE_HPV_16: 'HPV 16',
  POSITIVE_HPV_18: 'HPV 18',
  POSITIVE_OTHER_HR_HPV: 'Other high-risk'
};

// A positive result older than 14 days with no referral action recorded is the
// programme's headline failure mode, so the row is highlighted amber.
function isStale(row: any) {
  return row.followUpStatus === 'PENDING_CONTACT' && (row.daysSinceResult ?? 0) > 14;
}

function num(value: any) {
  return value === null || value === undefined ? '-' : value;
}

function defaultFrom() {
  const d = new Date(`${istToday()}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - 6);
  return d.toISOString().slice(0, 10);
}

export default function ReportsPage() {
  const [tab, setTab] = useState<Tab>('daily');
  const [from, setFrom] = useState(defaultFrom);
  const [to, setTo] = useState(istToday);
  const [month, setMonth] = useState(() => istToday().slice(0, 7));
  const [data, setData] = useState<any>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [drafts, setDrafts] = useState<Record<string, any>>({});
  const [message, setMessage] = useState<any>(null);

  const params = useCallback(() => {
    const search = new URLSearchParams({ tab });
    if (tab === 'daily') {
      search.set('from', from);
      search.set('to', to);
    } else {
      search.set('month', month);
    }
    return search;
  }, [tab, from, to, month]);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    const { ok, data: payload, error: err } = await fetchJson(`/api/reports?${params().toString()}`);
    setLoading(false);
    if (!ok) {
      setData(null);
      return setError(err || 'This report could not be loaded.');
    }
    setData(payload);
  }, [params]);

  useEffect(() => { load(); }, [load]);

  function exportCsv() {
    const search = params();
    search.set('format', 'csv');
    // Exporting through the API means the file is the whole report, not just
    // the rows currently rendered.
    window.location.href = `/api/reports?${search.toString()}`;
  }

  async function saveReferral(id: string) {
    const draft = drafts[id];
    if (!draft) return;
    const { ok, error: err } = await postJson('/api/referrals', { id, ...draft }, { method: 'PATCH' });
    if (!ok) return setMessage({ type: 'error', text: err });
    setMessage({ type: 'success', text: 'Referral updated.' });
    setDrafts((current) => {
      const next = { ...current };
      delete next[id];
      return next;
    });
    await load();
  }

  const rows: any[] = data?.rows || [];
  const totals = rows.reduce((acc: any, row: any) => {
    for (const key of ['registered', 'dispatched', 'receivedAtHub', 'resulted', 'pendingResult', 'screened', 'positive', 'hpv16', 'hpv18', 'otherHighRisk', 'negative', 'inadequate']) {
      if (typeof row[key] === 'number') acc[key] = (acc[key] || 0) + row[key];
    }
    return acc;
  }, {});
  const totalPositivity = totals.screened ? Math.round((totals.positive / totals.screened) * 1000) / 10 : 0;

  return (
    <>
      <PageHeader
        kicker="Programme reports"
        title="Screening operations and outcomes"
        subtitle="All dates are IST calendar dates."
        right={
          <div className="actions no-print">
            <button className="btn secondary" onClick={load}><RefreshCcw size={18} aria-hidden="true" />Refresh</button>
            <button className="btn" onClick={exportCsv}><Download size={18} aria-hidden="true" />Export CSV</button>
          </div>
        }
      />

      <div className="tabs no-print" role="tablist">
        {TABS.map((item) => (
          <button
            key={item.key}
            role="tab"
            aria-selected={tab === item.key}
            className={`tab${tab === item.key ? ' active' : ''}`}
            onClick={() => setTab(item.key)}
          >
            {item.label}
          </button>
        ))}
      </div>

      <div className="card no-print" style={{ marginBottom: 16 }}>
        {tab === 'daily' ? (
          <div className="actions">
            <div className="field"><label>From</label><input className="input" type="date" value={from} onChange={(e) => setFrom(e.target.value)} /></div>
            <div className="field"><label>To</label><input className="input" type="date" value={to} onChange={(e) => setTo(e.target.value)} /></div>
            <button className="btn secondary" style={{ alignSelf: 'end' }} onClick={load}>Apply</button>
          </div>
        ) : tab === 'followup' ? (
          <p className="mini" style={{ margin: 0 }}>
            Every HPV-positive patient, oldest result first. Rows in amber are more than 14 days
            past the result with no referral action recorded.
          </p>
        ) : (
          <div className="actions">
            <div className="field"><label>Month</label><input className="input" type="month" value={month} onChange={(e) => setMonth(e.target.value)} /></div>
            <button className="btn secondary" style={{ alignSelf: 'end' }} onClick={load}>Apply</button>
          </div>
        )}
      </div>

      {error && <div className="toast error">{error}</div>}
      {message && <div className={`toast ${message.type}`} style={{ marginBottom: 14 }}>{message.text}</div>}
      {loading && !data && <div className="card">Loading report...</div>}

      {tab === 'results' && data?.summary && (
        <div className="grid four" style={{ marginBottom: 16 }}>
          <StatCard label="Total screened (programme)" value={data.summary.totalScreened} />
          <StatCard label="Positivity rate" value={`${data.summary.positivityRate}%`} />
          <StatCard label="Positive referrals" value={data.summary.totalReferrals} />
          <StatCard label="Referral conversion" value={`${data.summary.referralConversionRate}%`} />
        </div>
      )}

      {tab === 'daily' && (
        <div className="card">
          <h2>Daily operations</h2>
          <div className="table-wrap">
            <table className="table">
              <thead><tr><th>Spoke</th><th>Registered</th><th>Dispatched</th><th>Received at hub</th><th>Resulted</th><th>Pending result</th></tr></thead>
              <tbody>
                {rows.map((row) => (
                  <tr key={row.centerId}>
                    <td><strong>{row.centerName}</strong></td>
                    <td>{row.registered}</td><td>{row.dispatched}</td><td>{row.receivedAtHub}</td>
                    <td>{row.resulted}</td><td>{row.pendingResult}</td>
                  </tr>
                ))}
                {!rows.length && !loading && <tr><td colSpan={6} className="mini">No activity in this date range.</td></tr>}
              </tbody>
              {!!rows.length && (
                <tfoot><tr>
                  <td><strong>Programme total</strong></td>
                  <td><strong>{totals.registered || 0}</strong></td><td><strong>{totals.dispatched || 0}</strong></td>
                  <td><strong>{totals.receivedAtHub || 0}</strong></td><td><strong>{totals.resulted || 0}</strong></td>
                  <td><strong>{totals.pendingResult || 0}</strong></td>
                </tr></tfoot>
              )}
            </table>
          </div>
        </div>
      )}

      {tab === 'results' && (
        <div className="card">
          <h2>Results summary</h2>
          <div className="table-wrap">
            <table className="table">
              <thead><tr><th>Spoke</th><th>Screened</th><th>Positive</th><th>HPV 16</th><th>HPV 18</th><th>Other HR</th><th>Negative</th><th>Inadequate</th><th>Positivity %</th></tr></thead>
              <tbody>
                {rows.map((row) => (
                  <tr key={row.centerId}>
                    <td><strong>{row.centerName}</strong></td>
                    <td>{row.screened}</td>
                    <td><span className={row.positive ? 'badge danger' : 'badge'}>{row.positive}</span></td>
                    <td>{row.hpv16}</td><td>{row.hpv18}</td><td>{row.otherHighRisk}</td>
                    <td>{row.negative}</td><td>{row.inadequate}</td>
                    <td><strong>{row.positivityRate}%</strong></td>
                  </tr>
                ))}
                {!rows.length && !loading && <tr><td colSpan={9} className="mini">No results reported in this month.</td></tr>}
              </tbody>
              {!!rows.length && (
                <tfoot><tr>
                  <td><strong>Programme total</strong></td>
                  <td><strong>{totals.screened || 0}</strong></td><td><strong>{totals.positive || 0}</strong></td>
                  <td><strong>{totals.hpv16 || 0}</strong></td><td><strong>{totals.hpv18 || 0}</strong></td>
                  <td><strong>{totals.otherHighRisk || 0}</strong></td><td><strong>{totals.negative || 0}</strong></td>
                  <td><strong>{totals.inadequate || 0}</strong></td><td><strong>{totalPositivity}%</strong></td>
                </tr></tfoot>
              )}
            </table>
          </div>
        </div>
      )}

      {tab === 'followup' && (
        <div className="card">
          <h2>Follow-up tracker</h2>
          <div className="table-wrap">
            <table className="table">
              <thead><tr><th>Patient</th><th>Sample</th><th>Spoke</th><th>Result</th><th>Result date</th><th>Days since</th><th>Referral status</th><th></th></tr></thead>
              <tbody>
                {rows.map((row) => {
                  const draft = drafts[row.id] || {};
                  return (
                    <tr key={row.id} className={isStale(row) ? 'row-stale' : undefined}>
                      <td><strong>{row.patientName}</strong>{row.mobile && <div className="mini">{row.mobile}</div>}</td>
                      <td>{row.sampleCode}</td>
                      <td>{row.centerName || '-'}</td>
                      <td><span className="badge danger">{RESULT_LABELS[row.result] || row.result}</span></td>
                      <td>{formatIstDate(row.resultDate)}</td>
                      <td>
                        {isStale(row) && <AlertTriangle size={14} aria-hidden="true" />} {num(row.daysSinceResult)}
                      </td>
                      <td>
                        <select
                          className="select"
                          value={draft.followUpStatus ?? row.followUpStatus}
                          onChange={(e) => setDrafts((c) => ({ ...c, [row.id]: { ...(c[row.id] || {}), followUpStatus: e.target.value } }))}
                        >
                          {FOLLOW_UP_STATUSES.map(([key, label]) => <option key={key} value={key}>{label}</option>)}
                        </select>
                      </td>
                      <td>
                        <button className="btn secondary" disabled={!drafts[row.id]} onClick={() => saveReferral(row.id)}>
                          <Save size={16} aria-hidden="true" />Save
                        </button>
                      </td>
                    </tr>
                  );
                })}
                {!rows.length && !loading && <tr><td colSpan={8} className="mini">No HPV-positive patients yet.</td></tr>}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === 'turnaround' && (
        <>
          <div className="card">
            <h2>Turnaround time (average days)</h2>
            <div className="table-wrap">
              <table className="table">
                <thead><tr><th>Spoke</th><th>Resulted</th><th>Collection to dispatch</th><th>Dispatch to hub receipt</th><th>Hub receipt to result</th><th>Total</th><th>Over 7 days</th></tr></thead>
                <tbody>
                  {rows.map((row) => (
                    <tr key={row.centerId}>
                      <td><strong>{row.centerName}</strong></td>
                      <td>{row.resulted}</td>
                      <td>{num(row.collectionToDispatch)}</td>
                      <td>{num(row.dispatchToReceipt)}</td>
                      <td>{num(row.receiptToResult)}</td>
                      <td><strong>{num(row.totalDays)}</strong></td>
                      <td>{row.over7Days ? <span className="badge warn">{row.over7Days}</span> : 0}</td>
                    </tr>
                  ))}
                  {!rows.length && !loading && <tr><td colSpan={7} className="mini">No results reported in this month.</td></tr>}
                </tbody>
              </table>
            </div>
          </div>

          <div className="card" style={{ marginTop: 16 }}>
            <h2>Samples over the 7-day target</h2>
            <div className="table-wrap">
              <table className="table">
                <thead><tr><th>Sample</th><th>Patient</th><th>Spoke</th><th>Collected</th><th>Reported</th><th>Days</th></tr></thead>
                <tbody>
                  {(data?.breaches || []).map((row: any) => (
                    <tr key={row.sampleCode} className="row-stale">
                      <td><strong>{row.sampleCode}</strong></td>
                      <td>{row.patientName}</td><td>{row.centerName}</td>
                      <td>{formatIstDate(row.collectionDate)}</td>
                      <td>{formatIstDate(row.reportedAt)}</td>
                      <td><strong>{row.totalDays}</strong></td>
                    </tr>
                  ))}
                  {!data?.breaches?.length && <tr><td colSpan={6} className="mini">No sample exceeded 7 days from collection to result.</td></tr>}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}
    </>
  );
}
