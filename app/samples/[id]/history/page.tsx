'use client';

import { History, Printer } from 'lucide-react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useEffect, useState } from 'react';
import PageHeader from '@/components/PageHeader';
import { fetchJson } from '@/lib/fetch-json';
import { formatIstDateTime } from '@/lib/time';

function statusLabel(value?: string | null) {
  return value ? value.replaceAll('_', ' ') : 'Not yet created';
}

export default function SampleHistoryPage() {
  const params = useParams<{ id: string }>();
  const [sample, setSample] = useState<any>(null);
  const [history, setHistory] = useState<any[]>([]);
  const [error, setError] = useState('');

  useEffect(() => {
    fetchJson(`/api/samples/${encodeURIComponent(params.id)}/history`).then(({ ok, data, error: err }) => {
      if (!ok) return setError(err || 'This sample history could not be loaded.');
      setSample(data.sample || null);
      setHistory(data.history || []);
    });
  }, [params.id]);

  return (
    <>
      <PageHeader
        kicker="Sample history"
        title={sample?.sampleId || 'Sample trail'}
        subtitle={sample ? [sample.patientName, sample.uhid && `UHID ${sample.uhid}`, sample.hisVisitId && `HIS visit ${sample.hisVisitId}`, sample.centerName].filter(Boolean).join(' / ') : undefined}
        right={
          <div className="actions no-print">
            <Link className="btn secondary" href={`/samples/${params.id}/label`}>
              <Printer size={18} aria-hidden="true" />Label
            </Link>
          </div>
        }
      />
      {error && <div className="toast error">{error}</div>}

      <div className="card">
        <h2><History size={18} aria-hidden="true" /> Status trail</h2>
        <p className="mini">
          Every status change is recorded here and can never be edited or deleted.
          Times are shown in IST.
        </p>
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr><th>When</th><th>From</th><th>To</th><th>By</th><th>Notes</th></tr>
            </thead>
            <tbody>
              {history.map((entry) => (
                <tr key={entry.id}>
                  <td>{formatIstDateTime(entry.performedAt)}</td>
                  <td className="mini">{statusLabel(entry.fromStatus)}</td>
                  <td><span className="badge">{statusLabel(entry.toStatus)}</span></td>
                  <td>{entry.performedBy || 'System'}{entry.performedByRole ? ` (${entry.performedByRole})` : ''}</td>
                  <td className="mini">{entry.notes || '-'}</td>
                </tr>
              ))}
              {!history.length && !error && (
                <tr><td colSpan={5} className="mini">No status changes recorded for this sample yet.</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </>
  );
}
