'use client';

import JsBarcode from 'jsbarcode';
import { Printer, ScanLine, Search, UserPlus } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import PageHeader from '@/components/PageHeader';
import { fetchJson, postJson } from '@/lib/fetch-json';
import { formatIstDate } from '@/lib/time';
import type { SessionUser } from '@/lib/types';
import { isValidUhid, normalizeUhid, uhidRequired } from '@/lib/uhid';

const EMPTY_FORM = { uhid: '', hisVisitId: '', aadhaar: '', fullName: '', ageYears: '', mobile: '' };

type Lookup = { uhid: string; loading?: boolean; error?: string; data?: any };

// Phase 1 of the two-phase flow (brief section 3.2). Four fields, one submit,
// straight to the barcode. Target: 45 seconds at the collection desk.
//
// NHM HIS: the coordinator starts with the woman's UHID (typed, or scanned from
// her HIS card). One lookup asks HIS who she is -- filling name, age, phone and
// today's visit -- and asks HPV Sethu whether she is new, due for rescreening,
// already screened this month, or registered at another centre.
export default function QuickRegisterPage() {
  const [user, setUser] = useState<SessionUser | null>(null);
  const [form, setForm] = useState<Record<string, string>>(EMPTY_FORM);
  const [lookup, setLookup] = useState<Lookup | null>(null);
  const [saving, setSaving] = useState(false);
  const [created, setCreated] = useState<any>(null);
  const [error, setError] = useState('');
  const [duplicate, setDuplicate] = useState<any>(null);
  const [clinical, setClinical] = useState<Record<string, string>>({});
  const [clinicalSaved, setClinicalSaved] = useState(false);
  const uhidRef = useRef<HTMLInputElement | null>(null);
  const nameRef = useRef<HTMLInputElement | null>(null);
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

  // Ask HIS and HPV Sethu about this UHID. Fills only empty fields, so nothing
  // the coordinator typed is overwritten.
  async function runLookup() {
    const uhid = normalizeUhid(form.uhid);
    if (!uhid || lookup?.uhid === uhid) return;
    if (!isValidUhid(uhid)) {
      setLookup({ uhid, error: 'UHID must be 4 to 30 letters or digits (hyphen and / allowed).' });
      return;
    }
    setLookup({ uhid, loading: true });
    const { ok, data, error: err } = await fetchJson(`/api/patients/uhid?uhid=${encodeURIComponent(uhid)}`);
    if (!ok) return setLookup({ uhid, error: err || 'The UHID could not be looked up.' });
    setLookup({ uhid, data });
    const fromHis = data?.his?.status === 'found' ? data.his.patient : null;
    const fromLocal = data?.local?.find((m: any) => m.sameCenter && m.fullName);
    setForm((current) => ({
      ...current,
      uhid,
      fullName: current.fullName || fromHis?.fullName || fromLocal?.fullName || '',
      ageYears: current.ageYears || (fromHis?.ageYears ? String(fromHis.ageYears) : ''),
      mobile: current.mobile || fromHis?.mobile || '',
      hisVisitId: current.hisVisitId || fromHis?.visitId || ''
    }));
    if (!fromHis) nameRef.current?.focus();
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
    setForm(EMPTY_FORM);
    setLookup(null);
    setCreated(null);
    setError('');
    setDuplicate(null);
    setClinical({});
    setClinicalSaved(false);
    uhidRef.current?.focus();
  }

  if (created) {
    return (
      <>
        <PageHeader
          kicker="Registered"
          title={created.sample.sampleId}
          subtitle={`${created.patient.fullName} / ${created.patient.patientCode}${created.patient.uhid ? ` / UHID ${created.patient.uhid}` : ''}`}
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
            {created.patient.uhid && <div>UHID: {created.patient.uhid}</div>}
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
            <label htmlFor="uhid">UHID (from HIS){uhidRequired ? '' : <span className="mini"> · type or scan</span>}</label>
            <div className="actions" style={{ flexWrap: 'nowrap' }}>
              <input
                id="uhid"
                ref={uhidRef}
                className="input"
                autoComplete="off"
                autoFocus
                maxLength={30}
                placeholder="Her UHID in NHM HIS"
                value={form.uhid}
                onChange={(e) => { set('uhid', e.target.value.toUpperCase()); setLookup(null); }}
                onBlur={runLookup}
                // A scanner types the UHID then Enter: look her up, don't submit.
                onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); runLookup(); } }}
              />
              <button type="button" className="btn secondary" onClick={runLookup} disabled={!form.uhid || lookup?.loading}>
                <ScanLine size={18} aria-hidden="true" />Look up
              </button>
            </div>
          </div>

          {lookup && <UhidLookupPanel lookup={lookup} />}

          <div className="field">
            <label htmlFor="aadhaar">
              Aadhaar number{form.uhid ? <span className="mini"> · optional with UHID</span> : ''}
            </label>
            <input
              id="aadhaar"
              className="input"
              inputMode="numeric"
              autoComplete="off"
              maxLength={12}
              placeholder="12 digits"
              value={form.aadhaar}
              onChange={(e) => set('aadhaar', e.target.value.replace(/\D/g, ''))}
            />
          </div>
          <div className="field">
            <label htmlFor="fullName">Patient name</label>
            <input id="fullName" ref={nameRef} className="input" value={form.fullName} onChange={(e) => set('fullName', e.target.value)} />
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

          <div className="field">
            <label htmlFor="hisVisitId">HIS visit ID <span className="mini">· optional, links the result to today&apos;s visit</span></label>
            <input
              id="hisVisitId"
              className="input"
              autoComplete="off"
              maxLength={64}
              value={form.hisVisitId}
              onChange={(e) => set('hisVisitId', e.target.value)}
            />
          </div>

          {error && <div className="toast error">{error}</div>}
          {duplicate && (
            <div className="toast error">
              <strong>{duplicate.sameCenter === false ? 'Check her identifiers.' : 'Already registered at this centre.'}</strong>
              <div className="mini" style={{ marginTop: 6 }}>
                {duplicate.fullName ? `${duplicate.fullName} / ` : ''}{duplicate.patientCode}
                {duplicate.uhid && duplicate.sameCenter !== false && <> · UHID {duplicate.uhid}</>}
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

const HIS_SOURCE_LABEL: Record<string, string> = {
  his: 'NHM HIS',
  simulated: 'Simulated HIS (demo data)',
  none: 'HIS'
};

// What HIS and HPV Sethu know about the UHID, shown before Register is pressed.
function UhidLookupPanel({ lookup }: { lookup: Lookup }) {
  if (lookup.loading) return <div className="toast">Looking up UHID {lookup.uhid}...</div>;
  if (lookup.error) return <div className="toast error">{lookup.error}</div>;
  const data = lookup.data;
  if (!data) return null;
  const his = data.his || {};
  const source = HIS_SOURCE_LABEL[his.source] || 'HIS';
  const here = (data.local || []).find((m: any) => m.sameCenter);
  const elsewhere = (data.local || []).find((m: any) => !m.sameCenter);
  const last = here?.lastSampleId
    ? ` Last sample ${here.lastSampleId} on ${formatIstDate(here.lastCollectionDate)}.`
    : '';

  return (
    <div className="step" style={{ gap: 6 }}>
      <div>
        <strong>{source}: </strong>
        {his.status === 'found' && (
          <span>
            {his.patient.fullName}
            {his.patient.ageYears ? `, ${his.patient.ageYears} y` : ''}
            {his.patient.mobile ? `, ${his.patient.mobile}` : ''}
            {his.patient.visitId ? ` · visit ${his.patient.visitId}` : ''}
            <span className="mini"> · details filled in below</span>
          </span>
        )}
        {his.status === 'not_found' && <span>no woman with this UHID. Check the number, or enter her details below.</span>}
        {his.status === 'not_connected' && <span className="mini">lookup not connected yet. Enter her details below; the UHID is saved with her record.</span>}
        {his.status === 'error' && <span>{his.message || 'could not be reached'}. Enter her details below.</span>}
      </div>
      <div>
        <strong>HPV Sethu: </strong>
        {data.outcome === 'NEW' && <span>new woman. A record and sample will be created.</span>}
        {data.outcome === 'RESCREEN' && <span>screened here before ({here.patientCode}).{last} The new sample is added to her record.</span>}
        {data.outcome === 'BLOCK' && (
          <span style={{ color: 'var(--red)' }}>
            screened here {here.daysSinceLastSample} day{here.daysSinceLastSample === 1 ? '' : 's'} ago.{last} A new sample is blocked within {data.windowDays} days.
          </span>
        )}
        {data.outcome === 'LINK' && <span>also registered at {elsewhere?.centerName || 'another centre'}. The two records will be linked.</span>}
      </div>
    </div>
  );
}
