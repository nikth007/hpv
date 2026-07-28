'use client';

import { PackageCheck, RefreshCcw } from 'lucide-react';
import { useEffect, useState } from 'react';
import PageHeader from '@/components/PageHeader';
import ScanPanel, { type ScanOutcome } from '@/components/ScanPanel';
import { normaliseCode } from '@/lib/scanner';
import { fetchJson, postJson } from '@/lib/fetch-json';
import StatCard from '@/components/StatCard';

function statusLabel(value?: string) {
  return value ? value.replaceAll('_', ' ') : '-';
}

export default function HubPage() {
  const [batches, setBatches] = useState<any[]>([]);
  const [stats, setStats] = useState<any>(null);
  const [activeBatch, setActiveBatch] = useState<any>(null);
  const [missing, setMissing] = useState<string[]>([]);
  const [damaged, setDamaged] = useState<string[]>([]);
  const [scanned, setScanned] = useState<string[]>([]);
  const [scanText, setScanText] = useState('');
  const [message, setMessage] = useState<any>(null);

  async function load() {
    const [batchRes, dashboardRes] = await Promise.all([
      fetchJson('/api/batches?receivePending=true').then((r) => r.data || {}),
      fetchJson('/api/dashboard').then((r) => r.data || {})
    ]);
    setBatches(batchRes.batches || []);
    setStats(dashboardRes);
  }

  useEffect(() => { load(); }, []);

  function toggle(list: string[], setList: (value: string[]) => void, id: string) {
    setList(list.includes(id) ? list.filter((item) => item !== id) : [...list, id]);
  }

  async function receive() {
    if (!activeBatch) return;
    setMessage(null);
    const sampleIds = (activeBatch.samples || []).map((row: any) => row.id || row.sampleId || row.sample?.id).filter(Boolean);
    const scanMissing = scanned.length ? sampleIds.filter((id: string) => !scanned.includes(id) && !damaged.includes(id)) : [];
    const missingSampleIds = Array.from(new Set([...missing, ...scanMissing]));
    const { ok, data, error } = await postJson(`/api/batches/${activeBatch.id}/receive`, { missingSampleIds, damagedSampleIds: damaged });
    if (!ok) return setMessage({ type: 'error', text: error });
    setMessage({ type: 'success', text: `Batch received: ${data.batch.batchId}` });
    setActiveBatch(null);
    setMissing([]);
    setDamaged([]);
    setScanned([]);
    setScanText('');
    await load();
  }

  function openBatch(batch: any) {
    setActiveBatch(batch);
    setMissing([]);
    setDamaged([]);
    setScanned([]);
    setScanText('');
    setMessage(null);
  }

  // Every scan gets a distinct outcome. Silently ignoring a second scan of the
  // same vial (the old behaviour) is dangerous: the operator hears nothing
  // unusual and believes two vials are accounted for when only one is.
  function handleScan(code: string): ScanOutcome {
    if (!activeBatch) return { tone: 'error', message: 'Open a batch first' };

    const codeOf = (row: any) => normaliseCode(String(row.sampleId || row.sample?.sampleId || ''));
    const found = (activeBatch.samples || []).find((row: any) => codeOf(row) === code);

    if (!found) {
      // Tell the operator WHERE it belongs -- the usual cause is a vial from a
      // different consignment sitting on the same bench.
      const other = batches.find((b: any) => b.id !== activeBatch.id && (b.samples || []).some((row: any) => codeOf(row) === code));
      return {
        tone: 'error',
        message: other
          ? `Not in this batch — belongs to ${other.batchId}`
          : 'Not on this manifest'
      };
    }

    const id = found.id || found.sampleId || found.sample?.id;
    if (scanned.includes(id)) return { tone: 'duplicate', message: 'Already scanned' };

    setScanned((current) => [...current, id]);
    setMissing((current) => current.filter((item) => item !== id));
    return { tone: 'ok', message: found.patientName || found.sample?.patientName || 'Received' };
  }

  return (
    <>
      <PageHeader
        kicker="Hub receive"
        title="Incoming dispatch batches"
        subtitle="IOG Hospital, Egmore"
        right={<button className="btn secondary" onClick={load}><RefreshCcw size={18} aria-hidden="true" />Refresh</button>}
      />
      <div className="grid four">
        <StatCard label="Collected" value={stats?.totalSamples ?? '-'} />
        <StatCard label="Dispatched" value={stats?.inTransit ?? '-'} />
        <StatCard label="Received" value={stats?.receivedAtHub ?? '-'} />
        <StatCard label="Reported" value={stats?.reported ?? '-'} />
      </div>

      <div className="grid two" style={{ marginTop: 18 }}>
        <div className="card">
          <h2>Batches</h2>
          <div className="table-wrap">
            <table className="table">
              <thead><tr><th>Batch</th><th>Source</th><th>Count</th><th>Status</th><th></th></tr></thead>
              <tbody>
                {batches.map((batch) => (
                  <tr key={batch.id}>
                    <td><strong>{batch.batchId}</strong></td>
                    <td>{batch.sourceCenterName}</td>
                    <td>{batch.sampleCount}</td>
                    <td><span className="badge warn">{statusLabel(batch.status)}</span></td>
                    <td><button className="btn secondary" onClick={() => openBatch(batch)}>Open</button></td>
                  </tr>
                ))}
                {!batches.length && <tr><td colSpan={5} className="mini">No incoming batches pending receipt.</td></tr>}
              </tbody>
            </table>
          </div>
        </div>

        <div className="card">
          <h2>Receive batch</h2>
          {!activeBatch && <p className="mini">Open a batch to confirm samples.</p>}
          {activeBatch && (
            <div className="form">
              <div className="toast">
                <strong>{activeBatch.batchId}</strong><br />
                {activeBatch.sourceCenterName} / {activeBatch.sampleCount} samples
              </div>
              <ScanPanel
                title="Scan each vial"
                progress={{ done: scanned.length, total: (activeBatch.samples || []).length }}
                hint="Scan straight from the box — no need to click first. Anything left unscanned is recorded as missing when you confirm."
                onScan={handleScan}
              />
              <div className="table-wrap">
                <table className="table">
                  <thead><tr><th>Sample</th><th>Patient</th><th>Scanned</th><th>Missing</th><th>Damaged</th></tr></thead>
                  <tbody>
                    {[...(activeBatch.samples || [])]
                      .sort((a: any, b: any) => {
                        const idA = a.id || a.sampleId || a.sample?.id;
                        const idB = b.id || b.sampleId || b.sample?.id;
                        return Number(scanned.includes(idA)) - Number(scanned.includes(idB));
                      })
                      .map((row: any) => {
                      const id = row.id || row.sampleId || row.sample?.id;
                      return (
                        <tr key={id}>
                          <td><strong>{row.sampleId || row.sample?.sampleId}</strong></td>
                          <td>{row.patientName || row.sample?.patientName || '-'}</td>
                          <td><span className={`badge ${scanned.includes(id) ? 'ok' : 'gray'}`}>{scanned.includes(id) ? 'Yes' : '-'}</span></td>
                          <td><input type="checkbox" checked={missing.includes(id)} onChange={() => toggle(missing, setMissing, id)} /></td>
                          <td><input type="checkbox" checked={damaged.includes(id)} onChange={() => toggle(damaged, setDamaged, id)} /></td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              <button className="btn" onClick={receive}>
                <PackageCheck size={18} aria-hidden="true" />
                Confirm receipt
              </button>
            </div>
          )}
          {message && <div className={`toast ${message.type}`} style={{ marginTop: 14 }}>{message.text}</div>}
        </div>
      </div>
    </>
  );
}
