import { randomUUID } from 'node:crypto';
import type { Batch, Center, LabResult, Patient, Referral, Sample, SessionUser } from './types';
import { batchCode, patientCode, sampleId as formatSampleId, istDateCode, scopeFor, shortCodeFor } from './ids';
import { hashIdentifier, maskAbha, normalizeAadhaar, normalizeAbha } from './crypto';
import { formatIstDate, isIstToday, istDayKey } from './time';
import { AppError } from './api-error';
import { decideFromMatches } from './duplicates';
import { normalizeUhid } from './uhid';

export const demoCenters: Center[] = [
  { id: 'center-hub-iog', code: 'IOG-EGMORE', shortCode: 'IOG', name: 'IOG Hospital, Egmore', centerType: 'hub', district: 'Chennai' },
  { id: 'center-stanley', code: 'STANLEY', shortCode: 'STN', name: 'Stanley', centerType: 'spoke', district: 'Chennai' },
  { id: 'center-kmc', code: 'KMC', shortCode: 'KMC', name: 'KMC', centerType: 'spoke', district: 'Chennai' },
  { id: 'center-kgh', code: 'KGH-OMD', shortCode: 'KGH', name: 'KGH / Omandurar Hospital', centerType: 'spoke', district: 'Chennai' },
  { id: 'center-phc', code: 'PHC-CHC', shortCode: 'PHC', name: 'PHC / CHC centers', centerType: 'spoke', district: 'Chennai' }
];

export const demoUsers: Array<SessionUser & { passwordHash: string }> = [
  { id: 'user-admin', username: 'admin', fullName: 'Program Admin', role: 'admin', centerId: 'center-hub-iog', centerCode: 'IOG-EGMORE', centerName: 'IOG Hospital, Egmore', centerType: 'hub', passwordHash: 'demo:welcome@123' },
  { id: 'user-hub', username: 'hub', fullName: 'Hub Coordinator', role: 'hub', centerId: 'center-hub-iog', centerCode: 'IOG-EGMORE', centerName: 'IOG Hospital, Egmore', centerType: 'hub', passwordHash: 'demo:welcome@123' },
  { id: 'user-lab', username: 'lab', fullName: 'Lab User', role: 'lab', centerId: 'center-hub-iog', centerCode: 'IOG-EGMORE', centerName: 'IOG Hospital, Egmore', centerType: 'hub', passwordHash: 'demo:welcome@123' },
  { id: 'user-stanley', username: 'stanley', fullName: 'Stanley Spoke User', role: 'spoke', centerId: 'center-stanley', centerCode: 'STANLEY', centerName: 'Stanley', centerType: 'spoke', passwordHash: 'demo:welcome@123' },
  { id: 'user-kmc', username: 'kmc', fullName: 'KMC Spoke User', role: 'spoke', centerId: 'center-kmc', centerCode: 'KMC', centerName: 'KMC', centerType: 'spoke', passwordHash: 'demo:welcome@123' },
  { id: 'user-kgh', username: 'kgh', fullName: 'KGH Spoke User', role: 'spoke', centerId: 'center-kgh', centerCode: 'KGH-OMD', centerName: 'KGH / Omandurar Hospital', centerType: 'spoke', passwordHash: 'demo:welcome@123' },
  { id: 'user-phc', username: 'phc', fullName: 'PHC/CHC Spoke User', role: 'spoke', centerId: 'center-phc', centerCode: 'PHC-CHC', centerName: 'PHC / CHC centers', centerType: 'spoke', passwordHash: 'demo:welcome@123' }
];

type InternalPatient = Patient & {
  dob?: string;
  ageYears?: number;
  aadhaarHash?: string | null;
  abhaHash?: string | null;
};

type StatusLogEntry = {
  id: string;
  sampleId: string;
  fromStatus: string | null;
  toStatus: string;
  performedBy?: string;
  performedByRole?: string;
  performedAt: string;
  notes?: string;
};

type BatchSample = {
  batchId: string;
  sampleId: string;
  receiveStatus: 'PENDING' | 'RECEIVED' | 'MISSING' | 'DAMAGED';
};

const store = globalThis as typeof globalThis & {
  __hpvPatients?: InternalPatient[];
  __hpvSamples?: Sample[];
  __hpvBatches?: Batch[];
  __hpvBatchSamples?: BatchSample[];
  __hpvResults?: LabResult[];
  __hpvReferrals?: Referral[];
  __hpvSequences?: Record<string, number>;
  __hpvStatusLog?: StatusLogEntry[];
  __hpvPatientLinks?: Array<{ patientId: string; linkedPatientId: string }>;
};

store.__hpvPatients ??= [];
store.__hpvSamples ??= [];
store.__hpvBatches ??= [];
store.__hpvBatchSamples ??= [];
store.__hpvResults ??= [];
store.__hpvReferrals ??= [];
store.__hpvSequences ??= {};
store.__hpvStatusLog ??= [];
store.__hpvPatientLinks ??= [];

// Demo-mode mirror of sample_status_log. Insert-only, like the table.
function logStatus(user: SessionUser | null, sampleId: string, fromStatus: string | null, toStatus: string, notes?: string) {
  store.__hpvStatusLog!.push({
    id: randomUUID(),
    sampleId,
    fromStatus,
    toStatus,
    performedBy: user?.fullName,
    performedByRole: user?.role,
    performedAt: new Date().toISOString(),
    notes
  });
}

export function sampleHistory(user: SessionUser, id: string) {
  const sample = visibleSamples(user).find((s) => s.id === id || s.sampleId === id);
  if (!sample) return null;
  return {
    sample: { ...sample, uhid: uhidFor(sample.patientId) },
    history: store.__hpvStatusLog!.filter((entry) => entry.sampleId === sample.id)
  };
}

function demoSequence(kind: 'sample' | 'patient' | 'batch', centerId?: string | null) {
  const key = `${scopeFor(kind, centerId)}|${istDateCode()}`;
  store.__hpvSequences![key] = (store.__hpvSequences![key] || 0) + 1;
  return store.__hpvSequences![key];
}

export function getDemoUser(username: string) {
  return demoUsers.find((u) => u.username.toLowerCase() === username.toLowerCase());
}

export function getCenter(id?: string | null) {
  return demoCenters.find((c) => c.id === id);
}

export function listCenters() {
  return demoCenters;
}

function visiblePatients(user: SessionUser) {
  if (user.role !== 'spoke') return store.__hpvPatients!;
  return store.__hpvPatients!.filter((p) => p.centerId === user.centerId);
}

function visibleSamples(user: SessionUser) {
  if (user.role !== 'spoke') return store.__hpvSamples!;
  return store.__hpvSamples!.filter((s) => s.centerId === user.centerId);
}

function visibleBatches(user: SessionUser) {
  if (user.role !== 'spoke') return store.__hpvBatches!;
  return store.__hpvBatches!.filter((b) => b.sourceCenterId === user.centerId);
}

function isPositive(result: string) {
  return result === 'POSITIVE_HPV_16' || result === 'POSITIVE_HPV_18' || result === 'POSITIVE_OTHER_HR_HPV';
}

function patientPublic(p: InternalPatient): Patient {
  const { aadhaarHash, abhaHash, ...patient } = p;
  return patient;
}

// UHID can be recorded on a patient after her first sample (rescreen with
// UHID), so read it from the patient rather than the copy on the sample.
function uhidFor(patientId?: string) {
  return store.__hpvPatients!.find((p) => p.id === patientId)?.uhid || null;
}

// Same row shape as lib/duplicates.ts findMatches(), so one rule set decides.
function matchRow(p: InternalPatient, uhid: string | null) {
  const last = store.__hpvSamples!.filter((s) => s.patientId === p.id).slice(-1)[0];
  return {
    patientId: p.id,
    patientCode: p.patientCode,
    fullName: p.fullName,
    uhid: p.uhid || null,
    matchedByUhid: Boolean(uhid && p.uhid === uhid),
    centerId: p.centerId || null,
    centerName: p.centerName,
    lastSampleId: last?.sampleId || null,
    lastCollectionDate: last?.collectionDate || null,
    daysSinceLastSample: last ? Math.floor((Date.now() - Date.parse(last.collectionDate)) / 86400000) : null
  };
}

export function localUhidMatches(rawUhid: string) {
  const uhid = normalizeUhid(rawUhid);
  if (!uhid) return [];
  return store.__hpvPatients!.filter((p) => p.uhid === uhid).map((p) => matchRow(p, uhid));
}

function spokeTodayFor(user: SessionUser) {
  const samples = visibleSamples(user);
  const batches = visibleBatches(user);
  const sampleIds = new Set(samples.map((s) => s.id));
  const todayBatches = batches.filter((b) => isIstToday(b.dispatchedAt));
  const todayBatchIds = new Set(todayBatches.map((b) => b.id));
  const results = store.__hpvResults!.filter((r) => sampleIds.has(r.sampleId));
  const resultedSampleIds = new Set(results.map((r) => r.sampleId));

  return {
    registeredToday: samples.filter((s) => isIstToday(s.collectionDate)).length,
    dispatchedToday: store.__hpvBatchSamples!.filter(
      (bs) => todayBatchIds.has(bs.batchId) && sampleIds.has(bs.sampleId)
    ).length,
    pendingDispatch: samples.filter((s) => s.status === 'COLLECTED').length,
    resultsToday: results.filter((r) => isIstToday(r.reportedAt)).length,
    awaitingResults: samples.filter(
      (s) => ['DISPATCHED', 'RECEIVED_AT_HUB', 'IN_PROCESS'].includes(s.status) && !resultedSampleIds.has(s.id)
    ).length,
    latestBatchId: todayBatches[todayBatches.length - 1]?.id ?? null
  };
}

export function dashboardFor(user: SessionUser) {
  const patients = visiblePatients(user);
  const samples = visibleSamples(user);
  const batches = visibleBatches(user);
  const referrals = user.role === 'spoke'
    ? store.__hpvReferrals!.filter((r) => patients.some((p) => p.id === r.patientId))
    : store.__hpvReferrals!;
  const results = user.role === 'spoke'
    ? store.__hpvResults!.filter((r) => samples.some((s) => s.id === r.sampleId))
    : store.__hpvResults!;

  return {
    spokeToday: spokeTodayFor(user),
    totalPatients: patients.length,
    uniquePatients: patients.length,
    totalSamples: samples.length,
    collectedToday: samples.filter((s) => new Date(s.collectionDate).toDateString() === new Date().toDateString()).length,
    pendingDispatch: samples.filter((s) => s.status === 'COLLECTED').length,
    inTransit: samples.filter((s) => s.status === 'DISPATCHED').length,
    receivedAtHub: samples.filter((s) => s.status === 'RECEIVED_AT_HUB' || s.status === 'IN_PROCESS').length,
    pendingLabResult: samples.filter((s) => s.status === 'RECEIVED_AT_HUB' || s.status === 'IN_PROCESS').length,
    reported: samples.filter((s) => s.status === 'REPORTED' || s.status === 'REFERRED').length,
    positivePatients: results.filter((r) => isPositive(r.result)).length,
    referralPending: referrals.filter((r) => r.followUpStatus !== 'COMPLETED').length,
    samplesByCenter: demoCenters.map((center) => ({
      centerId: center.id,
      centerName: center.name,
      total: samples.filter((s) => s.centerId === center.id).length
    })),
    dailyTrend: lastNDays(7).map((day) => ({
      day,
      count: samples.filter((s) => s.collectionDate.slice(0, 10) === day).length
    })),
    centerPerformance: demoCenters.filter((c) => c.centerType === 'spoke').map((center) => ({
      centerId: center.id,
      centerName: center.name,
      collected: store.__hpvSamples!.filter((s) => s.centerId === center.id).length,
      dispatched: store.__hpvSamples!.filter((s) => s.centerId === center.id && s.status !== 'COLLECTED').length,
      reported: store.__hpvSamples!.filter((s) => s.centerId === center.id && (s.status === 'REPORTED' || s.status === 'REFERRED')).length
    })),
    recentSamples: samples.slice(-8).reverse(),
    batches: batches.slice(-8).reverse(),
    centers: demoCenters
  };
}

function lastNDays(days: number) {
  return Array.from({ length: days }).map((_, index) => {
    const d = new Date();
    d.setDate(d.getDate() - (days - 1 - index));
    return d.toISOString().slice(0, 10);
  });
}

export function searchPatients(params: { q?: string; uhid?: string; aadhaar?: string; abhaNumber?: string; mobile?: string; dob?: string }, user?: SessionUser) {
  const uhid = normalizeUhid(params.uhid);
  const aadhaar = normalizeAadhaar(params.aadhaar);
  const abha = normalizeAbha(params.abhaNumber);
  const aadhaarHash = aadhaar ? hashIdentifier(aadhaar) : null;
  const abhaHash = abha ? hashIdentifier(abha) : null;
  const mobile = params.mobile?.replace(/\D/g, '');
  const q = params.q?.toLowerCase().trim();
  const scope = user && user.role === 'spoke' && !aadhaarHash && !abhaHash && !uhid ? visiblePatients(user) : store.__hpvPatients!;
  return scope
    .filter((p) => {
      if (uhid && p.uhid === uhid) return true;
      if (aadhaarHash && p.aadhaarHash === aadhaarHash) return true;
      if (abhaHash && p.abhaHash === abhaHash) return true;
      if (mobile && p.mobile?.replace(/\D/g, '') === mobile) return true;
      if (q && (p.fullName.toLowerCase().includes(q) || p.patientCode.toLowerCase().includes(q) || p.mobile?.includes(q) || p.uhid?.toLowerCase().includes(q))) return true;
      return false;
    })
    .map(patientPublic);
}

export function createPatient(input: any, user: SessionUser) {
  const aadhaar = normalizeAadhaar(input.aadhaar);
  const abha = normalizeAbha(input.abhaNumber);
  const aadhaarHash = aadhaar ? hashIdentifier(aadhaar) : null;
  const abhaHash = abha ? hashIdentifier(abha) : null;
  const uhid = normalizeUhid(input.uhid);
  const duplicate = store.__hpvPatients!.find((p) =>
    (aadhaarHash && p.aadhaarHash === aadhaarHash) || (abhaHash && p.abhaHash === abhaHash) || (uhid && p.uhid === uhid)
  );
  if (duplicate) return { duplicate: patientPublic(duplicate) };

  const center = getCenter(user.centerId);
  const patient: InternalPatient = {
    id: randomUUID(),
    patientCode: patientCode(shortCodeFor(center?.code, center?.shortCode), demoSequence('patient', user.centerId)),
    fullName: input.fullName,
    dob: input.dob || undefined,
    ageYears: input.ageYears ? Number(input.ageYears) : undefined,
    gender: input.gender || 'female',
    mobile: input.mobile || undefined,
    aadhaarLast4: aadhaar ? aadhaar.slice(-4) : undefined,
    abhaNumber: abha ? maskAbha(abha) || undefined : undefined,
    uhid,
    aadhaarHash,
    abhaHash,
    centerId: user.centerId || undefined,
    centerName: center?.name,
    createdAt: new Date().toISOString()
  };
  store.__hpvPatients!.push(patient);
  return { patient: patientPublic(patient) };
}

export function createSample(input: any, user: SessionUser) {
  const patient = store.__hpvPatients!.find((p) => p.id === input.patientId);
  if (!patient) throw new AppError('That patient could not be found.', 404);
  if (user.role === 'spoke' && patient.centerId !== user.centerId) throw new AppError('This patient belongs to another centre, so you cannot collect their sample.', 403);
  const center = getCenter(user.centerId || patient.centerId);
  const sample: Sample = {
    id: randomUUID(),
    sampleId: formatSampleId(shortCodeFor(center?.code, center?.shortCode), demoSequence('sample', center?.id)),
    patientId: patient.id,
    patientName: patient.fullName,
    aadhaarLast4: patient.aadhaarLast4,
    uhid: patient.uhid || null,
    hisVisitId: input.hisVisitId || null,
    centerId: center?.id || patient.centerId || 'unknown',
    centerName: center?.name,
    collectionMode: input.collectionMode || 'PROVIDER_COLLECTED',
    collectionDate: new Date().toISOString(),
    status: 'COLLECTED',
    conditionStatus: 'OK'
  };
  store.__hpvSamples!.push(sample);
  logStatus(user, sample.id, null, 'COLLECTED', `Collected at ${center?.name || 'spoke'}`);
  return sample;
}

export function listSamples(
  user: SessionUser,
  options: { id?: string; ids?: string[]; labPending?: boolean; status?: string; q?: string; today?: boolean; resulted?: boolean } = {}
) {
  let samples = visibleSamples(user);
  if (options.ids?.length) samples = samples.filter((s) => options.ids!.includes(s.id));
  if (options.id) samples = samples.filter((s) => s.id === options.id || s.sampleId === options.id);
  if (options.q) {
    const q = options.q.toLowerCase();
    samples = samples.filter((s) =>
      s.sampleId.toLowerCase().includes(q) || s.patientName?.toLowerCase().includes(q) || uhidFor(s.patientId)?.toLowerCase().includes(q)
    );
  }
  if (options.status) samples = samples.filter((s) => s.status === options.status);
  if (options.today) samples = samples.filter((s) => isIstToday(s.collectionDate));
  if (options.labPending) {
    samples = samples.filter(
      (s) => (s.status === 'RECEIVED_AT_HUB' || s.status === 'IN_PROCESS') && !store.__hpvResults!.some((r) => r.sampleId === s.id)
    );
  }
  if (options.resulted) {
    samples = samples.filter((s) => store.__hpvResults!.some((r) => r.sampleId === s.id));
  }

  const receivedAtFor = (sampleId: string) => {
    const link = store.__hpvBatchSamples!.find((bs) => bs.sampleId === sampleId);
    const batch = link ? store.__hpvBatches!.find((b) => b.id === link.batchId) : undefined;
    return batch?.receivedAt;
  };

  const decorated = samples.map((sample) => {
    const result = store.__hpvResults!.find((r) => r.sampleId === sample.id);
    const receivedAt = receivedAtFor(sample.id);
    const daysWaiting = receivedAt
      ? Math.max(0, Math.floor(
          (Date.parse(`${istDayKey(new Date())}T00:00:00Z`) - Date.parse(`${istDayKey(receivedAt)}T00:00:00Z`)) / 86400000
        ))
      : null;
    return {
      ...sample,
      uhid: uhidFor(sample.patientId),
      receivedAt,
      daysWaiting,
      ...(result ? { result: result.result, reportedAt: result.reportedAt } : {})
    };
  });

  // Lab queue is worked oldest-first; every other view stays newest-first.
  if (options.labPending) {
    return decorated.sort((a, b) => (a.receivedAt || '').localeCompare(b.receivedAt || ''));
  }
  return decorated.reverse();
}

export function createBatch(input: any, user: SessionUser) {
  const center = getCenter(user.centerId);
  const hub = demoCenters.find((c) => c.centerType === 'hub')!;
  const sampleIds = input.sampleIds as string[];
  const samples = store.__hpvSamples!.filter((s) => sampleIds.includes(s.id) && s.status === 'COLLECTED' && (user.role !== 'spoke' || s.centerId === user.centerId));
  if (!samples.length) throw new AppError('None of the selected samples are still waiting for dispatch. Refresh the list and try again.');
  const batch: Batch = {
    id: randomUUID(),
    batchId: batchCode(shortCodeFor(center?.code, center?.shortCode), demoSequence('batch', user.centerId)),
    sourceCenterId: center?.id || samples[0].centerId,
    sourceCenterName: center?.name || samples[0].centerName,
    hubCenterId: hub.id,
    status: 'DISPATCHED',
    sampleCount: samples.length,
    courierName: input.courierName || undefined,
    dispatchedAt: new Date().toISOString(),
    createdAt: new Date().toISOString()
  };
  store.__hpvBatches!.push(batch);
  const skippedCount = sampleIds.length - samples.length;
  for (const s of samples) {
    logStatus(user, s.id, s.status, 'DISPATCHED', `Dispatched to hub${input.courierName ? ` via ${input.courierName}` : ''}`);
    s.status = 'DISPATCHED';
    store.__hpvBatchSamples!.push({ batchId: batch.id, sampleId: s.id, receiveStatus: 'PENDING' });
  }
  return { batch, requestedCount: sampleIds.length, skippedCount };
}

export function listBatches(user: SessionUser, options: { receivePending?: boolean } = {}) {
  let batches = visibleBatches(user);
  if (options.receivePending) batches = batches.filter((batch) => batch.status === 'DISPATCHED');
  return batches.slice().reverse().map((batch) => ({
    ...batch,
    samples: store.__hpvBatchSamples!
      .filter((bs) => bs.batchId === batch.id)
      .map((bs) => {
        const sample = store.__hpvSamples!.find((s) => s.id === bs.sampleId);
        return { ...bs, id: bs.sampleId, sampleId: sample?.sampleId ?? bs.sampleId, patientName: sample?.patientName, sample };
      })
  }));
}

export function receiveBatch(id: string, input: { missingSampleIds?: string[]; damagedSampleIds?: string[] } = {}, user: SessionUser | null = null) {
  const batch = store.__hpvBatches!.find((b) => b.id === id);
  if (!batch) throw new AppError('That dispatch batch could not be found.', 404);
  if (batch.status !== 'DISPATCHED') throw new AppError('This batch has already been received.', 409);
  const missing = new Set(input.missingSampleIds || []);
  const damaged = new Set(input.damagedSampleIds || []);
  const links = store.__hpvBatchSamples!.filter((bs) => bs.batchId === id);

  for (const link of links) {
    const sample = store.__hpvSamples!.find((s) => s.id === link.sampleId);
    if (!sample) continue;
    if (missing.has(sample.id)) {
      link.receiveStatus = 'MISSING';
      sample.conditionStatus = 'MISSING';
      logStatus(user, sample.id, sample.status, 'MISSING_AT_HUB', 'Listed on the manifest but not physically present at hub receipt');
      continue;
    }
    if (damaged.has(sample.id)) {
      link.receiveStatus = 'DAMAGED';
      sample.conditionStatus = 'DAMAGED';
      logStatus(user, sample.id, sample.status, 'RECEIVED_AT_HUB', 'Received at hub but marked damaged');
      sample.status = 'RECEIVED_AT_HUB';
      continue;
    }
    link.receiveStatus = 'RECEIVED';
    logStatus(user, sample.id, sample.status, 'RECEIVED_AT_HUB', 'Received at hub in good condition');
    sample.status = 'RECEIVED_AT_HUB';
    sample.conditionStatus = 'OK';
  }
  batch.status = links.some((l) => l.receiveStatus === 'MISSING' || l.receiveStatus === 'DAMAGED') ? 'PARTIALLY_RECEIVED' : 'RECEIVED';
  batch.receivedAt = new Date().toISOString();
  return batch;
}

export function createResult(input: any, user: SessionUser) {
  const sample = store.__hpvSamples!.find((s) => s.id === input.sampleId || s.sampleId === input.sampleId);
  if (!sample) throw new AppError('That sample barcode could not be found.', 404);
  if (!['RECEIVED_AT_HUB', 'IN_PROCESS', 'REPORTED', 'REFERRED'].includes(sample.status)) throw new AppError('This sample has not been received at the hub yet, so a result cannot be entered.');
  const patient = store.__hpvPatients!.find((p) => p.id === sample.patientId);
  const nextStatus = isPositive(input.result) ? 'REFERRED' : 'REPORTED';
  logStatus(user, sample.id, sample.status, nextStatus, `Result reported: ${input.result}`);
  sample.status = nextStatus;
  const result: LabResult = {
    id: randomUUID(),
    sampleId: sample.id,
    sampleCode: sample.sampleId,
    patientName: patient?.fullName || sample.patientName || 'Patient',
    uhid: patient?.uhid || null,
    result: input.result,
    remarks: input.remarks || undefined,
    reportedAt: new Date().toISOString()
  };
  const existingIndex = store.__hpvResults!.findIndex((r) => r.sampleId === sample.id);
  if (existingIndex >= 0) store.__hpvResults![existingIndex] = result;
  else store.__hpvResults!.push(result);

  if (isPositive(input.result) && patient && !store.__hpvReferrals!.some((r) => r.sampleId === sample.id)) {
    store.__hpvReferrals!.push({
      id: randomUUID(),
      patientId: patient.id,
      patientName: patient.fullName,
      uhid: patient.uhid || null,
      sampleId: sample.id,
      sampleCode: sample.sampleId,
      result: input.result,
      referredToCenterId: user.centerId || undefined,
      referredToCenterName: user.centerName || 'IOG Hospital, Egmore',
      followUpStatus: 'PENDING_CONTACT',
      createdAt: new Date().toISOString()
    });
  }
  return result;
}

export function listResults(user?: SessionUser) {
  if (!user || user.role !== 'spoke') return store.__hpvResults!.slice().reverse();
  const sampleIds = new Set(visibleSamples(user).map((s) => s.id));
  return store.__hpvResults!.filter((r) => sampleIds.has(r.sampleId)).slice().reverse();
}

export function listReferrals(user?: SessionUser) {
  const withUhid = (r: Referral) => ({ ...r, uhid: uhidFor(r.patientId) });
  if (!user || user.role !== 'spoke') return store.__hpvReferrals!.slice().reverse().map(withUhid);
  const patientIds = new Set(visiblePatients(user).map((p) => p.id));
  return store.__hpvReferrals!.filter((r) => patientIds.has(r.patientId)).slice().reverse().map(withUhid);
}

export function updateReferral(id: string, input: any) {
  const referral = store.__hpvReferrals!.find((r) => r.id === id);
  if (!referral) throw new AppError('That referral could not be found.', 404);
  referral.followUpStatus = input.followUpStatus || referral.followUpStatus;
  referral.followUpDate = input.followUpDate || referral.followUpDate;
  referral.notes = input.notes ?? referral.notes;
  referral.referredToCenterId = input.referredToCenterId || referral.referredToCenterId;
  referral.referredToCenterName = input.referredToCenterName || referral.referredToCenterName;
  return referral;
}

// Demo-mode equivalents of the programme reports. Same shapes as lib/reports.ts
// so the /reports page behaves identically with or without a database.
function istDay(value?: string | null) {
  return value ? istDayKey(value) : '';
}

function inRange(value: string | null | undefined, range: { from: string; to: string }) {
  const day = istDay(value);
  return Boolean(day) && day >= range.from && day <= range.to;
}

function spokeCenters(centerId?: string | null) {
  return demoCenters.filter((c) => c.centerType === 'spoke' && (!centerId || c.id === centerId));
}

function resultFor(sampleId: string) {
  return store.__hpvResults!.find((r) => r.sampleId === sampleId);
}

function batchForSample(sampleId: string) {
  const link = store.__hpvBatchSamples!.find((bs) => bs.sampleId === sampleId);
  return link ? store.__hpvBatches!.find((b) => b.id === link.batchId) : undefined;
}

export function demoReport(tab: string, range: { from: string; to: string }, centerId?: string | null) {
  const centers = spokeCenters(centerId);

  if (tab === 'daily') {
    return {
      rows: centers.map((center) => {
        const samples = store.__hpvSamples!.filter((s) => s.centerId === center.id);
        return {
          centerId: center.id,
          centerName: center.name,
          registered: samples.filter((s) => inRange(s.collectionDate, range)).length,
          dispatched: samples.filter((s) => inRange(batchForSample(s.id)?.dispatchedAt, range)).length,
          receivedAtHub: samples.filter((s) => inRange(batchForSample(s.id)?.receivedAt, range)).length,
          resulted: samples.filter((s) => inRange(resultFor(s.id)?.reportedAt, range)).length,
          pendingResult: samples.filter(
            (s) => ['DISPATCHED', 'RECEIVED_AT_HUB', 'IN_PROCESS'].includes(s.status) && !resultFor(s.id)
          ).length
        };
      })
    };
  }

  if (tab === 'results') {
    const rows = centers.map((center) => {
      const results = store.__hpvSamples!
        .filter((s) => s.centerId === center.id)
        .map((s) => resultFor(s.id))
        .filter((r): r is LabResult => Boolean(r) && inRange(r!.reportedAt, range));
      const count = (value: string) => results.filter((r) => r.result === value).length;
      const positive = results.filter((r) => isPositive(r.result)).length;
      return {
        centerId: center.id,
        centerName: center.name,
        screened: results.length,
        positive,
        hpv16: count('POSITIVE_HPV_16'),
        hpv18: count('POSITIVE_HPV_18'),
        otherHighRisk: count('POSITIVE_OTHER_HR_HPV'),
        negative: count('NEGATIVE'),
        inadequate: count('INVALID_REPEAT_REQUIRED'),
        positivityRate: results.length ? Math.round((positive / results.length) * 1000) / 10 : 0
      };
    });
    const referrals = store.__hpvReferrals!.filter((r) => isPositive(r.result));
    const attended = referrals.filter((r) => ['VISITED', 'COMPLETED'].includes(r.followUpStatus)).length;
    const totalScreened = store.__hpvResults!.length;
    const totalPositive = store.__hpvResults!.filter((r) => isPositive(r.result)).length;
    return {
      rows,
      summary: {
        totalSamples: store.__hpvSamples!.length,
        totalScreened,
        totalPositive,
        totalReferrals: referrals.length,
        referralsAttended: attended,
        referralsLost: referrals.filter((r) => r.followUpStatus === 'LOST_TO_FOLLOWUP').length,
        positivityRate: totalScreened ? Math.round((totalPositive / totalScreened) * 1000) / 10 : 0,
        referralConversionRate: referrals.length ? Math.round((attended / referrals.length) * 1000) / 10 : 0
      }
    };
  }

  if (tab === 'followup') {
    const today = istDayKey(new Date());
    return {
      rows: store.__hpvReferrals!
        .filter((r) => isPositive(r.result))
        .map((referral) => {
          const sample = store.__hpvSamples!.find((s) => s.id === referral.sampleId);
          const patient = store.__hpvPatients!.find((p) => p.id === referral.patientId);
          const result = referral.sampleId ? resultFor(referral.sampleId) : undefined;
          const resultDay = istDay(result?.reportedAt);
          return {
            id: referral.id,
            patientName: referral.patientName || patient?.fullName,
            uhid: patient?.uhid || null,
            mobile: patient?.mobile,
            sampleCode: referral.sampleCode || sample?.sampleId,
            centerName: sample?.centerName,
            result: referral.result,
            resultDate: result?.reportedAt,
            followUpStatus: referral.followUpStatus,
            followUpDate: referral.followUpDate,
            notes: referral.notes,
            daysSinceResult: resultDay
              ? Math.round((Date.parse(`${today}T00:00:00Z`) - Date.parse(`${resultDay}T00:00:00Z`)) / 86400000)
              : null
          };
        })
        .filter((row) => !centerId || store.__hpvSamples!.some((s) => s.sampleId === row.sampleCode && s.centerId === centerId))
    };
  }

  // turnaround
  const days = (later?: string | null, earlier?: string | null) =>
    later && earlier ? (Date.parse(later) - Date.parse(earlier)) / 86400000 : null;
  const mean = (values: Array<number | null>) => {
    const present = values.filter((v): v is number => v !== null);
    return present.length ? Math.round((present.reduce((a, b) => a + b, 0) / present.length) * 10) / 10 : null;
  };

  const breaches: any[] = [];
  const rows = centers.map((center) => {
    const samples = store.__hpvSamples!
      .filter((s) => s.centerId === center.id)
      .map((s) => ({ sample: s, batch: batchForSample(s.id), result: resultFor(s.id) }))
      .filter((row) => row.result && inRange(row.result.reportedAt, range));

    for (const row of samples) {
      const total = days(row.result!.reportedAt, row.sample.collectionDate);
      if (total !== null && total > 7) {
        breaches.push({
          sampleCode: row.sample.sampleId,
          patientName: row.sample.patientName,
          centerName: center.name,
          collectionDate: row.sample.collectionDate,
          reportedAt: row.result!.reportedAt,
          totalDays: Math.round(total * 10) / 10
        });
      }
    }

    return {
      centerId: center.id,
      centerName: center.name,
      resulted: samples.length,
      collectionToDispatch: mean(samples.map((r) => days(r.batch?.dispatchedAt, r.sample.collectionDate))),
      dispatchToReceipt: mean(samples.map((r) => days(r.batch?.receivedAt, r.batch?.dispatchedAt))),
      receiptToResult: mean(samples.map((r) => days(r.result!.reportedAt, r.batch?.receivedAt))),
      totalDays: mean(samples.map((r) => days(r.result!.reportedAt, r.sample.collectionDate))),
      over7Days: samples.filter((r) => {
        const total = days(r.result!.reportedAt, r.sample.collectionDate);
        return total !== null && total > 7;
      }).length
    };
  });
  return { rows, breaches };
}

// Demo-mode equivalent of POST /api/patients/quick.
// Mirrors lib/duplicates.ts: block a repeat at the same centre inside 30 days,
// reuse the record for a later round, link across centres.
export function quickRegister(input: any, user: SessionUser) {
  const aadhaar = normalizeAadhaar(input.aadhaar);
  const abha = normalizeAbha(input.abhaNumber);
  const aadhaarHash = aadhaar ? hashIdentifier(aadhaar) : null;
  const abhaHash = abha ? hashIdentifier(abha) : null;
  const uhid = normalizeUhid(input.uhid);
  const matches = store.__hpvPatients!.filter(
    (p) => (aadhaarHash && p.aadhaarHash === aadhaarHash) || (abhaHash && p.abhaHash === abhaHash) || (uhid && p.uhid === uhid)
  );
  const rows = matches
    .map((p) => matchRow(p, uhid))
    .sort((a, b) => (b.lastCollectionDate || '').localeCompare(a.lastCollectionDate || ''));
  // The same rule set as the database path (lib/duplicates.ts).
  const decision = decideFromMatches(rows, user, uhid);
  const center = getCenter(user.centerId);

  if (decision.action === 'BLOCK') return { duplicate: decision.match, blockMessage: decision.message };

  let reusePatient: InternalPatient | undefined;
  let linkTo: InternalPatient | undefined;
  let notice: string | null = null;

  if (decision.action === 'REUSE') {
    reusePatient = store.__hpvPatients!.find((p) => p.id === decision.patientId)!;
    if (decision.setUhid) reusePatient.uhid = decision.setUhid;
    // Fill identifiers this record did not have yet; never overwrite one.
    if (aadhaarHash && !reusePatient.aadhaarHash) {
      reusePatient.aadhaarHash = aadhaarHash;
      reusePatient.aadhaarLast4 = aadhaar!.slice(-4);
    }
    if (abhaHash && !reusePatient.abhaHash) {
      reusePatient.abhaHash = abhaHash;
      reusePatient.abhaNumber = maskAbha(abha!) || undefined;
    }
    notice = `Existing patient ${reusePatient.patientCode} reused \u2014 last screened ${decision.match.daysSinceLastSample ?? 'over 30'} days ago.`;
  } else if (decision.action === 'LINK') {
    linkTo = store.__hpvPatients!.find((p) => p.id === decision.match.patientId);
    notice = decision.matchedBy === 'uhid'
      ? `This UHID is also registered at ${decision.match.centerName || 'another centre'}. The records have been linked.`
      : `This person is also registered at ${decision.match.centerName || 'another centre'}. The records have been linked.`;
  }

  const patient: InternalPatient = reusePatient || {
    id: randomUUID(),
    patientCode: patientCode(shortCodeFor(center?.code, center?.shortCode), demoSequence('patient', user.centerId)),
    fullName: input.fullName,
    ageYears: Number(input.ageYears),
    gender: 'female',
    mobile: input.mobile,
    aadhaarLast4: aadhaar ? aadhaar.slice(-4) : undefined,
    abhaNumber: abha ? maskAbha(abha) || undefined : undefined,
    uhid,
    aadhaarHash,
    abhaHash,
    centerId: user.centerId || undefined,
    centerName: center?.name,
    createdAt: new Date().toISOString()
  };
  if (!reusePatient) store.__hpvPatients!.push(patient);
  if (linkTo) {
    store.__hpvPatientLinks!.push({ patientId: patient.id, linkedPatientId: linkTo.id });
    store.__hpvPatientLinks!.push({ patientId: linkTo.id, linkedPatientId: patient.id });
  }

  const sample: Sample = {
    id: randomUUID(),
    sampleId: formatSampleId(shortCodeFor(center?.code, center?.shortCode), demoSequence('sample', center?.id)),
    patientId: patient.id,
    patientName: patient.fullName,
    aadhaarLast4: patient.aadhaarLast4,
    uhid: patient.uhid || null,
    hisVisitId: input.hisVisitId || null,
    centerId: center?.id || 'unknown',
    centerName: center?.name,
    collectionMode: input.collectionMode || 'PROVIDER_COLLECTED',
    collectionDate: new Date().toISOString(),
    status: 'COLLECTED',
    conditionStatus: 'OK'
  };
  store.__hpvSamples!.push(sample);
  logStatus(user, sample.id, null, 'COLLECTED', `Collected at ${center?.name || 'spoke'}`);

  return { patient: patientPublic(patient), sample, notice };
}

export function updateClinicalDetails(user: SessionUser, id: string, input: any) {
  const sample = visibleSamples(user).find((s) => s.id === id || s.sampleId === id) as any;
  if (!sample) return null;
  if (input.clinicalIndication !== undefined) sample.clinicalIndication = input.clinicalIndication;
  if (input.referringClinician !== undefined) sample.referringClinician = input.referringClinician;
  if (input.previousTestHistory !== undefined) sample.previousTestHistory = input.previousTestHistory;
  sample.clinicalDetailsUpdatedAt = new Date().toISOString();
  return sample;
}

// Demo-mode equivalent of GET /api/dashboard/live. Same shape as the SQL path.
export function liveDashboardFor(user: SessionUser) {
  const scoped = user.role === 'spoke';
  const centers = scoped ? demoCenters.filter((c) => c.id === user.centerId) : demoCenters.filter((c) => c.centerType === 'spoke');
  const samples = scoped ? store.__hpvSamples!.filter((s) => s.centerId === user.centerId) : store.__hpvSamples!;
  const patients = scoped ? store.__hpvPatients!.filter((p) => p.centerId === user.centerId) : store.__hpvPatients!;
  const sampleIds = new Set(samples.map((s) => s.id));
  const results = store.__hpvResults!.filter((r) => sampleIds.has(r.sampleId));
  const referrals = store.__hpvReferrals!.filter((r) => !r.sampleId || sampleIds.has(r.sampleId));
  const resultedIds = new Set(results.map((r) => r.sampleId));
  const batchOf = (sampleId: string) => {
    const link = store.__hpvBatchSamples!.find((bs) => bs.sampleId === sampleId);
    return link ? store.__hpvBatches!.find((b) => b.id === link.batchId) : undefined;
  };
  const countResult = (value: string) => results.filter((r) => r.result === value).length;
  const positive = results.filter((r) => isPositive(r.result)).length;
  const inStatus = (list: string[]) => samples.filter((s) => list.includes(s.status)).length;
  const daysSince = (iso?: string) =>
    iso ? Math.floor((Date.parse(`${istDayKey(new Date())}T00:00:00Z`) - Date.parse(`${istDayKey(iso)}T00:00:00Z`)) / 86400000) : null;

  const days: Array<{ day: string; n: number }> = [];
  for (let i = 13; i >= 0; i -= 1) {
    const d = new Date();
    d.setUTCDate(d.getUTCDate() - i);
    const key = istDayKey(d);
    days.push({ day: key, n: samples.filter((s) => istDayKey(s.collectionDate) === key).length });
  }

  const band = (min: number, max: number) => patients.filter((p) => (p.ageYears ?? 0) >= min && (p.ageYears ?? 0) <= max).length;
  const followUp = (list: string[]) => referrals.filter((r) => list.includes(r.followUpStatus)).length;

  return {
    today: {
      registered: samples.filter((s) => isIstToday(s.collectionDate)).length,
      dispatched: samples.filter((s) => isIstToday(batchOf(s.id)?.dispatchedAt)).length,
      pendingDispatch: samples.filter((s) => s.status === 'COLLECTED').length,
      resultsToday: results.filter((r) => isIstToday(r.reportedAt)).length,
      awaitingResults: samples.filter((s) => ['DISPATCHED', 'RECEIVED_AT_HUB', 'IN_PROCESS'].includes(s.status) && !resultedIds.has(s.id)).length
    },
    programme: {
      patients: patients.length,
      samples: samples.length,
      screened: results.length,
      positive,
      referrals: referrals.length,
      referralsAttended: followUp(['VISITED', 'COMPLETED']),
      lostToFollowUp: followUp(['LOST_TO_FOLLOWUP']),
      overdueReferrals: referrals.filter((r) => {
        if (r.followUpStatus !== 'PENDING_CONTACT') return false;
        const result = r.sampleId ? store.__hpvResults!.find((x) => x.sampleId === r.sampleId) : undefined;
        const d = daysSince(result?.reportedAt);
        return d !== null && d > 14;
      }).length
    },
    pipeline: [
      { stage: 'Collected', n: inStatus(['COLLECTED']) },
      { stage: 'In transit', n: inStatus(['DISPATCHED']) },
      { stage: 'At hub', n: inStatus(['RECEIVED_AT_HUB', 'IN_PROCESS']) },
      { stage: 'Resulted', n: inStatus(['REPORTED', 'REFERRED']) }
    ],
    resultMix: {
      negative: countResult('NEGATIVE'),
      positive,
      inadequate: countResult('INVALID_REPEAT_REQUIRED')
    },
    genotypes: [
      { label: 'HPV 16', n: countResult('POSITIVE_HPV_16') },
      { label: 'HPV 18', n: countResult('POSITIVE_HPV_18') },
      { label: 'Other high-risk', n: countResult('POSITIVE_OTHER_HR_HPV') }
    ],
    trend: days,
    ageBands: [
      { band: 'Under 30', n: band(0, 29) },
      { band: '30-39', n: band(30, 39) },
      { band: '40-49', n: band(40, 49) },
      { band: '50-59', n: band(50, 59) },
      { band: '60 and over', n: band(60, 200) }
    ],
    funnel: [
      { stage: 'Referred', n: followUp(['PENDING_CONTACT', 'CONTACTED', 'APPOINTMENT_GIVEN', 'VISITED', 'COMPLETED']) },
      { stage: 'Appointment given', n: followUp(['APPOINTMENT_GIVEN', 'VISITED', 'COMPLETED']) },
      { stage: 'Attended', n: followUp(['VISITED', 'COMPLETED']) }
    ],
    bySpoke: centers.map((c) => {
      const cs = store.__hpvSamples!.filter((s) => s.centerId === c.id);
      const ids = new Set(cs.map((s) => s.id));
      const rs = store.__hpvResults!.filter((r) => ids.has(r.sampleId));
      return {
        centerName: c.name,
        registered: cs.length,
        resulted: rs.length,
        positive: rs.filter((r) => isPositive(r.result)).length,
        today: cs.filter((s) => isIstToday(s.collectionDate)).length
      };
    }).sort((a, b) => b.registered - a.registered)
  };
}

// Aggregate programme reach for the unauthenticated homepage. Same shape as
// the SQL route, so the public page behaves identically with or without a
// database. Counts only -- nothing here identifies a woman or a centre.
export function publicStats() {
  return {
    available: true,
    womenScreened: store.__hpvPatients!.length,
    samplesCollected: store.__hpvSamples!.length,
    resultsDelivered: store.__hpvResults!.length,
    centresLive: demoCenters.length,
    districts: new Set(demoCenters.map((c) => c.district).filter(Boolean)).size
  };
}
