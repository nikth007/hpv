import { isDemoMode } from './db';
import { istDateCode } from './ids';
import { normalizeUhid } from './uhid';

// Adapter for the NHM HIS patient master. The screening module never keeps its
// own copy of who a woman is: it asks HIS by UHID and stores the UHID.
//
// Three modes, decided by configuration:
//   * HIS_PATIENT_LOOKUP_URL set  -> call the real HIS (REST JSON or FHIR R4).
//   * demo mode, no URL           -> a small simulated HIS so the flow can be
//                                    shown end to end; always labelled as such.
//   * neither                     -> "not connected": staff type the details.
//
// HIS_PATIENT_LOOKUP_URL takes {uhid} as a placeholder, for example
//   https://his.example.gov.in/api/patients/{uhid}
//   https://his.example.gov.in/fhir/Patient?identifier=UHID|{uhid}
// HIS_API_TOKEN, if set, is sent as a Bearer token. HIS_API_TIMEOUT_MS
// (default 5000) bounds the call so a slow HIS never stalls the desk.

export type HisPatient = {
  uhid: string;
  fullName?: string;
  ageYears?: number;
  dob?: string;
  gender?: string;
  mobile?: string;
  visitId?: string;
};

export type HisLookup = {
  status: 'found' | 'not_found' | 'not_connected' | 'error';
  source: 'his' | 'simulated' | 'none';
  patient?: HisPatient;
  message?: string;
};

const lookupUrl = process.env.HIS_PATIENT_LOOKUP_URL || '';
export const hisConnected = Boolean(lookupUrl);
export const hisMode: HisLookup['source'] = hisConnected ? 'his' : isDemoMode ? 'simulated' : 'none';

// Synthetic women for demo mode only. Names, ages and phone numbers are made
// up; the UHID prefix says so on every label printed from them.
const SIMULATED_HIS: Array<Omit<HisPatient, 'visitId'>> = [
  { uhid: 'DEMO-UHID-1001', fullName: 'Kavitha Ramesh', ageYears: 38, gender: 'female', mobile: '9000011001' },
  { uhid: 'DEMO-UHID-1002', fullName: 'Lakshmi Sundar', ageYears: 45, gender: 'female', mobile: '9000011002' },
  { uhid: 'DEMO-UHID-1003', fullName: 'Revathi Kumar', ageYears: 33, gender: 'female', mobile: '9000011003' },
  { uhid: 'DEMO-UHID-1004', fullName: 'Selvi Murugan', ageYears: 52, gender: 'female', mobile: '9000011004' },
  { uhid: 'DEMO-UHID-1005', fullName: 'Anitha Prakash', ageYears: 41, gender: 'female', mobile: '9000011005' },
  { uhid: 'DEMO-UHID-1006', fullName: 'Meena Srinivasan', ageYears: 36, gender: 'female', mobile: '9000011006' },
  { uhid: 'DEMO-UHID-1007', fullName: 'Priya Balaji', ageYears: 47, gender: 'female', mobile: '9000011007' },
  { uhid: 'DEMO-UHID-1008', fullName: 'Deepa Venkat', ageYears: 30, gender: 'female', mobile: '9000011008' }
];

export const simulatedUhids = SIMULATED_HIS.map((p) => p.uhid);

function ageFromDob(dob?: string) {
  if (!dob) return undefined;
  const born = new Date(dob);
  if (Number.isNaN(born.getTime())) return undefined;
  const now = new Date();
  let age = now.getFullYear() - born.getFullYear();
  if (now < new Date(now.getFullYear(), born.getMonth(), born.getDate())) age -= 1;
  return age >= 0 && age < 130 ? age : undefined;
}

function digits(value: unknown) {
  const text = String(value ?? '').replace(/\D/g, '');
  return text.length >= 10 ? text.slice(-10) : undefined;
}

function pick(source: any, keys: string[]) {
  for (const key of keys) {
    const value = source?.[key];
    if (value !== undefined && value !== null && String(value).trim() !== '') return value;
  }
  return undefined;
}

// Accepts a FHIR R4 Patient, a FHIR Bundle of Patients, or a plain JSON object
// with common field names. Anything unrecognised maps to "not found".
export function mapHisResponse(uhid: string, body: any): HisPatient | null {
  if (!body) return null;
  let record = body;
  if (body.resourceType === 'Bundle') record = body.entry?.[0]?.resource;
  else if (Array.isArray(body)) record = body[0];
  else if (body.data && typeof body.data === 'object') record = Array.isArray(body.data) ? body.data[0] : body.data;
  else if (body.patient && typeof body.patient === 'object') record = body.patient;
  if (!record) return null;

  if (record.resourceType === 'Patient') {
    const name = record.name?.[0];
    const fullName = name?.text || [...(name?.given || []), name?.family].filter(Boolean).join(' ') || undefined;
    const phone = (record.telecom || []).find((t: any) => t.system === 'phone')?.value;
    return {
      uhid,
      fullName,
      dob: record.birthDate,
      ageYears: ageFromDob(record.birthDate),
      gender: record.gender,
      mobile: digits(phone)
    };
  }

  const dob = pick(record, ['dob', 'dateOfBirth', 'date_of_birth', 'birthDate']);
  const age = Number(pick(record, ['ageYears', 'age', 'age_years']));
  return {
    uhid,
    fullName: pick(record, ['fullName', 'name', 'patientName', 'patient_name', 'full_name']),
    dob: dob ? String(dob).slice(0, 10) : undefined,
    ageYears: Number.isFinite(age) && age > 0 ? age : ageFromDob(dob),
    gender: pick(record, ['gender', 'sex']),
    mobile: digits(pick(record, ['mobile', 'phone', 'mobileNumber', 'mobile_number', 'phoneNumber'])),
    visitId: pick(record, ['visitId', 'visit_id', 'encounterId', 'encounter_id', 'opNumber', 'op_number'])
  };
}

export async function lookupHisPatient(rawUhid: string): Promise<HisLookup> {
  const uhid = normalizeUhid(rawUhid);
  if (!uhid) return { status: 'not_found', source: hisMode };

  if (hisConnected) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), Number(process.env.HIS_API_TIMEOUT_MS) || 5000);
    try {
      const headers: Record<string, string> = { Accept: 'application/fhir+json, application/json' };
      if (process.env.HIS_API_TOKEN) headers.Authorization = `Bearer ${process.env.HIS_API_TOKEN}`;
      const response = await fetch(lookupUrl.replaceAll('{uhid}', encodeURIComponent(uhid)), {
        headers,
        signal: controller.signal,
        cache: 'no-store'
      });
      if (response.status === 404) return { status: 'not_found', source: 'his' };
      if (!response.ok) return { status: 'error', source: 'his', message: `HIS answered ${response.status}` };
      const patient = mapHisResponse(uhid, await response.json());
      return patient?.fullName ? { status: 'found', source: 'his', patient } : { status: 'not_found', source: 'his' };
    } catch (error: any) {
      const message = error?.name === 'AbortError' ? 'HIS did not answer in time' : 'HIS could not be reached';
      return { status: 'error', source: 'his', message };
    } finally {
      clearTimeout(timer);
    }
  }

  if (isDemoMode) {
    const match = SIMULATED_HIS.find((p) => p.uhid === uhid);
    if (!match) return { status: 'not_found', source: 'simulated' };
    // A simulated outpatient visit for today, so the encounter link shows too.
    return { status: 'found', source: 'simulated', patient: { ...match, visitId: `OP-${istDateCode()}-${uhid.slice(-4)}` } };
  }

  return { status: 'not_connected', source: 'none' };
}
