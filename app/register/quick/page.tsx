'use client';

import JsBarcode from 'jsbarcode';
import { Printer, Search, UserPlus } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import PageHeader from '@/components/PageHeader';
import { fetchJson, postJson } from '@/lib/fetch-json';
import { formatIstDate } from '@/lib/time';
import type { SessionUser } from '@/lib/types';

// Phase 1 of the two-phase flow (brief section 3.2). Four fields, one submit,
// straight to the barcode. Target: 45 seconds at the collection desk.
export default function QuickRegisterPage() {
  const [user, setUser] = useState<SessionUser | null>(null);
  const [form, setForm] = useState<Record<string, string>>({ aadhaar: '', fullName: '', ageYears: '', mobile: '' });
  const [saving, setSaving] = useState(false);
  const [created, setCreated] = useState<any>(null);
  const [error, setError] = useState('');
  const [duplicate, setDuplicate] = useState<any>(null);
  const [clinical, setClinical] = useState<Record<string, string>>({});
  const [clinicalSaved, setClinicalSaved] = useState(false);
  const aadhaarRef = useRef<HTMLInputElement | null>(null);
  const barcodeRef = useRef<SVGSVGElement | null>(null);

  useEffect(() => {
    fetchJson('/api/auth/me').then(({ data }) => setUser(data?.user || null));
  }, []);

  useEffect(() => {
    if (created?.sample?.sampleId && barcodeRef.current) {
      JsBarcode(barcodeRef.current, created.sample.sampleId, {
        format: 'CODE128', width: 2, height: 58, displayValue: false, margin: 0
      });
    }
  }, [created?.sample?.sampleId]);

  function set(key: string, value: string) {
    setForm((current) => ({ ...current, [key]: value }));
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setSaving(true);
    setError('');
    setDuplicate(null);
    try {
      const { ok, data, error: err } = await postJson('/api/patients/quick', form);
      if (!ok) {
        if (data?.duplicate) setDuplicate(data.duplicate);
        return setError(err || 'This patient could not be registered.');
      }
      setCreated(data);
      setClinical({});
      setClinicalSaved(false);
    } finally {
      setSaving(false);
    }
  }

  async function saveClinical() {
    const { ok, error: err } = await postJson(
      `/api/samples/${created.sample.id}/clinical`,
      clinical,
      { method: 'PATCH' }
    );
    if (!ok) return setError(err || 'These details could not be saved.');
    setClinicalSaved(true);
  }

  // Clearing the form and returning focus to Aadhaar is the whole loop: the
  // coordinator never leaves this screen while the queue moves.
  function next() {
    setForm({ aadhaar: '', fullName: '', ageYears: '', mobile: '' });
    setCreated(null);
    setError('');
    setDuplicate(null);
    setClinical({});
    setClinicalSaved(false);
    aadhaarRef.current?.focus();
  }

  if (created) {
    return (
      <>
        <PageHeader
          kicker="Registered"
          title={created.sample.sampleId}
          subtitle={`${created.patient.fullName} / ${created.patient.patientCode}`}
          right={
            <div className="actions no-print">
              <button className="btn" onClick={() => window.print()}>
                <Printer size={18} aria-hidden="true" />Print label
              </button>
              <button className="btn secondary" onClick={next}>
                <UserPlus size={18} aria-hidden="true" />Next patient
              </button>
            </div>
          }
        />

        {created.notice && <div className="toast no-print" style={{ marginBottom: 14 }}>{created.notice}</div>}

        <div className="card">
          <div className="label-sheet">
            <strong>HPV DNA SCREENING</strong>
            <svg ref={barcodeRef} aria-label={`Barcode ${created.sample.sampleId}`} />
            <div className="barcode">{created.sample.sampleId}</div>
            <div>Patient: {created.patient.fullName}</div>
            <div>Masked ID: Aadhaar ****{created.sample.aadhaarLast4 || 'NA'}</div>
            <div>Center: {created.sample.centerName || user?.centerName}</div>
            <div>Collected: {formatIstDate(created.sample.collectionDate)}</div>
          </div>
        </div>

        {/* Phase 2 -- optional, and only offered once the vial is labelled. */}
        <div className="card no-print" style={{ marginTop: 16 }}>
          <h2>Clinical details (optional)</h2>
          <p className="mini">
            Not needed to send the sample. Add them now if the clinician is present,
            or later from the sample list.
          </p>
          <div className="form">
            <div className="field">
              <label>Clinical indication</label>
              <input className="input" value={clinical.clinicalIndication || ''} onChange={(e) => setClinical((c) => ({ ...c, clinicalIndication: e.target.value }))} />
            </div>
            <div className="field">
              <label>Referring clinician</label>
              <input className="input" value={clinical.referringClinician || ''} onChange={(e) => setClinical((c) => ({ ...c, referringClinician: e.target.value }))} />
            </div>
            <div className="field">
              <label>Previous test history</label>
              <textarea className="textarea" value={clinical.previousTestHistory || ''} onChange={(e) => setClinical((c) => ({ ...c, previousTestHistory: e.target.value }))} />
            </div>
            <div className="actions">
              <button className="btn secondary" onClick={saveClinical} disabled={!Object.keys(clinical).length}>Save details</button>
              {clinicalSaved && <span className="mini">Saved.</span>}
            </div>
          </div>
        </div>

        {error && <div className="toast error" style={{ marginTop: 14 }}>{error}</div>}
      </>
    );
  }

  return (
    <>
      <PageHeader
        kicker="Register"
        title="New patient"
        subtitle={user?.centerName || 'Your center'}
        right={
          <Link className="btn secondary no-print" href="/register">
            <Search size={18} aria-hidden="true" />Search / full form
          </Link>
        }
      />

      <form className="card quick-form" onSubmit={submit}>
        <div className="form">
          <div className="field">
            <label htmlFor="aadhaar">Aadhaar number</label>
            <input
              id="aadhaar"
              ref={aadhaarRef}
              className="input"
              inputMode="numeric"
              autoComplete="off"
              autoFocus
              maxLength={12}
              placeholder="12 digits"
              value={form.aadhaar}
              onChange={(e) => set('aadhaar', e.target.value.replace(/\D/g, ''))}
            />
          </div>
          <div className="field">
            <label htmlFor="fullName">Patient name</label>
            <input id="fullName" className="input" value={form.fullName} onChange={(e) => set('fullName', e.target.value)} />
          </div>
          <div className="field">
            <label htmlFor="ageYears">Age</label>
            <input
              id="ageYears"
              className="input"
              inputMode="numeric"
              maxLength={3}
              value={form.ageYears}
              onChange={(e) => set('ageYears', e.target.value.replace(/\D/g, ''))}
            />
          </div>
          <div className="field">
            <label htmlFor="mobile">Phone number</label>
            <input
              id="mobile"
              className="input"
              inputMode="numeric"
              maxLength={10}
              placeholder="10 digits"
              value={form.mobile}
              onChange={(e) => set('mobile', e.target.value.replace(/\D/g, ''))}
            />
          </div>

          {error && <div className="toast error">{error}</div>}
          {duplicate && (
            <div className="toast error">
              <strong>Already registered at this centre.</strong>
              <div className="mini" style={{ marginTop: 6 }}>
                {duplicate.fullName ? `${duplicate.fullName} / ` : ''}{duplicate.patientCode}
                {duplicate.lastSampleId && <> · last sample {duplicate.lastSampleId} on {formatIstDate(duplicate.lastCollectionDate)}</>}
              </div>
            </div>
          )}

          <button className="btn btn-lg" disabled={saving}>
            <UserPlus size={20} aria-hidden="true" />
            {saving ? 'Registering...' : 'Register and print barcode'}
          </button>
          <p className="mini">
            Centre is filled in automatically. Clinical details can be added later.
          </p>
        </div>
      </form>
    </>
  );
}
