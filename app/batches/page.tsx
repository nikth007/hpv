'use client';

import JsBarcode from 'jsbarcode';
import { ClipboardList, Printer, RefreshCcw } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import PageHeader from '@/components/PageHeader';
import ScanPanel, { type ScanOutcome } from '@/components/ScanPanel';
import { normaliseCode } from '@/lib/scanner';
import { fetchJson, postJson } from '@/lib/fetch-json';
import { formatIstDateTime } from '@/lib/time';

function statusLabel(value?: string) {
  return value ? value.replaceAll('_', ' ') : '-';
}

// The hub scans this to open the right batch on the receipt screen.
function BatchBarcode({ value }: { value?: string }) {
  const ref = useRef<SVGSVGElement | null>(null);
  useEffect(() => {
    if (value && ref.current) {
      JsBarcode(ref.current, value, { format: 'CODE128', width: 1.6, height: 42, displayValue: false, margin: 0 });
    }
  }, [value]);
  if (!value) return null;
  return <svg ref={ref} aria-label={`Batch barcode ${value}`} />;
}

export default function BatchesPage() {
  const [samples, setSamples] = useState<any[]>([]);
  const [batches, setBatches] = useState<any[]>([]);
  const [selected, setSelected] = useState<string[]>([]);
  const [courierName, setCourierName] = useState('');
  const [q, setQ] = useState('');
  const [todayOnly, setTodayOnly] = useState(false);
  const [message, setMessage] = useState<any>(null);
  const [activeBatch, setActiveBatch] = useState<any>(null);

  async function load() {
    const sampleParams = new URLSearchParams({ status: 'COLLECTED' });
    if (q) sampleParams.set('q', q);
    if (todayOnly) sampleParams.set('today', 'true');
    const [sampleRes, batchRes] = await Promise.all([
      fetchJson(`/api/samples?${sampleParams.toString()}`).then((r) => r.data || {}),
      fetchJson('/api/batches').then((r) => r.data || {})
    ]);
    setSamples(sampleRes.samples || []);
    setBatches(batchRes.batches || []);
    return (batchRes.batches || []) as any[];
  }

  useEffect(() => { load(); }, []);

  const eligible = useMemo(() => samples.filter((s) => s.status === 'COLLECTED'), [samples]);

  function toggle(id: string) {
    setSelected((current) => current.includes(id) ? current.filter((item) => item !== id) : [...current, id]);
  }

  function handleScan(code: string): ScanOutcome {
    const match = eligible.find((sample) => normaliseCode(sample.sampleId) === code);
    if (!match) {
      const known = samples.find((sample) => normaliseCode(sample.sampleId) === code);
      return {
        tone: 'error',
        message: known ? `Already ${statusLabel(known.status).toLowerCase()}` : 'Not awaiting dispatch'
      };
    }
    if (selected.includes(match.id)) return { tone: 'duplicate', message: 'Already in this manifest' };
    setSelected((current) => [...current, match.id]);
    return { tone: 'ok', message: match.patientName || 'Added to manifest' };
  }

  function selectAll() {
    setSelected(eligible.map((sample) => sample.id));
  }

  function clearSelected() {
    setSelected([]);
  }

  async function createBatch() {
    setMessage(null);
    const { ok, data, error } = await postJson('/api/batches', { sampleIds: selected, courierName });
    if (!ok) return setMessage({ type: 'error', text: error });
    setMessage({
      type: data.skippedCount ? 'error' : 'success',
      text: data.skippedCount
        ? `Batch ${data.batch.batchId} dispatched with ${data.batch.sampleCount} samples. ${data.skippedCount} of the ${data.requestedCount} you selected were already dispatched by someone else and were left out.`
        : `Batch dispatched: ${data.batch.batchId} (${data.batch.sampleCount} samples)`
    });
    setSelected([]);
    setCourierName('');
    // The POST response has no sample rows, so open the manifest from the
    // reloaded list, which carries every vial in the new batch.
    const reloaded = await load();
    setActiveBatch(reloaded.find((batch) => batch.id === data.batch.id) || data.batch);
  }

  return (
    <>
      <PageHeader
        kicker="Dispatch"
        title="Create dispatch batch"
        right={<button className="btn secondary" onClick={load}><RefreshCcw size={18} aria-hidden="true" />Refresh</button>}
      />
      <div className="grid two no-print">
        <div className="card">
          <h2>Collected samples</h2>
          <div className="grid two">
            <div className="field">
              <label>Find sample / patient</label>
              <input className="input" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Barcode, patient, mobile" />
            </div>
            <div className="field">
              <label>View</label>
              <label className="mini" style={{ paddingTop: 12 }}>
                <input type="checkbox" checked={todayOnly} onChange={(e) => setTodayOnly(e.target.checked)} /> Today only
              </label>
            </div>
          </div>
          <div className="field">
            <label>Courier / handover person</label>
            <input className="input" value={courierName} onChange={(e) => setCourierName(e.target.value)} />
          </div>
          <ScanPanel
            title="Scan vials into the manifest"
            progress={{ done: selected.length, total: eligible.length }}
            hint="Scan each vial as it goes into the box. Or use Select all below."
            onScan={handleScan}
          />

          <div className="actions" style={{ margin: '14px 0' }}>
            <button className="btn secondary" onClick={load}>Apply filters</button>
            <button className="btn secondary" onClick={selectAll} disabled={!eligible.length}>Select all ({eligible.length})</button>
            <button className="btn secondary" onClick={clearSelected} disabled={!selected.length}>Clear</button>
            <button className="btn" disabled={!selected.length} onClick={createBatch}>
              <ClipboardList size={18} aria-hidden="true" />
              Dispatch selected ({selected.length})
            </button>
          </div>
          <div className="toast" style={{ marginBottom: 12 }}>
            Ready: {eligible.length} / Selected: {selected.length} / Remaining: {Math.max(eligible.length - selected.length, 0)}
          </div>
          <div className="table-wrap">
            <table className="table">
              <thead><tr><th></th><th>Sample</th><th>Patient</th><th>Status</th></tr></thead>
              <tbody>
                {eligible.map((sample) => (
                  <tr key={sample.id}>
                    <td><input type="checkbox" checked={selected.includes(sample.id)} onChange={() => toggle(sample.id)} /></td>
                    <td><strong>{sample.sampleId}</strong></td>
                    <td>{sample.patientName}</td>
                    <td><span className="badge">{statusLabel(sample.status)}</span></td>
                  </tr>
                ))}
                {!eligible.length && <tr><td colSpan={4} className="mini">No collected samples waiting for dispatch.</td></tr>}
              </tbody>
            </table>
          </div>
          {message && <div className={`toast ${message.type}`} style={{ marginTop: 14 }}>{message.text}</div>}
        </div>

        <div className="card">
          <h2>Batches</h2>
          <div className="table-wrap">
            <table className="table">
              <thead><tr><th>Batch</th><th>Source</th><th>Samples</th><th>Status</th><th></th></tr></thead>
              <tbody>
                {batches.map((batch) => (
                  <tr key={batch.id}>
                    <td><strong>{batch.batchId}</strong></td>
                    <td>{batch.sourceCenterName}</td>
                    <td>{batch.sampleCount}</td>
                    <td><span className="badge warn">{statusLabel(batch.status)}</span></td>
                    <td><button className="btn secondary" onClick={() => setActiveBatch(batch)}>Manifest</button></td>
                  </tr>
                ))}
                {!batches.length && <tr><td colSpan={5} className="mini">No dispatch batches yet.</td></tr>}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {activeBatch && (
        <div className="card manifest" style={{ marginTop: 18 }}>
          <div className="actions no-print" style={{ justifyContent: 'space-between', marginBottom: 12 }}>
            <h2 style={{ margin: 0 }}>Dispatch manifest</h2>
            <button className="btn" onClick={() => window.print()}><Printer size={18} aria-hidden="true" />Print / save PDF</button>
          </div>

          {/* This sheet travels in the box with the physical samples, so it
              carries a scannable batch barcode and a handover signature block. */}
          <div className="manifest-head">
            <div>
              <div className="kicker">HPV DNA screening programme</div>
              <h3 style={{ margin: '4px 0 2px', fontSize: 20 }}>Dispatch manifest</h3>
              <div className="mini">{activeBatch.sourceCenterName} &rarr; {activeBatch.hubCenterName || 'IOG Hospital, Egmore'}</div>
            </div>
            <BatchBarcode value={activeBatch.batchId} />
          </div>

          <div className="grid two manifest-meta">
            <div><strong>Batch ID:</strong> {activeBatch.batchId}</div>
            <div><strong>Samples in this batch:</strong> {activeBatch.sampleCount}</div>
            <div><strong>Dispatched:</strong> {formatIstDateTime(activeBatch.dispatchedAt)} IST</div>
            <div><strong>Courier / handover:</strong> {activeBatch.courierName || '-'}</div>
          </div>

          <div className="table-wrap">
            <table className="table">
              <thead><tr><th>#</th><th>Sample barcode</th><th>Patient</th><th>Received at hub</th></tr></thead>
              <tbody>
                {(activeBatch.samples || []).map((row: any, index: number) => (
                  <tr key={row.id || row.sampleId}>
                    <td>{index + 1}</td>
                    <td><strong>{row.sample?.sampleId || row.sampleId}</strong></td>
                    <td>{row.sample?.patientName || row.patientName || '-'}</td>
                    <td className="mini">{row.receiveStatus === 'PENDING' ? '\u2610' : statusLabel(row.receiveStatus)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="manifest-signoff">
            <div><span>Packed by (spoke)</span><div className="sig-line" /></div>
            <div><span>Handed to courier</span><div className="sig-line" /></div>
            <div><span>Received at hub</span><div className="sig-line" /></div>
            <div><span>Date / time</span><div className="sig-line" /></div>
          </div>
        </div>
      )}
    </>
  );
}
