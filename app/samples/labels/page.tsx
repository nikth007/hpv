'use client';

import { Printer, RefreshCcw } from 'lucide-react';
import { useEffect, useState } from 'react';
import PageHeader from '@/components/PageHeader';
import SampleLabel from '@/components/SampleLabel';
import { fetchJson } from '@/lib/fetch-json';

type LabelSize = 'thermal' | 'a4';

export default function BulkLabelsPage() {
  const [samples, setSamples] = useState<any[]>([]);
  const [error, setError] = useState('');
  // Thermal is the default: the brief asks for labels printable without a
  // desktop PC. A4 stays available for sites with only an office printer.
  const [size, setSize] = useState<LabelSize>('thermal');

  async function load() {
    const params = new URLSearchParams(window.location.search);
    const ids = params.get('ids');
    const url = ids ? `/api/samples?ids=${encodeURIComponent(ids)}` : '/api/samples?status=COLLECTED&today=true';
    const { ok, data, error: err } = await fetchJson(url);
    if (!ok) return setError(err || 'These labels could not be loaded.');
    setSamples(data?.samples || []);
  }

  useEffect(() => { load(); }, []);

  return (
    <div className={`labels-page label-size-${size}`}>
      <PageHeader
        kicker="Labels"
        title={`Barcode labels (${samples.length})`}
        subtitle="Each label carries a scannable CODE128 barcode for hub receipt."
        right={
          <div className="actions no-print">
            <select className="select" value={size} onChange={(e) => setSize(e.target.value as LabelSize)} style={{ width: 220 }}>
              <option value="thermal">Thermal roll (50 x 25 mm)</option>
              <option value="a4">A4 sheet</option>
            </select>
            <button className="btn secondary" onClick={load}><RefreshCcw size={18} aria-hidden="true" />Refresh</button>
            <button className="btn" onClick={() => window.print()}><Printer size={18} aria-hidden="true" />Print</button>
          </div>
        }
      />
      {error && <div className="toast error no-print">{error}</div>}
      <div className="label-grid">
        {samples.map((sample) => <SampleLabel key={sample.id} sample={sample} />)}
        {!samples.length && !error && <div className="card mini no-print">No labels selected.</div>}
      </div>
    </div>
  );
}
