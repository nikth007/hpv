# Architecture

## Runtime

- Frontend and backend: Next.js App Router
- UI: React, TypeScript, Tailwind CSS
- Hosting: Vercel
- Database: Neon Postgres
- Data access: server-side SQL via `@neondatabase/serverless`
- Auth: signed HTTP-only session cookie for the MVP

## Data Model

Core tables:

- `centers` (incl. `short_code`, the barcode segment)
- `users`
- `patients`
- `patient_identifiers`
- `patient_links` - links the same person's records across centres
- `samples` (incl. nullable Phase-2 clinical fields)
- `dispatch_batches`
- `dispatch_batch_samples`
- `lab_results`
- `referrals`
- `audit_logs`
- `sample_status_log` - immutable per-sample status transitions
- `id_sequences` - daily per-centre counters for sample/patient/batch IDs
- `external_patient_links`
- `outbox_events`

Schema changes are applied by `npm run db:init`, which runs `sql/schema.sql`
and then every file in `sql/migrations/` in name order. All DDL is idempotent
(`IF NOT EXISTS`, `ON CONFLICT DO NOTHING`), so re-running is safe, and no
migration drops a column.

## Identifiers

All IDs follow one format, with the sequence resetting daily per centre:

```
HPV-[SHORT_CODE]-[YYYYMMDD]-[NNNN]     sample barcode
PT-[SHORT_CODE]-[YYYYMMDD]-[NNNN]      patient code
BATCH-[SHORT_CODE]-[YYYYMMDD]-[NNNN]   dispatch batch
```

Sequence values come from `id_sequences` via a single
`INSERT ... ON CONFLICT DO UPDATE ... RETURNING`, which is race-free. Never
derive a sequence from `COUNT(*)`.

## Duplicate policy

Identifier hashes are indexed but **not** unique. The rule lives in
`lib/duplicates.ts`:

- same centre, last sample within 30 days: block, quoting the previous sample
  ID and date;
- same centre, longer ago: a later screening round, so reuse the patient
  record and add a new sample;
- different centre: allow, and write a two-way `patient_links` row.

## Time

Timestamps are stored in UTC (`TIMESTAMPTZ`) and displayed in IST. Day
boundaries for "today" counts and report grouping use
`AT TIME ZONE 'Asia/Kolkata'` so the day rolls at local midnight, not 05:30
IST. Helpers are in `lib/time.ts`.

## Identity Matching

1. Aadhaar exact match through HMAC using `IDENTIFIER_PEPPER`.
2. ABHA exact match through HMAC using `IDENTIFIER_PEPPER`.
3. Mobile + name + DOB as a soft duplicate warning.
4. HIS UHID first: `patients.uhid` (unique per centre) matches before Aadhaar and ABHA. Aadhaar or ABHA recorded against a different UHID is blocked.

The app never stores full Aadhaar. ABHA is stored as a masked display value plus hash.

## Roles

- `admin`: full operational access.
- `hub`: hub receipt, monitoring, and referrals.
- `lab`: received samples pending result and result entry.
- `spoke`: own-center patient registration, sample collection, and dispatch batches.

## Interoperability Hooks

- `patients.uhid` holds the NHM HIS UHID and `samples.his_visit_id` the HIS encounter. `GET /api/patients/uhid` checks local records and the HIS patient lookup (`lib/his.ts`).
- `external_patient_links` can store LIS IDs or other program IDs.
- `outbox_events` queues events (result and referral events carry UHID and visit ID, addressed to `his`) such as `SAMPLE_COLLECTED`, `BATCH_DISPATCHED`, `BATCH_RECEIVED`, `RESULT_REPORTED`, and `POSITIVE_REFERRAL_CREATED`.
- `/api/integrations/lis/import` stages future LIS imports.
- `/api/integrations/lis/webhook` stages future LIS or lab machine push payloads.
- `/api/integrations/abdm` stages future ABDM/ABHA consent-link activity.
- `/api/integrations/lis/webhook` requires an HMAC-SHA256 signature over the
  raw body in `x-lis-signature`, keyed with `LIS_WEBHOOK_SECRET`. It stays
  closed while that variable is unset.
