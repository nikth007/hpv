# Phase 1 — Codebase Audit

HPV Screening Digital Backbone · audit performed against `main` @ `claude/follow-prompt-doc-igxi5l`.

Benchmark for this audit: Ni-Kshay (NTEP). The question asked of every screen is
*"can a spoke coordinator complete this in under 60 seconds, on a phone, with one hand,
while managing a queue of patients?"*

---

## 0. Stack reality vs. brief

The brief assumes **Prisma ORM** with `prisma/schema.prisma` and `prisma migrate dev`.
That is not what is in the repository. The actual data layer is:

| Brief assumes | Repository actually uses |
|---|---|
| `prisma/schema.prisma` | `sql/schema.sql` — hand-written DDL, idempotent (`CREATE TABLE IF NOT EXISTS`) |
| `prisma migrate dev` | `npm run db:init` → `scripts/init-db.mjs` splits `schema.sql` on `;` and executes each statement |
| Prisma Client | `@neondatabase/serverless` `neon()` + `query(text, params)` in `lib/db.ts` |
| Prisma migration files | none — schema is re-applied idempotently, no version table, no down migrations |

There are also **six role names in the brief** (`stanley`, `kmc`, `kgh`, `phc` as roles).
In the database these are **usernames, not roles**. The role enum is four values —
`admin`, `hub`, `lab`, `spoke` — and spoke identity comes from `users.center_id`.
This is the better design and already satisfies convention #6 (spokes are database
records); no code change is needed to add a new spoke, only a `centers` insert plus a
`users` insert.

**Consequence for later phases:** "schema migration" in this codebase means *appending
idempotent DDL to `sql/schema.sql`* (`ALTER TABLE ... ADD COLUMN IF NOT EXISTS`,
`CREATE TABLE IF NOT EXISTS`). Convention #1 (never drop a column) is naturally
satisfied because `init-db.mjs` only ever adds. Convention #5 (a migration file per new
table) needs a small mechanism that does not exist yet — see the plan.

---

## 1.1 Repository inventory

### Pages (`/app`)

There is **no `middleware.ts`**. Route protection is entirely client-side: `AppShell`
fetches `/api/auth/me` and calls `router.replace('/login')` when there is no user. The
`roles` array on each nav item only controls **menu visibility** — every page is
reachable by typing its URL under any authenticated role.

| Route | File | Nav roles | Purpose | Real guard |
|---|---|---|---|---|
| `/` | `app/page.tsx` | — | redirect → `/dashboard` | none |
| `/login` | `app/login/page.tsx` | public | login form, demo-user shortcut buttons | none (public) |
| `/dashboard` | `app/dashboard/page.tsx` | all | 8 stat cards, recent samples, batches, per-center totals, 7-day trend | client redirect only |
| `/register` | `app/register/page.tsx` | admin, hub, spoke | search-first patient lookup + full registration form + CSV/XLSX bulk upload | API-level on write |
| `/samples` | `app/samples/page.tsx` | all | create sample for a chosen patient, list/filter samples, select for labels | API-level on write |
| `/samples/labels` | `app/samples/labels/page.tsx` | all | bulk label sheet for `?ids=` or today's COLLECTED | none |
| `/samples/[id]/label` | `app/samples/[id]/label/page.tsx` | all | single label, CODE128 SVG via JsBarcode | none |
| `/batches` | `app/batches/page.tsx` | admin, hub, spoke | select COLLECTED samples → dispatch batch; printable manifest | API-level on write |
| `/hub` | `app/hub/page.tsx` | admin, hub | open a DISPATCHED batch, scan/tick samples, mark missing/damaged, confirm receipt | API-level on write |
| `/lab` | `app/lab/page.tsx` | admin, lab | pending-result list, result entry form, recent results | API-level on write |
| `/referrals` | `app/referrals/page.tsx` | admin, hub, spoke | positive-patient worklist, inline follow-up status/date/notes, CSV export | API-level on write |
| `/reports` | `app/reports/page.tsx` | **all four roles** | 4 stat cards, lab-results table + filter + CSV, referral queue + CSV | none |
| `/admin` | `app/admin/page.tsx` | admin | **static** center list, seeded-user list, deployment checklist | none |
| `/journey` | `app/journey/page.tsx` | — | static workflow explainer; **orphan — not in nav, unreachable from UI** | none |

Brief §3.6 wants `/reports` restricted to `admin` and `hub`. It is currently offered to
`spoke` and `lab` as well.

### Components (`/components`)

| Component | Purpose |
|---|---|
| `AppShell.tsx` | Sidebar shell, nav filtered by role, session fetch + login redirect, logout button |
| `PageHeader.tsx` | Kicker / title / subtitle / right-slot header used on every page |
| `StatCard.tsx` | Single number + label + optional tone line |

Three components total. Every page hand-rolls its own tables, forms, toasts, filter bars
and CSV export. There is no shared table, no shared fetch/error handling, no toast
system, no loading skeleton, and no empty-state component.

### Library (`/lib`)

| File | Purpose | Notes |
|---|---|---|
| `db.ts` | Neon client, `query()`, `isUuid()`, demo-mode + config-error flags | Demo mode when `NEXT_PUBLIC_DEMO_MODE=true` **or** (not on Vercel and no `DATABASE_URL`) |
| `auth.ts` | `login`, `setSession`, `clearSession`, `currentUser`, `requireUser`, `roleCan`, `roleLabel`, `centerScopeWhere` | `centerScopeWhere` is **dead code** — no caller; every route re-implements scoping inline |
| `crypto.ts` | HMAC identifier hashing, Aadhaar/ABHA normalise + mask, scrypt password hash/verify, signed-payload session token | Sound. `timingSafeEqual` guarded by length pre-check |
| `ids.ts` | `todayCode`, `randomSuffix`, `patientCode`, `sampleBarcode`, `batchCode` | `sampleBarcode()` is **dead code** — the real generator lives inline in `app/api/samples/route.ts` |
| `types.ts` | Shared TS types for role, statuses, entities | No runtime effect |
| `validators.ts` | Zod schemas: login, patient, sample, batch, result, receiveBatch, referralUpdate | No schema for `/api/patients/search` or any integration route |
| `audit.ts` | `auditLog()` and `outboxEvent()` inserts | **Both silently no-op when `isDatabaseEnabled` is false** |
| `mock-store.ts` | Full in-memory implementation of every entity for demo mode | Hardcodes the five demo centers and seven demo users |

### API routes (`/app/api`)

Legend — **Guard**: `U` = `requireUser()` only, `R:x` = `roleCan(user,'x')`, `—` = none.

| Endpoint | Method | Guard | Roles allowed | DB operations | Zod | Error handling |
|---|---|---|---|---|---|---|
| `/api/auth/login` | POST | — | public | SELECT `users`+`centers`; INSERT `audit_logs` | ✅ `loginSchema` | Zod message string returned raw |
| `/api/auth/logout` | POST | — | any | INSERT `audit_logs` | n/a | none needed |
| `/api/auth/me` | GET | — | any | none (cookie only) | n/a | none |
| `/api/dashboard` | GET | U | all | 6 read queries; spoke scoped by `center_id` | n/a | raw `error.message` |
| `/api/patients` | POST | R:register | admin, hub, spoke | dup SELECT; INSERT `patients`; INSERT `patient_identifiers`; SELECT; `audit_logs` | ✅ `patientSchema` | raw `error.message` |
| `/api/patients` | GET | U | **all incl. lab** | SELECT `patients` (spoke scoped) | ✗ (`q` unvalidated) | raw |
| `/api/patients/search` | POST | U | **all incl. lab** | SELECT `patients` (spoke scoped **unless** Aadhaar/ABHA supplied); `audit_logs` | ✗ **none — raw body** | raw |
| `/api/patients/import` | POST | R:register | admin, hub, spoke | per row: dup SELECT + 2 INSERTs + `audit_logs`; up to **1000 rows** | ✅ per row | per-row errors collected |
| `/api/samples` | POST | R:collect | admin, hub, spoke | SELECT patient; COUNT for sequence; INSERT (retry ×25); SELECT; `audit_logs`; `outbox_events` | ✅ `sampleSchema` | raw |
| `/api/samples` | GET | U | **all incl. lab** | SELECT `samples` (spoke scoped), `LIMIT 200` | ✗ (params unvalidated) | raw |
| `/api/batches` | POST | R:batch | admin, hub, spoke | SELECT hub; SELECT eligible; INSERT batch; **N× INSERT** links; UPDATE samples; SELECT; audit; outbox | ✅ `batchSchema` | raw |
| `/api/batches` | GET | U | **all incl. lab** | SELECT batches + aggregated samples, `LIMIT 100` | ✗ | raw |
| `/api/batches/[id]/receive` | POST | R:receive | admin, hub | SELECT batch; SELECT links; **2 UPDATEs per sample**; UPDATE batch; audit; outbox | ✅ `receiveBatchSchema` | raw |
| `/api/lab/results` | POST | R:result | admin, lab | SELECT sample; UPSERT `lab_results`; UPDATE sample; conditional INSERT `referrals`; audit ×2; outbox ×2 | ✅ `resultSchema` | raw |
| `/api/lab/results` | GET | U | all (spoke scoped) | SELECT joined results, `LIMIT 200` | ✗ | raw |
| `/api/referrals` | GET | U | all (spoke scoped) | SELECT joined referrals, `LIMIT 200` | ✗ | raw |
| `/api/referrals` | PATCH | inline | admin, hub, spoke | SELECT ownership; UPDATE; SELECT; audit | ✅ `referralUpdateSchema` | raw |
| `/api/health` | GET | **—** | **public** | `SELECT count(*) FROM patients` | n/a | uncaught → 500 stack |
| `/api/integrations/lis/import` | POST | R:result | admin, lab | INSERT `outbox_events`; audit | ✗ | raw |
| `/api/integrations/lis/webhook` | POST | **—** | **public** | INSERT `outbox_events` | ✗ | uncaught |
| `/api/integrations/abdm` | POST | inline | admin, hub | INSERT `outbox_events`; audit | ✗ | raw |

**Security findings from the table**

1. `/api/integrations/lis/webhook` is **unauthenticated and writes to the database** with
   an arbitrary JSON body. Any internet caller can fill `outbox_events`. The file
   comments acknowledge signature verification is missing; it should not be deployed
   open.
2. `/api/health` is **unauthenticated and returns the live patient count** — a
   programme-size disclosure on a public URL.
3. GET endpoints have **no role guard at all**. A `lab` user can read the full patient
   register via `GET /api/patients` and every batch via `GET /api/batches`. Spoke
   scoping is applied, but `lab`/`hub`/`admin` are all treated as "see everything".
4. `/api/patients/search` **deliberately ignores centre scoping when Aadhaar or ABHA is
   supplied** (`lib/auth` comment and route code agree this is for cross-spoke matching),
   and returns full name, mobile, patient code and centre of a patient belonging to
   another spoke. Same leak in the `409` body of `POST /api/patients`. This is a
   defensible programme decision but it is currently undocumented and unconsented.

---

## 1.2 Data model analysis

### Tables

`centers`, `users`, `patients`, `patient_identifiers`, `samples`, `dispatch_batches`,
`dispatch_batch_samples`, `lab_results`, `referrals`, `audit_logs`,
`external_patient_links`, `outbox_events`.

### 1. Patient registration flow

- `patients`: `patient_code`, `full_name`, `dob`, `age_years`, `gender` (default
  `female`), `mobile`, `address`, `center_id`, `consent`, `created_by`, timestamps.
- `patient_identifiers` (1:1, `UNIQUE(patient_id)`): `aadhaar_hash`, `aadhaar_last4`,
  `abha_hash`, `abha_number` (masked display string, e.g. `XX-XXXX-XXXX-1234`).
- **Full Aadhaar is never stored.** `hashIdentifier()` HMAC-SHA256s the normalised digits
  with `IDENTIFIER_PEPPER`. Only the last four digits are kept in clear. This is correct
  and should not be weakened.
- Partial unique indexes on `aadhaar_hash` and `abha_hash` make an identifier **globally
  unique across the whole programme**.
- ID generation: `patientCode()` = `PT-{CENTER_CODE}-{YYMMDD}-{4 random base36}`.
  **Random, not sequential** (see failure point F2).

### 2. Sample lifecycle states

`samples.status` CHECK constraint allows six values:

```
COLLECTED → DISPATCHED → RECEIVED_AT_HUB → IN_PROCESS → REPORTED
                                                      ↘ REFERRED
```

Orthogonal axis: `condition_status ∈ {OK, MISSING, DAMAGED}`.

Who writes what:

| Transition | Written by |
|---|---|
| → `COLLECTED` | `POST /api/samples` (column default) |
| `COLLECTED` → `DISPATCHED` | `POST /api/batches` |
| `DISPATCHED` → `RECEIVED_AT_HUB` | `POST /api/batches/[id]/receive` |
| → `IN_PROCESS` | **nobody — dead state** |
| → `REPORTED` | `POST /api/lab/results`, negative/invalid results |
| → `REFERRED` | `POST /api/lab/results`, positive results |

Problems:

- **`IN_PROCESS` is never set.** Every query that means "at hub" has to write
  `status IN ('RECEIVED_AT_HUB','IN_PROCESS')` defensively. There is no "PCR running"
  state a hub can actually use.
- **`REFERRED` overloads two facts.** A positive sample never reaches `REPORTED`, so
  "how many samples have a result?" is `status IN ('REPORTED','REFERRED')` — or a join
  to `lab_results`, which is what `/api/dashboard` does. Two sources of truth.
- **Missing samples are stranded.** `receive` sets `condition_status='MISSING'` but
  leaves `status='DISPATCHED'` forever. Those samples sit in the "in transit" count
  permanently and the batch closes without them. There is no `LOST_IN_TRANSIT` /
  `REJECTED` terminal state.
- **`dispatch_batches.status` never reaches `CLOSED`.** The enum allows it; no code
  writes it.

### 3. Spoke → Hub transit chain

`dispatch_batches` (`batch_id`, `source_center_id`, `hub_center_id`, `status`,
`sample_count`, `courier_name`, `dispatched_by`/`_at`, `received_by`/`_at`) ×
`dispatch_batch_samples` (composite PK, `receive_status ∈ PENDING|RECEIVED|MISSING|DAMAGED`,
`receive_notes`).

- Batch ID: `BATCH-{CENTER_CODE}-{YYMMDD}-{4 random}`.
- Hub is resolved as *the oldest active centre with `center_type='hub'`* — fine for one
  hub, silently wrong the day a second hub exists.
- **No transaction anywhere in the chain.** `POST /api/batches` does
  `INSERT batch` → loop `INSERT link` → `UPDATE samples`; a failure midway leaves a batch
  whose `sample_count` disagrees with its link rows and samples marked DISPATCHED with no
  batch. `receive` issues two UPDATEs per sample in a loop with the same exposure.
- `receive_notes` exists in the schema and is never written or read.

### 4. Result recording

`lab_results` — `UNIQUE(sample_id)`, `result ∈ {NEGATIVE, POSITIVE_HPV_16,
POSITIVE_HPV_18, POSITIVE_OTHER_HR_HPV, INVALID_REPEAT_REQUIRED}`, `remarks`,
`reported_by`, `reported_at`. Upserted, so a re-report overwrites in place.

**Genotype is encoded inside the result enum** rather than as a separate column. That
satisfies the brief's information requirement (16 / 18 / other high-risk) with one fewer
column, and the follow-up query `result LIKE 'POSITIVE%'` is used consistently — but it
means a positivity report cannot distinguish "positive, genotype not determined".

**Propagation back to the spoke: none.** There is no notification, no flag, no
`result_seen_at`, no unread counter. `POST /api/lab/results` writes an `outbox_events`
row that nothing consumes. A spoke coordinator only learns a result exists by opening
`/reports` or `/samples` and looking. Brief §3.5 requires at minimum a dashboard flag.

Positive results auto-create a `referrals` row (`follow_up_status='PENDING_CONTACT'`,
referred to the hub centre) — this part works and is audited.

### 5. Missing entities — UI without DB, or DB without UI

| Gap | Detail |
|---|---|
| **Sample status history** | `audit_logs` is generic (`action`, `entity_type`, `entity_id`, `metadata`). There is **no per-sample `from_status`/`to_status` row**. Dispatch writes one batch-level audit row for N samples; receipt writes one. Brief §4.3 requires a dedicated, non-editable audit trail keyed on sample with from/to status — it does not exist. |
| **Clinical / Phase-2 fields** | No `clinical_indication`, no `referring_clinician`, no `previous_test_history` columns anywhere. Brief §3.2 Phase 2 has no database backing at all. |
| **`condition_notes` / `receive_notes`** | Both columns exist; neither is ever written or displayed. The hub can mark a sample damaged but cannot say why. |
| **`external_patient_links`** | Table exists, indexed, documented in `docs/architecture.md`. **Zero reads, zero writes** anywhere in the codebase. |
| **`outbox_events`** | Written by 6 call sites, **consumed by nothing**. No worker, no cron, no drain endpoint. Rows accumulate at `status='pending'` forever. |
| **User management** | `users` table supports full CRUD; `/admin` is a static hardcoded page. No way to add a coordinator, deactivate a leaver, or change a password without SQL. |
| **Sequence counter** | No per-spoke, per-day sequence table. Sample numbering is derived from `COUNT(*)` at request time (see F2). |
| **Referral outcome vocabulary** | DB has six follow-up states; the brief asks for Referred / Attended referral / Lost to follow-up. These map cleanly (`PENDING_CONTACT`+`CONTACTED`+`APPOINTMENT_GIVEN` → Referred, `VISITED`+`COMPLETED` → Attended, `LOST_TO_FOLLOWUP` → Lost) — no schema change needed, only a report-side mapping. |
| **Demo-mode audit hole** | `auditLog()` and `outboxEvent()` return early when the database is off. Every demo-mode action is unaudited. |

---

## 1.3 Predicted failure points at 120 samples/day/spoke

A day at Stanley: ~120 registrations, two dispatch batches (~40 and ~80), end-of-day
reconciliation. Findings ordered by operational severity.

### F1 — Registration is not a queue-speed flow *(blocks daily operations)*

`/register` presents **two full forms side by side** — a five-field "Search first" card
and an eight-field "New registration" card — plus a bulk-upload card. Both cards bind to
**the same `form` state object**, so typing an Aadhaar into the search box also fills the
registration box (and vice versa). On a phone at 960px these stack into one very long
scroll.

The registration form marks **five fields required**: Aadhaar, ABHA, Mobile, DOB, Name,
plus "Age if DOB unavailable" — also marked with a required asterisk. The server rule is
looser than the labels (Aadhaar **or** ABHA; DOB **or** age), so the UI over-asks.

Registering a patient does **not** create a sample. The coordinator must then click
"Collect sample", then click "Print label" — and the newly-registered patient only
appears as a clickable card if the save succeeded. Best case is 3 taps and two page
regions after an 8-field form; the brief's target is a 45-second, 5-field Phase 1.

At 120 patients that is 120 × (8 fields + 3 taps). This is the single biggest throughput
problem.

### F2 — ID generation races and collides *(data integrity, silent)*

**Sample IDs.** `app/api/samples/route.ts` computes the sequence as:

```sql
SELECT count(*) FROM samples WHERE center_id = $1 AND sample_id LIKE 'HPV-STANLEY-260727-%'
```

then inserts `count + attempt`, retrying up to 25 times on unique violation.

- Two coordinators registering simultaneously read the **same count** and collide; the
  loser burns retries. With three desks at 120/day this happens routinely.
- The `LIKE 'prefix%'` predicate cannot use `idx_samples_sample_id` under a non-`C`
  collation, so **every sample creation sequentially scans `samples`**. At programme
  scale (5 spokes × 120/day × 250 days ≈ 150 000 rows/year) registration latency grows
  linearly, forever.
- `COUNT(*)` is not a sequence: it is wrong after any deletion.

**Patient codes.** `patientCode()` uses a **4-character random base36 suffix**
(≈1.68 M values) inside a per-centre, per-day namespace. At 120 registrations/day the
birthday collision probability is ≈ 0.4 % per spoke per day — roughly **one failure every
50 spoke-days** — and there is **no retry**: the unique violation surfaces as
`duplicate key value violates unique constraint "patients_patient_code_key"` shown
verbatim to the coordinator.

**Format mismatch with brief §4.2.** Required is
`HPV-[SPOKE_CODE]-[YYYYMMDD]-[4-digit]` (e.g. `HPV-STN-20260723-0042`). Produced is
`HPV-STANLEY-260727-0042` — 6-digit date, full centre code. Three different generators
exist (`lib/ids.ts sampleBarcode()` — dead, `app/api/samples/route.ts` — live,
`lib/mock-store.ts createSample()` — demo), and they do not agree.

### F3 — Bulk label printing produces no scannable barcode *(breaks the hub)*

`/samples/[id]/label` renders a real CODE128 SVG via JsBarcode. **`/samples/labels`
— the bulk sheet — renders only the text of the sample ID** in a `.barcode` div. So the
only way to get 120 scannable labels is to open 120 separate pages and print each.

Neither page sets `@page { size: ... }`, so both print to A4 with the browser's default
margins. There is no thermal-label geometry (no 50×25 mm sheet), and printing requires a
desktop print dialog — the brief explicitly asks for thermal-printable labels without a
desktop PC.

The hub receipt screen is built around scanning barcodes. Without printable barcodes,
that screen degrades to manual ticking of 40 rows.

### F4 — Manifest creation is close, but loses samples silently

`/batches` does have **"Select all (n)"** and a working manifest print, so the < 2-minute
target for 30–40 samples is achievable. Real problems:

- The sample list defaults to **"Today only"**. Yesterday's un-dispatched samples are
  invisible unless the coordinator notices and unticks a small checkbox — they will
  simply never be dispatched.
- `POST /api/batches` filters the submitted IDs down to those still `COLLECTED` and
  **dispatches whatever survives without reporting the difference**. If a colleague
  dispatched 5 of your 40 selected samples 10 seconds earlier, you get a 35-sample batch
  and no warning.
- The manifest has no batch barcode, no courier signature block, no "page 1 of n", and no
  hub address — it is a screen print, not a document that travels well.
- `GET /api/samples` caps at `LIMIT 200`. A spoke that skips a day of dispatch exceeds
  that and the extra samples become invisible to the manifest builder.

### F5 — Duplicate handling is wrong in both directions *(brief §4.1)*

Current behaviour: **any** Aadhaar/ABHA match anywhere in the programme, at any age,
returns `409 Duplicate patient found` and blocks. Additionally the partial unique index
makes a second row physically impossible.

| Brief requires | Current |
|---|---|
| Same spoke, < 30 days → block, show previous sample ID + date | Blocks, but shows patient code only — **no sample ID, no date**, and blocks regardless of age |
| Different spoke → warn, **allow**, link the two records | **Hard block.** A woman screened at PHC last year cannot be registered at Stanley at all |
| — | The 409 body returns another centre's patient (name, mobile, centre) to a spoke user |

The soft-match rule (mobile + lower(name) + dob) also blocks outright, so two sisters
sharing a household phone with the same name and no DOB cannot both be registered.

### F6 — Offline / connectivity: no handling, and the form dies silently

There is no service worker, no manifest, no IndexedDB queue, no online/offline banner,
no retry. Worse, the failure mode is silent:

```ts
const res = await fetch('/api/patients', {...});
const data = await res.json();     // throws on network failure
setSaving(false);                  // never runs
```

`submit()` in `app/register/page.tsx` has **no try/catch**. A dropped connection leaves
the button stuck on "Saving…" forever with no error shown, and the typed data is still on
screen but unsaved — the coordinator has no way to know whether the patient was created.
The same unguarded pattern is in `app/samples/page.tsx`, `app/batches/page.tsx`,
`app/hub/page.tsx`, `app/lab/page.tsx` and `app/referrals/page.tsx`.

### F7 — Result lookup cannot find a patient by phone

`GET /api/lab/results?q=` searches `s.sample_id`, `p.full_name`, `c.name` — **not
`p.mobile`**. `/reports` has no UHID/patient-code search either. When a woman phones the
spoke asking for her result, the coordinator's only handle is her exact spelled name.

### F8 — Session expiry loses work

Cookie `maxAge` and payload `exp` are both 12 h — long enough for one shift, so
mid-morning logout is unlikely. But when it does lapse:

- `requireUser()` throws `'Unauthorized'`; the route returns `{"error":"Unauthorized"}`
  with status 401 and **the UI renders the literal string "Unauthorized"** in a red toast.
- `AppShell` only checks the session on mount/pathname change, so a tab left open on
  `/register` never redirects — it just fails on submit.
- There is no idle warning, no refresh-on-activity, and no draft preservation.

### F9 — Mobile usability

Layout has exactly **one breakpoint (960px)**. Below it the sidebar becomes a static
block **above** the content — so every page on a phone opens with the full nine-item nav
list and the user must scroll past it to reach the page. There is no hamburger, no bottom
tab bar, no sticky action bar.

`.table { min-width: 680px }` inside `overflow-x:auto` means **every table on every page
requires horizontal scrolling on a phone**, including the batch builder whose first
column is the selection checkbox. Selecting 40 samples one-handed on a 390 px screen
means scrolling horizontally to find the checkbox column on each row.

Buttons are `min-height: 42px` — acceptable but under the 44 px touch target guideline.
Table checkboxes are browser-default size (~13 px), far below it.

### F10 — Error messages are raw technical strings

Every catch block is `return NextResponse.json({ error: error.message }, ...)`. What
reaches a coordinator:

| Cause | Displayed text |
|---|---|
| Expired session | `Unauthorized` |
| Zod failure | The full serialised issue array |
| Patient-code collision | `duplicate key value violates unique constraint "patients_patient_code_key"` |
| Missing `DATABASE_URL` | `Database is not configured for this deployment. Add DATABASE_URL in Vercel and redeploy.` |

Only a handful of routes (`'Sample not found'`, `'This batch has already been received.'`,
`'Patient is outside your center'`) meet convention #4.

### F11 — Timezone: stored UTC, displayed in browser locale, never IST

Convention #2 requires UTC storage and IST display. Storage is correct (`TIMESTAMPTZ`).
Display is `new Date(x).toLocaleString()` — **the viewer's locale**, not
`Asia/Kolkata`. Day-boundary logic is worse:

- `date(s.collection_date) = current_date` evaluates in the **database session timezone
  (UTC on Neon)**.
- The barcode day code comes from server-side JS `new Date()` — UTC on Vercel.

The UTC day rolls at 05:30 IST, so a normal 09:00–17:00 IST working day is unaffected —
but any evening or night-shift activity after 18:30 IST is fine while activity before
05:30 IST is attributed to the previous day, and "Registered today" on a dashboard opened
at 06:00 IST will already have reset. Latent, not yet biting.

### F12 — Bulk import will time out before it finishes

`POST /api/patients/import` accepts up to **1000 rows** and processes them **sequentially**,
issuing one duplicate SELECT + two INSERTs + one audit INSERT per row — ~4 round trips ×
1000 = **4000 sequential Neon round trips** in one request. On Vercel's default function
timeout this cannot complete for a large file, and there is **no transaction**, so a
timeout leaves a partial import with no record of where it stopped. There is also **no
preview step** — the file is parsed client-side and posted straight to insertion, so
duplicates and validation errors are only discovered after the write attempt.

### F13 — Concurrency beyond ID generation

- Two hub users opening the same batch: the second `receive` gets
  `'This batch has already been received.'` — correctly handled.
- Two spoke users selecting overlapping samples for two batches: **no lock**. Both
  succeed; the second silently gets fewer samples (F4).
- `receive`'s per-sample UPDATEs are guarded by `AND status = 'DISPATCHED'`, which makes
  them idempotent — good — but the batch-level status update is not.

---

## 1.4 Reporting gap analysis

| Brief §1.4 requirement | Status | Evidence |
|---|---|---|
| Daily samples registered per spoke, with date range filter | ❌ **Absent** | `/api/dashboard` returns a fixed 7-day trend (no range parameter) and a lifetime `samplesByCenter` total. The two are never crossed — there is no *spoke × day* result anywhere |
| Daily dispatched vs received at hub (turnaround tracking) | ❌ **Absent** | `dispatched_at` and `received_at` are stored on `dispatch_batches` but never differenced, aggregated or displayed |
| Pending results: at hub with no result after N days | ❌ **Absent** | Only a flat `pendingLabResult` count. No age dimension, no N-day threshold, no per-sample list |
| Result summary: positive / negative / inadequate per spoke per month | ❌ **Absent** | `/reports` lists individual results with an optional single-value filter. No grouping, no month picker, no positivity rate |
| Patient-level follow-up tracker for HPV-positive patients | 🟡 **Partial** | `/referrals` has the worklist, inline status/date/notes editing and CSV export. Missing: days-since-result column, the amber >14-day highlight, and result date |
| Cumulative programme summary: total screened, positivity rate, referral conversion | ❌ **Absent** | Dashboard shows raw counts only. No rate is computed anywhere in the codebase |
| Turnaround time (collection→dispatch→receipt→result), per spoke per month | ❌ **Absent** | Not requested in §1.4 but required by §3.6 Tab 4. All four timestamps exist; nothing reads them |

**Export**: CSV export exists on `/reports` (results, referrals) and `/referrals`, built
client-side from whatever rows are currently loaded — so an export is silently truncated
by the API's `LIMIT 200`.

**Access**: `/reports` is currently in the nav for all four roles; the brief scopes it to
`admin` + `hub`.

Net: **one of six required reports is partially present.** Every timestamp needed to build
the rest is already captured — the gap is entirely in the query and presentation layer,
not in the data model. That is the good news in this audit.

---

## Summary of what is solid

Not everything needs changing. These are correct and should be preserved:

- **Aadhaar handling** — HMAC-with-pepper, last-4 display only, never plaintext. Matches
  DPDP expectations.
- **Password hashing** — scrypt with per-user salt; `timingSafeEqual` comparison.
- **Session tokens** — HMAC-signed, `httpOnly`, `sameSite=lax`, `secure` in production,
  with an embedded expiry checked on verify.
- **Spoke centre scoping** — consistently applied on every read path for `role='spoke'`.
- **Role model** — four roles + `center_id` rather than a role per hospital; adding a
  spoke needs no code change.
- **Positive → referral automation** — works, is audited, and is idempotent.
- **Idempotent receive UPDATEs** — `AND status = 'DISPATCHED'` prevents double-application.
- **Demo mode** — the whole app runs with no database, which makes field demos and this
  audit possible.

---

## Top ten, ranked

| # | Finding | Severity |
|---|---|---|
| 1 | F1 — registration flow too heavy for a 120/day queue | Blocks operations |
| 2 | F3 — bulk labels carry no scannable barcode; no thermal geometry | Blocks operations |
| 3 | F2 — `COUNT(*)`-based sample sequence races; random patient codes collide (~1 per 50 spoke-days); ID format does not match spec | Data integrity |
| 4 | §1.4 — five of six programme reports do not exist | Blocks oversight |
| 5 | F5 — cross-spoke re-registration is impossible; duplicate rules invert the brief | Blocks operations |
| 6 | §4.3 — no per-sample status-transition audit trail | Compliance |
| 7 | F6 — no offline tolerance; network failure silently freezes the form | Data loss |
| 8 | F10 — raw technical errors shown to non-technical staff | Usability |
| 9 | Unauthenticated `/api/integrations/lis/webhook` write path and public `/api/health` patient count | Security |
| 10 | F9 — 680 px minimum table width and nav-above-content on phones | Usability |

No code has been changed in Phase 1.
