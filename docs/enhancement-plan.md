# Phase 2 — Prioritised Enhancement Plan

Derived from `docs/audit-phase1.md`. Ordered by the brief's priority bands.
Complexity: **S** ≈ one file, no schema · **M** ≈ several files or one new table ·
**L** ≈ new subsystem.

**Migration note.** This repo has no Prisma. A "schema migration" here means appending
idempotent DDL to `sql/schema.sql` (`CREATE TABLE IF NOT EXISTS`,
`ALTER TABLE ... ADD COLUMN IF NOT EXISTS`) plus a named file under `sql/migrations/`
for the record, applied by `npm run db:init`. Convention #1 (never drop a column) holds
automatically — `init-db.mjs` only adds.

---

## Priority 1 — Spoke Coordinator Core UX *(blocks daily operations)*

### 1.1 Spoke dashboard — the five live numbers *(brief §3.1)*
**Problem (F1, §3.1).** After login a spoke coordinator sees eight generic lifetime
counters and three link cards. Nothing answers "where am I today?". Registered-today,
dispatched-today and pending-dispatch are not on the screen at all.

**Change.** Role-branch `/dashboard`: for `role='spoke'` render exactly the five rows in
the brief — Registered today, Dispatched today, Pending dispatch, Results received,
Awaiting results — each a live count, each with a one-tap action. Add a
`spokeToday` block to `/api/dashboard`, computed in IST (`AT TIME ZONE 'Asia/Kolkata'`).

**Files.** `app/api/dashboard/route.ts`, `app/dashboard/page.tsx`, `lib/mock-store.ts`
(demo parity), `lib/time.ts` *(new)*. **Migration:** no. **Complexity: M**

### 1.2 Fast two-phase registration *(brief §3.2)*
**Problem (F1).** Two coupled forms sharing one state object, six asterisked fields,
then separate taps to create the sample and print the label. Not a 45-second flow.

**Change.** New Phase-1 path: Aadhaar (12-digit validated) · Name · Age · Phone, spoke
from session. One submit that **registers the patient, creates the sample and returns the
barcode in a single round trip**, landing on the printable label. Everything else moves
to an optional "Complete details" panel (Phase 2 fields, §1.3 below). Keep the existing
full form reachable for the rare complex case.

**Files.** `app/register/page.tsx`, `app/api/patients/route.ts` (accept
`createSample: true`), `lib/validators.ts` (`quickRegisterSchema`). **Migration:** no.
**Complexity: M**

### 1.3 Phase-2 clinical fields *(brief §3.2)*
**Problem.** Clinical indication, referring clinician and previous test history have **no
database backing at all**.

**Change.** Add three nullable columns to `samples` (they are per-episode, not
per-patient), surfaced in the optional panel and on the sample detail view.

**Files.** `sql/schema.sql`, `sql/migrations/001_*.sql`, `app/api/samples/route.ts`,
`app/register/page.tsx`. **Migration: yes.** **Complexity: S**

### 1.4 Scannable, thermal-printable labels *(brief §3.2, F3)*
**Problem (F3).** The bulk label sheet renders the sample ID as **text only** — no
barcode. 120 scannable labels require opening 120 pages. No thermal geometry anywhere.

**Change.** Extract the JsBarcode render into a `<SampleLabel>` component used by both
label pages; add `@page { size: 50mm 25mm }` print CSS with an A4-sheet fallback toggle.

**Files.** `components/SampleLabel.tsx` *(new)*, `app/samples/labels/page.tsx`,
`app/samples/[id]/label/page.tsx`, `app/globals.css`. **Migration:** no. **Complexity: M**

### 1.5 Manifest builder hardening *(brief §3.3, F4)*
**Problem (F4).** "Today only" defaults hide yesterday's undispatched samples; the API
silently drops ineligible IDs; the manifest is a screen print; `LIMIT 200` truncates.

**Change.** Default to **all undispatched** with a visible "N from earlier days" notice;
return `requested` vs `dispatched` counts and surface the difference; add batch barcode,
courier signature block and hub address to the manifest; raise/paginate the limit.

**Files.** `app/batches/page.tsx`, `app/api/batches/route.ts`, `app/api/samples/route.ts`.
**Migration:** no. **Complexity: M**

### 1.6 Plain-English errors + network-failure recovery *(F6, F10, conventions #4)*
**Problem (F6, F10).** `submit()` has no try/catch — a dropped connection freezes the
button on "Saving…" forever with no message. Users see `Unauthorized` and raw Postgres
constraint text.

**Change.** `lib/api-error.ts` mapping thrown errors to human sentences at the route
boundary (never leak `error.message`); `lib/fetch-json.ts` client helper with try/catch,
timeout, and an offline-aware message; apply to all six pages. 401 → "Your session
expired. Please sign in again." with a re-login link that preserves the form.

**Files.** `lib/api-error.ts` *(new)*, `lib/fetch-json.ts` *(new)*, every
`app/api/*/route.ts`, all six client pages. **Migration:** no. **Complexity: M**

### 1.7 Phone layout *(F9)*
**Problem (F9).** Nav stacks above content on every phone page; `min-width: 680px` forces
horizontal scrolling on every table, including the batch-select checkbox column.

**Change.** Collapsible nav (hamburger) below 960px; card-list rendering instead of
tables under 720px for the three operational lists (samples, batch builder, referrals);
44 px minimum touch targets; sticky primary action bar.

**Files.** `components/AppShell.tsx`, `app/globals.css`, three list pages.
**Migration:** no. **Complexity: M**

---

## Priority 2 — Hub Lab Workflow *(affects result turnaround)*

### 2.1 Hub receipt: transactional, discrepancy-first *(brief §3.4)*
**Problem.** `receive` issues 2 UPDATEs per sample in a loop with **no transaction**;
missing samples keep `status='DISPATCHED'` forever and are never followed up.

**Change.** Single set-based UPDATE per outcome bucket wrapped in a transaction; add a
terminal `LOST_IN_TRANSIT` status for missing samples; persist `receive_notes`; add a
discrepancy list the hub must acknowledge.

**Files.** `app/api/batches/[id]/receive/route.ts`, `app/hub/page.tsx`, `sql/schema.sql`
(status CHECK), `lib/types.ts`. **Migration: yes** (CHECK constraint replacement — additive
only, no column dropped). **Complexity: M**

### 2.2 Lab worklist ordered oldest-first + `IN_PROCESS` made real *(brief §3.5)*
**Problem.** `/lab` sorts by `created_at DESC` (newest first — backwards for turnaround)
and `IN_PROCESS` is a dead state no code ever writes.

**Change.** Sort pending by `received_at` ascending with a days-waiting column; add a
"Start processing" action that sets `IN_PROCESS`; keep result entry one-sample-per-screen.

**Files.** `app/api/samples/route.ts`, `app/lab/page.tsx`, `app/api/lab/results/route.ts`.
**Migration:** no. **Complexity: S**

### 2.3 Result-ready signal back to the spoke *(brief §3.5)*
**Problem.** Nothing propagates a result to the spoke. `outbox_events` is written and
never read.

**Change.** `samples.result_seen_at` (nullable); dashboard tile "Results received" counts
unseen; opening the results list marks them seen. Minimum viable notification without
adding SMS infrastructure.

**Files.** `sql/schema.sql`, `sql/migrations/`, `app/api/dashboard/route.ts`,
`app/api/lab/results/route.ts`, `app/dashboard/page.tsx`. **Migration: yes.**
**Complexity: S**

---

## Priority 3 — Programme Reporting *(affects oversight and grant reporting)*

### 3.1 `/reports` rebuilt as four tabs, restricted to admin + hub *(brief §3.6)*
**Problem.** Five of six required reports do not exist; the page is visible to all four
roles; CSV export is truncated by `LIMIT 200`.

**Change.** New `/api/reports` route with four server-computed report modes, and a tabbed
`/reports` page:

- **Tab 1 Daily Operations** — date range (default 7 days), rows *Spoke × Registered /
  Dispatched / Received / Resulted / Pending*, CSV.
- **Tab 2 Results Summary** — month picker, per spoke *Screened / Positive / Negative /
  Inadequate / Positivity %*, programme total row, CSV.
- **Tab 3 Follow-up Tracker** — all positives with *Patient / Sample / Spoke / Result date
  / Referral status / Days since result*, inline status update, **amber highlight when
  >14 days with no referral action**.
- **Tab 4 Turnaround** — mean days collection→dispatch, dispatch→receipt, receipt→result,
  per spoke per month; flag any sample >7 days end to end.

Server-side CSV so exports are complete, not screen-limited. Role guard on both the page
and the API.

**Files.** `app/api/reports/route.ts` *(new)*, `app/reports/page.tsx`,
`components/AppShell.tsx` (nav roles), `lib/reports.ts` *(new)*. **Migration:** no —
every timestamp needed already exists. **Complexity: L**

### 3.2 Result search by phone and patient code *(F7)*
**Problem.** Result search covers sample ID, name and centre — **not mobile**, so a phone
enquiry cannot be answered.

**Change.** Extend the `q` predicate to `p.mobile` and `p.patient_code`.

**Files.** `app/api/lab/results/route.ts`. **Migration:** no. **Complexity: S**

---

## Priority 4 — System Integrity

### 4.1 Sample ID format + collision-free sequences *(brief §4.2, F2)*
**Problem (F2).** `COUNT(*)`-derived sequence races between concurrent coordinators and
seq-scans `samples` on every registration; random patient codes collide ≈ once per 50
spoke-days and surface a raw Postgres error; the format does not match the brief and
three generators disagree.

**Change.** `sample_sequences(center_id, seq_date, next_value)` with an atomic
`INSERT … ON CONFLICT DO UPDATE … RETURNING` allocation — race-free and O(1). Adopt the
brief's format `HPV-[SPOKE_CODE]-[YYYYMMDD]-[NNNN]` with a new `centers.short_code`
(`STN`, `KMC`, `KGH`, `PHC`) so labels stay short. Same allocator for patient and batch
codes. Delete the two dead generators. **Existing sample IDs are left untouched** — the
column stays free-text; only new IDs use the new format.

**Files.** `sql/schema.sql`, `sql/migrations/`, `lib/ids.ts`, `app/api/samples/route.ts`,
`app/api/patients/route.ts`, `app/api/batches/route.ts`, `scripts/seed-demo.mjs`.
**Migration: yes.** **Complexity: M**

### 4.2 Sample status audit trail *(brief §4.3 — "non-negotiable")*
**Problem.** No per-sample from/to status record exists. Dispatch writes one batch-level
audit row for N samples; demo mode writes nothing at all.

**Change.** `sample_status_log(sample_id, from_status, to_status, performed_by_user_id,
performed_at, notes)` written by a single `recordStatusChange()` helper called from every
transition (collect, dispatch, receive, in-process, report). Enforce immutability with a
`REVOKE UPDATE, DELETE` grant and no update path in code. Surface as a per-sample
timeline.

**Files.** `sql/schema.sql`, `sql/migrations/`, `lib/audit.ts`, all four mutating routes,
`app/samples/[id]` timeline *(new)*. **Migration: yes.** **Complexity: M**

### 4.3 Duplicate Aadhaar rules to spec *(brief §4.1, F5)*
**Problem (F5).** Every match is a hard block, including across spokes and across years;
the unique index makes cross-spoke re-registration physically impossible; the 409 leaks
another centre's patient to a spoke user.

**Change.** Implement the brief's two-tier rule — same spoke within 30 days → **block**,
showing the previous **sample ID and date**; different spoke → **warn and allow**, writing
an `external_patient_links`-style link between the records. Requires replacing the global
partial unique index with a non-unique index plus application-level logic. Redact
other-centre patient details in the warning (show centre name and date only).

**Files.** `sql/schema.sql`, `sql/migrations/`, `app/api/patients/route.ts`,
`app/register/page.tsx`. **Migration: yes.** **Complexity: M**

### 4.4 Server-side validation on every route *(brief §4.4)*
**Problem.** `/api/patients/search` and all three integration routes parse **raw request
bodies with no schema**; GET query parameters are unvalidated everywhere.

**Change.** Zod schemas for every remaining route including query strings; a shared
`parseBody`/`parseQuery` helper returning field-level plain-English messages.

**Files.** `lib/validators.ts`, `lib/api-error.ts`, all `app/api/*` routes.
**Migration:** no. **Complexity: S**

### 4.5 Close the two open endpoints
**Problem.** `/api/integrations/lis/webhook` is **unauthenticated and writes to the
database**; `/api/health` publishes the live patient count publicly.

**Change.** Shared-secret header verification on the webhook (env `LIS_WEBHOOK_SECRET`),
reject unsigned in production; drop the patient count from the unauthenticated health
response.

**Files.** `app/api/integrations/lis/webhook/route.ts`, `app/api/health/route.ts`,
`.env.example`, `README.md`. **Migration:** no. **Complexity: S**

### 4.6 Transactions on multi-write paths
**Problem.** Batch creation and receipt are multi-statement with no transaction; a partial
failure desynchronises `sample_count` from the link rows.

**Change.** Wrap in explicit transactions (Neon HTTP driver supports batched
transactions via `neon.transaction()`); set-based statements instead of per-row loops.

**Files.** `lib/db.ts`, `app/api/batches/route.ts`, `app/api/batches/[id]/receive/route.ts`.
**Migration:** no. **Complexity: M**

### 4.7 IST everywhere *(convention #2)*
**Problem.** Timestamps display in the **viewer's** locale; "today" is computed in UTC in
both SQL and server-side JS, so the day rolls at 05:30 IST.

**Change.** `lib/time.ts` with `formatIST()` / `istDayBounds()`; all `date(x) =
current_date` predicates become `AT TIME ZONE 'Asia/Kolkata'`; all display sites use the
helper.

**Files.** `lib/time.ts` *(new)*, every route with a date predicate, every page rendering
a timestamp. **Migration:** no. **Complexity: M**

---

## Priority 5 — Future-readiness

### 5.1 ABHA readiness *(brief §5.1)* — **largely already satisfied**
`patient_identifiers.abha_hash` + masked `abha_number` exist, the registration form has an
optional ABHA field, 14-digit format validation is in `patientSchema`, and the programme
functions without it. Remaining: document the masked-storage decision as the deliberate
alternative to a plaintext `abhaId`, and add the ABHA field to the fast-registration
optional panel. **Files.** `docs/architecture.md`, `app/register/page.tsx`.
**Migration:** no. **Complexity: S**

### 5.2 Bulk import with preview *(brief §5.2, F12)*
**Problem (F12).** Import accepts 1000 rows and does ~4000 sequential round trips in one
request — it will time out — with **no preview** and no transaction.

**Change.** Split into `POST /api/patients/import/preview` (validate + duplicate-check
only, no writes, returns per-row status) and a chunked commit (100 rows per request) with
set-based inserts and a progress bar. Preview table highlights duplicates and validation
errors before anything is written.

**Files.** `app/api/patients/import/route.ts`, `app/api/patients/import/preview/route.ts`
*(new)*, `app/register/page.tsx`. **Migration:** no. **Complexity: L**

### 5.3 Offline PWA *(brief §5.3, F6)*
**Change.** Web app manifest + service worker; IndexedDB queue for Phase-1 registrations;
"Offline — data will sync when connected" banner; background sync on reconnect with
server-side idempotency keys to prevent double-registration. Depends on 1.2 and 4.1
(client-allocatable IDs).

**Files.** `public/manifest.json`, `public/sw.js`, `lib/offline-queue.ts`,
`components/OfflineBanner.tsx`, `app/register/page.tsx`, `app/api/patients/route.ts`
(idempotency key). **Migration: yes** (idempotency key column). **Complexity: L**

### 5.4 Outbox drain worker
**Problem.** `outbox_events` accumulates `pending` rows forever with no consumer.

**Change.** Authenticated `POST /api/integrations/outbox/drain` invoked by a Vercel cron,
marking rows `sent`/`failed` with retry counts. **Files.** new route, `vercel.json`.
**Migration: yes** (retry columns). **Complexity: M**

### 5.5 User management + forced password change
**Problem.** `/admin` is a static hardcoded page (also violating convention #6 — it
hardcodes centre names). No way to add or deactivate a coordinator without SQL; demo
passwords cannot be changed in-app.

**Change.** Make `/admin` read `centers` and `users` from the database; add user CRUD and
a forced password change on first login (`users.must_change_password`).

**Files.** `app/admin/page.tsx`, `app/api/admin/users/route.ts` *(new)*, `sql/schema.sql`.
**Migration: yes.** **Complexity: M**

---

## Implementation order

One feature, one commit, one summary — schema changes never bundled with unrelated
component work.

| # | Item | Migration | Cx |
|---|---|---|---|
| 1 | 1.1 Spoke dashboard | no | M |
| 2 | 1.6 Plain-English errors + network recovery | no | M |
| 3 | 4.1 Sample ID format + sequence table | **yes** | M |
| 4 | 1.2 Fast two-phase registration | no | M |
| 5 | 1.3 Phase-2 clinical fields | **yes** | S |
| 6 | 1.4 Scannable thermal labels | no | M |
| 7 | 1.5 Manifest builder hardening | no | M |
| 8 | 2.1 Hub receipt transactional | **yes** | M |
| 9 | 2.2 Lab worklist oldest-first | no | S |
| 10 | 2.3 Result-ready signal | **yes** | S |
| 11 | 3.1 `/reports` four tabs | no | L |
| 12 | 3.2 Result search by phone | no | S |
| 13 | 4.2 Sample status audit trail | **yes** | M |
| 14 | 4.3 Duplicate Aadhaar rules | **yes** | M |
| 15 | 4.4 Validation on every route | no | S |
| 16 | 4.5 Close open endpoints | no | S |
| 17 | 4.6 Transactions | no | M |
| 18 | 4.7 IST everywhere | no | M |
| 19 | 5.1 ABHA readiness doc | no | S |
| 20 | 5.2 Bulk import preview | no | L |
| 21 | 5.5 User management | **yes** | M |
| 22 | 5.4 Outbox drain | **yes** | M |
| 23 | 5.3 Offline PWA | **yes** | L |

1.1 leads because it is the screen the coordinator opens first and it validates the IST
helper. 1.6 comes second because every later feature inherits its error contract. 4.1 is
pulled forward out of Priority 4 because 1.2 (fast registration) and 5.3 (offline) both
depend on race-free ID allocation.
