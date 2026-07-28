'use client';

import { AlertTriangle, ClipboardList, PackageCheck, Printer, UserPlus } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import PageHeader from '@/components/PageHeader';
import LiveBadge from '@/components/LiveBadge';
import { BarList, Counter, Meter, ORDINAL, StackedBar, StatTile, STATUS, TrendArea } from '@/components/charts';
import { fetchJson } from '@/lib/fetch-json';
import { useLive } from '@/lib/use-live';
import { formatIstDate } from '@/lib/time';
import type { SessionUser } from '@/lib/types';

const rate = (n: number, d: number) => (d ? Math.round((n / d) * 1000) / 10 : 0);

export default function DashboardPage() {
  const [user, setUser] = useState<SessionUser | null>(null);
  // The role decides which dashboard this is, so nothing renders until it is
  // known -- otherwise a spoke coordinator sees the hub view flash first.
  const [roleResolved, setRoleResolved] = useState(false);
  const { data, error, loading, updatedAt, paused } = useLive<any>('/api/dashboard/live', 1000);

  useEffect(() => {
    fetchJson('/api/auth/me').then(({ data: me }) => {
      setUser(me?.user || null);
      setRoleResolved(true);
    });
  }, []);

  if (!roleResolved || (loading && !data)) {
    return (
      <>
        <PageHeader kicker="Dashboard" title="Loading..." />
        <div className="card" aria-busy="true">Loading your dashboard...</div>
      </>
    );
  }

  const isSpoke = user?.role === 'spoke';
  const today = data?.today || {};
  const prog = data?.programme || {};
  const mix = data?.resultMix || {};
  const badge = <LiveBadge updatedAt={updatedAt} paused={paused} error={error} />;

  const resultSegments = [
    { label: 'Negative', n: mix.negative || 0, color: STATUS.good },
    { label: 'HPV positive', n: mix.positive || 0, color: STATUS.critical },
    { label: 'Inadequate', n: mix.inadequate || 0, color: STATUS.warning }
  ];

  const pipeline = (data?.pipeline || []).map((p: any, i: number) => ({
    label: p.stage, n: p.n, color: ORDINAL[Math.min(i, ORDINAL.length - 1)]
  }));

  return (
    <>
      <PageHeader
        kicker={isSpoke ? 'Spoke desk' : 'Programme monitoring'}
        title={isSpoke ? 'Today at your center' : 'HPV screening programme'}
        subtitle={`${user?.centerName || ''}${user?.centerName ? ' · ' : ''}${formatIstDate(new Date())} (IST)`}
        right={badge}
      />

      {error && <div className="toast error" style={{ marginBottom: 14 }}>{error}</div>}

      {/* ------------------------------------------------ today (both roles) */}
      <div className="viz-grid five">
        <StatTile label="Registered today" value={today.registered || 0} hint="Samples collected" />
        <StatTile label="Dispatched today" value={today.dispatched || 0} hint="Sent to hub" />
        <StatTile label="Pending dispatch" value={today.pendingDispatch || 0} hint="Collected, not sent" tone={today.pendingDispatch > 40 ? 'warning' : undefined} />
        <StatTile label="Results received" value={today.resultsToday || 0} hint="Reported today" />
        <StatTile label="Awaiting results" value={today.awaitingResults || 0} hint="Sent, not yet reported" />
      </div>

      {isSpoke && (
        <div className="actions" style={{ margin: '14px 0 4px' }}>
          <Link className="btn" href="/register/quick"><UserPlus size={18} aria-hidden="true" />Register new</Link>
          <Link className="btn secondary" href="/batches"><ClipboardList size={18} aria-hidden="true" />Create manifest</Link>
          <Link className="btn secondary" href="/samples?resulted=true&today=false"><Printer size={18} aria-hidden="true" />View results</Link>
        </div>
      )}

      {/* ------------------------------------------------ trend + pipeline */}
      <div className="grid two" style={{ marginTop: 18 }}>
        <div className="card">
          <h2>Samples collected — last 14 days</h2>
          <TrendArea data={data?.trend || []} />
        </div>
        <div className="card">
          <h2>Where samples are right now</h2>
          <StackedBar segments={pipeline} />
          <div style={{ marginTop: 14 }}>
            <BarList data={(data?.pipeline || []).map((p: any) => ({ label: p.stage, n: p.n }))} />
          </div>
        </div>
      </div>

      {/* ------------------------------------------------ results + follow-up */}
      <div className="grid two" style={{ marginTop: 18 }}>
        <div className="card">
          <h2>Result mix</h2>
          <p className="mini">Positivity rate {rate(prog.positive || 0, prog.screened || 0)}% of {prog.screened || 0} screened.</p>
          <StackedBar segments={resultSegments} />
          {!!(data?.genotypes || []).some((g: any) => g.n) && (
            <div style={{ marginTop: 16 }}>
              <h3>Genotype of positives</h3>
              <BarList data={(data?.genotypes || []).map((g: any) => ({ label: g.label, n: g.n, tone: 'critical' as const }))} />
            </div>
          )}
        </div>

        <div className="card">
          <h2>Referral follow-up</h2>
          <BarList data={(data?.funnel || []).map((f: any) => ({ label: f.stage, n: f.n }))} />
          <div className="grid two" style={{ marginTop: 16 }}>
            <Meter label="Referral conversion" value={prog.referralsAttended || 0} of={prog.referrals || 0} />
            <div className="viz-flag">
              <AlertTriangle size={16} aria-hidden="true" />
              <div>
                <strong><Counter value={prog.overdueReferrals || 0} /></strong>
                <span>positive results over 14 days with no referral action</span>
              </div>
            </div>
          </div>
          {!!prog.lostToFollowUp && (
            <p className="mini" style={{ marginTop: 10 }}>
              Lost to follow-up: <strong>{prog.lostToFollowUp}</strong>
            </p>
          )}
        </div>
      </div>

      {/* ------------------------------------------------ programme-wide (admin/hub only) */}
      {!isSpoke && (
        <div className="grid two" style={{ marginTop: 18 }}>
          <div className="card">
            <h2>Samples by spoke</h2>
            <p className="mini">All time. Today&apos;s count in brackets.</p>
            <BarList
              data={(data?.bySpoke || []).map((s: any) => ({
                label: `${s.centerName} (${s.today} today)`,
                n: s.registered
              }))}
            />
          </div>
          <div className="card">
            <h2>Positivity by spoke</h2>
            <p className="mini">Share of that spoke&apos;s reported results that were HPV positive.</p>
            <div className="viz-bars">
              {(data?.bySpoke || []).map((s: any) => (
                <div className="viz-bar-row" key={s.centerName}>
                  <span className="viz-bar-label">{s.centerName}</span>
                  <span className="viz-bar-track">
                    <span className="viz-bar-fill" style={{ width: `${Math.min(100, rate(s.positive, s.resulted))}%`, background: STATUS.critical }} />
                  </span>
                  <span className="viz-bar-value">{rate(s.positive, s.resulted)}%</span>
                </div>
              ))}
              {!(data?.bySpoke || []).length && <div className="mini">No spokes configured.</div>}
            </div>
          </div>
        </div>
      )}

      {/* ------------------------------------------------ demographics + totals */}
      <div className="grid two" style={{ marginTop: 18 }}>
        <div className="card">
          <h2>Age of women screened</h2>
          <BarList data={(data?.ageBands || []).map((a: any) => ({ label: a.band, n: a.n }))} />
        </div>
        <div className="card">
          <h2>{isSpoke ? 'Your centre, all time' : 'Programme, all time'}</h2>
          <div className="viz-grid three">
            <StatTile label="Women registered" value={prog.patients || 0} />
            <StatTile label="Samples taken" value={prog.samples || 0} />
            <StatTile label="Results reported" value={prog.screened || 0} />
            <StatTile label="HPV positive" value={prog.positive || 0} tone="critical" />
            <StatTile label="Positivity rate" value={`${rate(prog.positive || 0, prog.screened || 0)}`} suffix="%" />
            <StatTile label="Referrals attended" value={prog.referralsAttended || 0} tone="good" />
          </div>
          {!isSpoke && (
            <div className="actions" style={{ marginTop: 16 }}>
              <Link className="btn secondary" href="/reports"><ClipboardList size={18} aria-hidden="true" />Full reports</Link>
              <Link className="btn secondary" href="/hub"><PackageCheck size={18} aria-hidden="true" />Receive batches</Link>
            </div>
          )}
        </div>
      </div>
    </>
  );
}
