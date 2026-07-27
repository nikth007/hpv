import { NextResponse } from 'next/server';
import { ZodError } from 'zod';

// Convention #4: users are non-technical health staff. They must never see
// "Unauthorized", a Zod issue array, or a Postgres constraint name. Route
// handlers return errorResponse(error) instead of { error: error.message }.

const POSTGRES_MESSAGES: Record<string, string> = {
  '23505': 'This record already exists. Refresh the page and check before saving again.',
  '23503': 'A linked record is missing. Refresh the page and try again.',
  '23514': 'Some of the details entered are not valid. Please check and try again.',
  '22P02': 'One of the values sent was not in the expected format.',
  '23502': 'A required detail is missing. Please fill in every required field.'
};

export class AppError extends Error {
  status: number;

  constructor(message: string, status = 400) {
    super(message);
    this.name = 'AppError';
    this.status = status;
  }
}

// Use for messages that are already written for a coordinator to read.
export function fail(message: string, status = 400) {
  return NextResponse.json({ error: message }, { status });
}

// Field names in messages must be the words on the form, not the JSON keys.
const FIELD_LABELS: Record<string, string> = {
  fullName: 'Patient name',
  dob: 'Date of birth',
  ageYears: 'Age',
  mobile: 'Mobile number',
  aadhaar: 'Aadhaar number',
  abhaNumber: 'ABHA number',
  address: 'Address',
  consent: 'Consent',
  gender: 'Gender',
  patientId: 'Patient',
  sampleId: 'Sample',
  sampleIds: 'Samples',
  collectionMode: 'Collection mode',
  result: 'Result',
  remarks: 'Remarks',
  courierName: 'Courier',
  followUpStatus: 'Follow-up status',
  followUpDate: 'Follow-up date',
  username: 'Username',
  password: 'Password'
};

function fieldLabel(path: PropertyKey[]) {
  const key = path.find((part) => typeof part === 'string') as string | undefined;
  if (!key) return '';
  return FIELD_LABELS[key] || key.replace(/([A-Z])/g, ' $1').replace(/^./, (c) => c.toUpperCase());
}

function zodMessage(error: ZodError) {
  const issues = error.issues.slice(0, 3).map((issue) => {
    const label = fieldLabel(issue.path as PropertyKey[]);
    // Zod's enum message spells out every accepted constant; that is not for users.
    const detail = issue.code === 'invalid_value' || issue.code === 'invalid_type' || /expected one of/i.test(issue.message)
      ? 'is not one of the accepted options'
      : issue.message;
    if (!label) return detail;
    // "Patient name is required" reads better than "Patient name: Patient name is required".
    if (detail.toLowerCase().startsWith(label.toLowerCase())) return detail;
    return detail.startsWith('is ') ? `${label} ${detail}` : `${label}: ${detail}`;
  });
  return issues.join('. ') || 'Some of the details entered are not valid.';
}

export function describeError(error: unknown): { message: string; status: number } {
  if (error instanceof ZodError) {
    return { message: zodMessage(error), status: 400 };
  }
  if (error instanceof AppError) {
    return { message: error.message, status: error.status };
  }

  const raw = error as any;

  if (raw?.message === 'Unauthorized') {
    return { message: 'Your session has expired. Please sign in again.', status: 401 };
  }

  const code = typeof raw?.code === 'string' ? raw.code : undefined;
  if (code && POSTGRES_MESSAGES[code]) {
    return { message: POSTGRES_MESSAGES[code], status: 409 };
  }

  // Configuration problems are for the operator, not the coordinator, but they are
  // actionable and safe to show.
  if (typeof raw?.message === 'string' && raw.message.includes('DATABASE_URL')) {
    return { message: raw.message, status: 503 };
  }

  return {
    message: 'Something went wrong at our end. Please try again. If it keeps happening, tell your programme coordinator.',
    status: 500
  };
}

export function errorResponse(error: unknown, context?: string) {
  const { message, status } = describeError(error);
  // The real error stays in the server log; only the plain sentence goes to the user.
  if (status >= 500) console.error(`[${context || 'api'}]`, error);
  return NextResponse.json({ error: message }, { status });
}
