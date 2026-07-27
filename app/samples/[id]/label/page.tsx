'use client';

import { History, Printer } from 'lucide-react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useEffect, useState } from 'react';
import PageHeader from '@/components/PageHeader';
import SampleLabel from '@/components/SampleLabel';
import { fetchJson } from '@/lib/fetch-json';

export default function LabelPage() {
  const params = useParams<{ id: string }>();
  const [sample, setSample] = useState<any>(null);
  const [error, setError] = useState('');
  const [size, setSize] = useState<'thermal' | 'a4'>('thermal');

  useEffect(() => {
    fetchJson(`/api/samples?id=${encodeURIComponent(params.id)}`).then(({ ok, data, error: err }) => {
      if (!ok) setError(err || 'This label could not be loaded.');
      else if (!data.samples?.length) setError('That sample could not be found.');
      else setSample(data.samples[0]);
    });
  }, [params.id]);

  return (
    <div className={`labels-page label-size-${size}`}>
      <PageHeader
        kicker="Barcode label"
        title="Print sample label"
        right={
          <div className="actions no-print">
            <select className="select" value={size} onChange={(e) => setSize(e.target.value as 'thermal' | 'a4')} style={{ width: 220 }}>
              <option value="thermal">Thermal roll (50 x 25 mm)</option>
              <option value="a4">A4 sheet</option>
            </select>
            <Link className="btn secondary" href={`/samples/${params.id}/history`}>
              <History size={18} aria-hidden="true" />Trail
            </Link>
            <button className="btn" onClick={() => window.print()}><Printer size={18} aria-hidden="true" />Print</button>
          </div>
        }
      />
      {error && <div className="toast error no-print">{error}</div>}
      {!sample && !error && <div className="card no-print">Loading label...</div>}
      {sample && (
        <div className="label-grid">
          <SampleLabel sample={sample} />
        </div>
      )}
    </div>
  );
}
