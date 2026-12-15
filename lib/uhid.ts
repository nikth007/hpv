// NHM HIS Unique Health ID. Every woman screened already has one in HIS, so it
// is the first key the module matches on (before ABHA, Aadhaar or phone).
//
// The exact HIS format is set by NHM. Until it is confirmed the module accepts
// 4-30 letters, digits, '-' or '/', stored upper-case with spaces removed, so
// "tn 1234-5678" and "TN1234-5678" are the same UHID. Tighten UHID_PATTERN
// once the HIS format is known.
export const UHID_PATTERN = /^[A-Z0-9][A-Z0-9/-]{3,29}$/;

// When true, registration refuses a woman without a UHID. Off by default so
// the prototype still works for camps where HIS is not reachable.
export const uhidRequired = process.env.NEXT_PUBLIC_REQUIRE_UHID === 'true';

export function normalizeUhid(value?: string | null): string | null {
  const cleaned = String(value ?? '').toUpperCase().replace(/\s+/g, '');
  return cleaned || null;
}

export function isValidUhid(value?: string | null) {
  const uhid = normalizeUhid(value);
  return Boolean(uhid && UHID_PATTERN.test(uhid));
}
