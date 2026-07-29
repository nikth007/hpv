# Delivery log

What shipped against `docs/enhancement-plan.md`, and what has not. One feature
per commit; each was tested before the next was started.

---

## Shipped

| Plan item | Commit | Migration | How it was verified |
|---|---|---|---|
| — | Phase 1 audit (`docs/audit-phase1.md`) | — | Inventory of every route, endpoint, table and role guard |
| — | Phase 2 plan (`docs/enhancement-plan.md`) | — | 23 enhancements, prioritised |
| — | Pin TypeScript to ^6 | — | `"latest"` resolved to 7.0.2, which Next.js 16 rejects at startup; `next dev` could not run at all |
| 1.1 | Spoke dashboard, five live counts | no | Full cycle in demo: 3 registered / 2 dispatched / 1 pending / 1 result / 1 awaiting |
| 1.7 (part) | Collapse sidebar behind a hamburger under 960px | no | All five dashboard numbers now above the fold at 390×844 |
| 1.6 | Plain-English errors + recoverable network failures | no | Offline save re-enables the button, shows a message, keeps typed data; 8 error paths checked |
| 4.1 | Race-free daily sequences, programme barcode format | **yes** (001) | PostgreSQL 16: 8 concurrent clients × 30 allocations → exactly 1..240, no duplicates, no gaps |
| 4.2 | Immutable per-sample status log | **yes** (002) | `UPDATE`/`DELETE` both affected 0 rows; full lifecycle produced 4 entries with the right actor each time |
| 3.1 | Four-tab programme reports | no | Shipped SQL run against Postgres on a backdated scenario; turnaround mean 7.2 days = (3×4 + 2×12)/5 |
| 1.3 | Phase-2 clinical fields | **yes** (003) | Applied to Postgres; additive and re-runnable |
| 1.2 | Two-phase fast registration | no | 4 fields fit one phone screen; dashboard tap → barcode in 1.1s; focus returns to Aadhaar |
| 1.4 | Scannable bulk labels + thermal geometry | no | Bulk sheet went from 0 to 130 barcode rects; thermal PDF MediaBox = 50.1 × 25.1 mm, one page per label |
| 4.5 + 4.4 | Close the open webhook, stop leaking programme size, validate the rest | no | Signed request accepted; tampered body, missing signature and wrong secret all 401 |
| 1.5 | Manifest builder stops losing samples; manifest travels | no | 40 selected → 37 dispatched, reported `requested=40 skipped=3`; manifest carries batch barcode + 4 signature blocks |
| 4.3 | Two-tier duplicate rules | **yes** (004) | Same spoke same day → blocked with previous sample ID and date; other spoke → allowed and linked; 20-day and 45-day cases select BLOCK and REUSE |
| 2.2 | Lab queue oldest-first with waiting time | no | Three samples received 2/4/6 days ago returned 6, 4, 2 |
| 3.2 | Find a result by phone or patient code | no | `q` predicate extended to `mobile` and `patient_code` |

**Regression**: all seven demo logins (`admin`, `hub`, `lab`, `stanley`, `kmc`,
`kgh`, `phc`) across 11 pages — no page failures, no JavaScript errors. Role
nav is correct per role and `/api/reports` returns 403 for spoke and lab, 200
for hub and admin.

---

## Not shipped

Ordered as in the plan. Nothing here was started and left half-done.

| Plan item | Why it matters | Notes |
|---|---|---|
| 2.1 Hub receipt transactional | Missing samples keep `status='DISPATCHED'` forever and inflate the in-transit count permanently | Needs a terminal `LOST_IN_TRANSIT` status and set-based updates in a transaction. The status log already records `MISSING_AT_HUB` as a marker |
| 2.3 Result-ready signal to the spoke | Nothing tells a spoke a result has landed; they must go looking | Needs `samples.result_seen_at` and an unseen count on the dashboard |
| 4.6 Transactions on multi-write paths | A partial failure can desynchronise `sample_count` from the link rows | Batch creation and receipt are multi-statement. Batch creation is now set-based, which narrows but does not close the window |
| 4.7 IST everywhere | Some timestamps still render in the viewer's locale | New surfaces use `lib/time.ts`; `dailyTrend` and a few older render sites do not |
| 5.2 Bulk import preview | ~4 sequential round trips per row, up to 1000 rows, in one request — it will time out, with no preview and no transaction | Needs a preview endpoint and chunked commit |
| 5.5 User management | `/admin` is still a static page that hardcodes centre names — the one remaining breach of convention #6 | `users` and `centers` support full CRUD already |
| 5.4 Outbox drain | `outbox_events` has six writers and no reader; rows accumulate forever | Needs an authenticated drain endpoint on a schedule |
| 5.3 Offline PWA | No service worker or local queue | Connection loss is now visible and non-destructive, which was the urgent half |
| Automated tests | There is no test suite | Everything above was verified manually against a real PostgreSQL 16 and a running app |

---

## Known limitations worth stating plainly

- **`IN_PROCESS` is still a dead state.** Nothing writes it, so every "at hub"
  query defensively matches `('RECEIVED_AT_HUB','IN_PROCESS')`.
- **`REFERRED` still overloads two facts.** A positive sample never reaches
  `REPORTED`, so "has a result" means joining `lab_results` rather than reading
  the status.
- **Legacy sample IDs are unchanged.** Migration 001 seeds the counters from
  existing rows so new IDs cannot collide, but IDs issued before it keep their
  old `HPV-STANLEY-260727-0001` shape.
- **`external_patient_links` is still unused.** Cross-centre linking went into
  the new `patient_links` table because that one models patient-to-patient
  links; `external_patient_links` models links to an external system.

---

## Public front door (added after the Ni-kshay / TN-HMIS review)

Both reference platforms were read in detail — https://nikshay.in and
https://tnhmis.tn.gov.in/AHIMSG5/hissso/Login — and compared against what this
app presented to an unauthenticated visitor. What they carry and we did not:

| Their convention | Where we were | Now |
|---|---|---|
| A named product with an emblem and owning department | No product name at all | **HPV Sethu** — *sethu* (சேது) is "bridge", which is what the hub-and-spoke link is. Defined once in `lib/brand.ts` |
| A public homepage explaining the programme | `/` redirected straight to `/dashboard` | `app/page.tsx`: what the programme is, the five steps a sample takes, who uses the system, and aggregate reach |
| Helpline in the header, not buried | Nowhere | Government strip, header, footer, homepage help band, and the login page |
| About / Privacy / Terms reachable without logging in | None existed | `/about`, `/privacy`, `/terms` |
| Language choice appropriate to the state | English only | English / தமிழ் toggle on every public page |
| Accessibility controls (skip link, text sizing) | None | Skip-to-content link and A− / A / A+ text scaling |
| A login page that gives nothing away | **Listed all seven usernames with the shared password as clickable buttons, and pre-filled the password field** | Empty fields; the demo hint appears only when `NEXT_PUBLIC_DEMO_MODE=true` |
| Forgotten-password route | None | Stated policy: reset by the programme administrator via the helpline. No self-service reset, so no account can be taken over by phone alone |

**Deliberate omissions.**

- *No CAPTCHA.* TN-HMIS has one. A CAPTCHA on a staff login used by a few
  hundred known accounts is friction for legitimate users and near-useless
  against a targeted attacker. Rate limiting on `/api/auth/login` is the
  control that would actually help, and it is not built yet — that is the
  honest gap, not the missing CAPTCHA.
- *No positivity rate on the public page.* `/api/public/stats` returns
  operational counts only (women screened, samples collected, results
  delivered, centres live, districts). A clinical rate published without
  denominators and context invites misreading; it stays behind the `/reports`
  role guard.
- *No per-centre figures publicly.* Aggregate only.

`/api/public/stats` never returns an error to a visitor — if the database is
unreachable it answers `{ available: false }` and the homepage renders without
the numbers.

**Placeholders that must be filled before this is shown publicly**: the
helpline number (`1800-XXX-XXXX`) and support address in `lib/brand.ts` are
stand-ins. The privacy notice describes the system as built; consent, retention
and grievance-redressal wording still needs sign-off under the DPDP Act and
local hospital policy.

**Verified**: `/`, `/login`, `/about`, `/privacy`, `/terms` at 1280px and
390px — all HTTP 200, no console errors, no horizontal overflow. Tamil toggle
re-renders without a reload; A+ moves the root from 16px to 18px. Signing in as
`admin` still lands on `/dashboard` with the authenticated shell; a wrong
password returns "Invalid username or password"; a logged-out visit to
`/dashboard` still redirects to `/login`. The served login HTML contains no
username or password string.
