import { z } from 'zod';
import { UHID_PATTERN, normalizeUhid, uhidRequired } from './uhid';

const optionalText = z.preprocess(
  (value) => (value === null || value === undefined || value === '' ? undefined : String(value).trim()),
  z.string().optional()
);

const requiredText = (message: string) => z.preprocess(
  (value) => (value === null || value === undefined ? '' : String(value).trim()),
  z.string().min(1, message)
);

// HIS UHID: optional unless NEXT_PUBLIC_REQUIRE_UHID=true; normalised to
// upper case with spaces removed before it is checked or stored.
const optionalUhid = z.preprocess(
  (value) => normalizeUhid(value as string) ?? undefined,
  z.string().regex(UHID_PATTERN, 'UHID must be 4 to 30 letters or digits (hyphen and / allowed)').optional()
);

const optionalVisitId = z.preprocess(
  (value) => (value === null || value === undefined || String(value).trim() === '' ? undefined : String(value).trim()),
  z.string().max(64, 'HIS visit ID is too long').optional()
);

const optionalAge = z.preprocess(
  (value) => (value === null || value === undefined || value === '' ? undefined : value),
  z.coerce.number().int().min(0).max(120).optional()
);

export const loginSchema = z.object({
  username: z.string().min(2),
  password: z.string().min(6)
});

export const patientSchema = z.object({
  fullName: requiredText('Patient name is required').pipe(z.string().min(2, 'Patient name is required')),
  dob: optionalText,
  ageYears: optionalAge,
  gender: z.string().default('female'),
  mobile: z.preprocess(
    (value) => String(value ?? '').replace(/\D/g, ''),
    z.string().regex(/^\d{10}$/, 'Mobile number must be 10 digits')
  ),
  address: optionalText,
  aadhaar: optionalText,
  abhaNumber: optionalText,
  uhid: optionalUhid,
  consent: z.coerce.boolean().default(false)
}).superRefine((data, ctx) => {
  const aadhaarDigits = data.aadhaar?.replace(/\D/g, '') || '';
  const abhaDigits = data.abhaNumber?.replace(/\D/g, '') || '';

  if (uhidRequired && !data.uhid) {
    ctx.addIssue({ code: 'custom', message: 'UHID is required', path: ['uhid'] });
  }

  if (!data.dob && data.ageYears === undefined) {
    ctx.addIssue({
      code: 'custom',
      message: 'Date of birth or age is required',
      path: ['dob']
    });
  }

  if (!aadhaarDigits && !abhaDigits && !data.uhid) {
    ctx.addIssue({
      code: 'custom',
      message: 'UHID, Aadhaar or ABHA is required',
      path: ['aadhaar']
    });
  }

  if (aadhaarDigits && aadhaarDigits.length !== 12) {
    ctx.addIssue({
      code: 'custom',
      message: 'Aadhaar number must be 12 digits',
      path: ['aadhaar']
    });
  }

  if (abhaDigits && abhaDigits.length !== 14) {
    ctx.addIssue({
      code: 'custom',
      message: 'ABHA number must be 14 digits',
      path: ['abhaNumber']
    });
  }
});

export const sampleSchema = z.object({
  patientId: z.string().min(1),
  collectionMode: z.enum(['PROVIDER_COLLECTED', 'SELF_SAMPLED']).default('PROVIDER_COLLECTED'),
  hisVisitId: optionalVisitId
});

// Phase 1 of the two-phase flow (brief section 3.2): the four things needed to
// label a vial and move the queue. Everything else waits.
// With a HIS UHID, Aadhaar becomes optional: HIS already knows who she is.
export const quickRegisterSchema = z.object({
  uhid: optionalUhid,
  hisVisitId: optionalVisitId,
  aadhaar: z.preprocess(
    (value) => String(value ?? '').replace(/\D/g, '') || undefined,
    z.string().regex(/^\d{12}$/, 'Aadhaar number must be 12 digits').optional()
  ),
  fullName: requiredText('Patient name is required').pipe(z.string().min(2, 'Patient name is required')),
  ageYears: z.coerce.number({ error: 'Age is required' }).int().min(15, 'Age must be 15 or more').max(120, 'Age must be 120 or less'),
  mobile: z.preprocess(
    (value) => String(value ?? '').replace(/\D/g, ''),
    z.string().regex(/^\d{10}$/, 'Mobile number must be 10 digits')
  ),
  abhaNumber: optionalText,
  collectionMode: z.enum(['PROVIDER_COLLECTED', 'SELF_SAMPLED']).default('PROVIDER_COLLECTED'),
  consent: z.coerce.boolean().default(true)
}).superRefine((data, ctx) => {
  if (uhidRequired && !data.uhid) {
    ctx.addIssue({ code: 'custom', message: 'UHID is required', path: ['uhid'] });
  }
  if (!data.uhid && !data.aadhaar) {
    ctx.addIssue({ code: 'custom', message: 'Enter her UHID or a 12-digit Aadhaar number', path: ['aadhaar'] });
  }
});

// Phase 2: filled in later, never blocking the collection desk.
export const clinicalDetailsSchema = z.object({
  clinicalIndication: optionalText,
  referringClinician: optionalText,
  previousTestHistory: optionalText
});

export const batchSchema = z.object({
  sampleIds: z.array(z.string()).min(1),
  courierName: z.string().optional().nullable()
});

export const resultSchema = z.object({
  sampleId: z.string().min(1),
  result: z.enum(['NEGATIVE', 'POSITIVE_HPV_16', 'POSITIVE_HPV_18', 'POSITIVE_OTHER_HR_HPV', 'INVALID_REPEAT_REQUIRED']),
  remarks: z.string().optional().nullable()
});

export const receiveBatchSchema = z.object({
  missingSampleIds: z.array(z.string()).default([]),
  damagedSampleIds: z.array(z.string()).default([])
});

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'must be a date in YYYY-MM-DD form');

// /api/patients/search accepted a raw request body with no schema at all.
export const patientSearchSchema = z.object({
  q: optionalText,
  // Searching never rejects a half-typed UHID; it simply finds nothing.
  uhid: z.preprocess((value) => normalizeUhid(value as string) ?? undefined, z.string().optional()),
  fullName: optionalText,
  aadhaar: optionalText,
  abhaNumber: optionalText,
  mobile: optionalText,
  dob: optionalText
});

// Integration endpoints stage arbitrary payloads, but the envelope is checked.
export const lisImportSchema = z.object({
  results: z.array(z.record(z.string(), z.unknown())).max(1000).optional(),
  source: optionalText
}).passthrough();

export const abdmLinkSchema = z.object({
  patientId: optionalText,
  abhaNumber: optionalText
}).passthrough();

export const reportQuerySchema = z.object({
  tab: z.enum(['daily', 'results', 'followup', 'turnaround']).default('daily'),
  from: isoDate.optional(),
  to: isoDate.optional(),
  month: z.string().regex(/^\d{4}-\d{2}$/, 'must be a month in YYYY-MM form').optional(),
  centerId: z.string().optional(),
  format: z.enum(['json', 'csv']).default('json')
});

export const referralUpdateSchema = z.object({
  id: z.string().min(1),
  followUpStatus: z.enum(['PENDING_CONTACT', 'CONTACTED', 'APPOINTMENT_GIVEN', 'VISITED', 'LOST_TO_FOLLOWUP', 'COMPLETED']).optional(),
  followUpDate: z.string().optional().nullable(),
  referredToCenterId: z.string().optional().nullable(),
  notes: z.string().optional().nullable()
});
