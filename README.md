# HPV Screening Digital Backbone

Production-ready MVP for an HPV DNA cervical cancer screening hub-and-spoke workflow.

Hub: IOG Hospital, Egmore.

Spokes: Stanley, KMC, KGH / Omandurar Hospital, PHC / CHC centers.

## Stack

- Next.js App Router
- React
- TypeScript
- Tailwind CSS
- Neon Postgres
- Vercel
- Server-side route handlers
- Cookie-based session authentication
- SQL schema migration script
- Demo seed scripts

## Environment Variables

Create `.env.local` for local development. Add the same values in Vercel Project Settings.

```bash
DATABASE_URL=<provided by Neon>
SESSION_SECRET=<long random secret, 32+ chars>
IDENTIFIER_PEPPER=<long random secret, 32+ chars>
LIS_WEBHOOK_SECRET=<long random secret; shared with the LIS sender>
NEXT_PUBLIC_DEMO_MODE=false

# NHM HIS link (all optional)
NEXT_PUBLIC_REQUIRE_UHID=false
HIS_PATIENT_LOOKUP_URL=https://his.example/api/patients/{uhid}
HIS_API_TOKEN=<token issued by NHM IT>
HIS_API_TIMEOUT_MS=5000
```

`LIS_WEBHOOK_SECRET` authenticates `POST /api/integrations/lis/webhook`. The
sender computes `HMAC-SHA256(secret, raw request body)` and sends it hex-encoded
in an `x-lis-signature` header. Requests without a valid signature are rejected
with 401, and the endpoint stays closed while the variable is unset.

Never commit `.env.local`.

### HIS UHID

Every woman already has a UHID in NHM HIS, and HPV Sethu uses it as her
identity:

- Registration starts with the UHID (typed or scanned). The app checks its own
  records and asks HIS for her name, age and mobile, filling only empty fields.
- The UHID is stored on `patients.uhid` (unique per centre) and the HIS
  encounter on `samples.his_visit_id`. Matching by UHID comes before Aadhaar
  and ABHA; an Aadhaar or ABHA already recorded against a different UHID is
  blocked for checking.
- Result and referral events in `outbox_events` carry the UHID and visit ID,
  addressed to `his`, ready for an NHM delivery worker.
- `HIS_PATIENT_LOOKUP_URL` is a GET endpoint with a `{uhid}` placeholder; it
  may return a FHIR Patient, a FHIR Bundle, or plain JSON fields
  (`name`, `age`/`dob`, `mobile`). `HIS_API_TOKEN` is sent as a Bearer token.
  Without a URL the lookup is skipped. Demo mode uses a simulated directory:
  `DEMO-UHID-1001` to `DEMO-UHID-1008`.
- `NEXT_PUBLIC_REQUIRE_UHID=true` makes the UHID mandatory. Otherwise Aadhaar
  or ABHA is accepted when she has no UHID yet.
- Excel/CSV imports accept a `UHID` column.

The UHID columns come from `sql/migrations/005_his_uhid.sql`. Run
`npm run db:init` after deploying; the app also adds the columns on first use
if they are missing.

## Local Setup

```bash
npm install
npm run db:init
npm run db:seed
npm run dev
```

Open `http://localhost:3000`.

For 1,000 demo patients and samples:

```bash
npm run seed:demo-1000
```

Build check:

```bash
npm run lint
npm run build
```

## Seeded Users

All seeded passwords are `welcome@123`.

| Username | Role | Center |
| --- | --- | --- |
| admin | admin | IOG Hospital, Egmore |
| hub | hub | IOG Hospital, Egmore |
| lab | lab | IOG Hospital, Egmore |
| stanley | spoke | Stanley |
| kmc | spoke | KMC |
| kgh | spoke | KGH / Omandurar Hospital |
| phc | spoke | PHC / CHC centers |

Change demo passwords before live use.

## Neon Setup

1. Create a Neon Postgres project.
2. Copy the pooled connection string.
3. Set `DATABASE_URL` in `.env.local`.
4. Set `SESSION_SECRET` and `IDENTIFIER_PEPPER`.
5. Run `npm run db:init`.
6. Run `npm run db:seed`.
7. Optional: run `npm run seed:demo-1000`.

## Vercel Setup

1. Push this repository to GitHub.
2. Import it in Vercel.
3. Set the environment variables listed above.
4. Use build command `npm run build`.
5. Deploy.
6. Run the database scripts locally against the Neon database or from a trusted deployment job.

## Operational Workflow

1. Spoke user logs in.
2. Search patient by Aadhaar, ABHA, or mobile/DOB.
3. Register patient if no match exists.
4. Collect sample and print barcode label.
5. Create dispatch batch and print/save manifest.
6. Hub receives batch and marks missing or damaged samples.
7. Lab reports result.
8. Positive result creates referral task.
9. Hub/spoke updates follow-up status to closure.

## Security Notes

- Full Aadhaar is never stored.
- Aadhaar duplicate detection uses HMAC with `IDENTIFIER_PEPPER`.
- Aadhaar last four digits are stored for display.
- ABHA is stored as HMAC plus masked display value.
- Sensitive actions write to `audit_logs`.
- Spoke users are scoped to their own center.
- Hub/admin can see all centers.
- Lab users can access received samples pending result.

## Database Commands

```bash
npm run db:init
npm run db:seed
npm run seed:demo-1000
```

## Documentation

- `docs/audit-phase1.md` - codebase audit: inventory, data model, failure
  points at 120 samples/day/spoke, reporting gaps.
- `docs/enhancement-plan.md` - prioritised enhancement plan.
- `docs/delivery-log.md` - what has shipped, what has not, and known limits.
- `docs/architecture.md` - runtime, data model, identifiers, duplicate policy.

## Post-Deployment Testing Checklist

1. Login as `admin`, `hub`, `lab`, `stanley`, `kmc`, `kgh`, and `phc`.
2. Confirm each spoke sees only its own patients, samples, and dispatches.
3. Register a new patient with Aadhaar and confirm only last four digits appear.
4. Try registering the same Aadhaar again and confirm duplicate warning.
5. Register or search a patient using ABHA and confirm masked ABHA display.
6. Register a patient through `/register/quick` and confirm the barcode label
   appears immediately, then print it (thermal 50x25mm or A4).
7. Print bulk labels from `/samples/labels` and confirm each carries a
   scannable barcode.
8. Create a dispatch batch and print/save the manifest as PDF; confirm it shows
   the batch barcode and the handover signature blocks.
8. Login as `hub`, open incoming batch, mark one sample damaged, and receive.
9. Login as `lab`, report Negative for one sample.
10. Report Positive HPV 16 for another sample and confirm referral creation.
11. Update referral status through `PENDING_CONTACT`, `CONTACTED`, `APPOINTMENT_GIVEN`, `VISITED`, and `COMPLETED`.
12. Check the spoke dashboard shows five live counts for today.
13. Open a sample's trail and confirm every status change is listed with who
    did it; confirm the log cannot be edited.
14. Open `/reports` as `hub` and check all four tabs plus CSV export; confirm
    `stanley` and `lab` are refused.
15. Confirm `audit_logs`, `sample_status_log` and `outbox_events` have rows for
    sensitive actions.
14. Confirm `/api/integrations/lis/import`, `/api/integrations/lis/webhook`, and `/api/integrations/abdm` respond as staging endpoints only.

## Production Readiness Items Before Live Patient Use

- Replace seeded passwords.
- Add password reset and forced first-login password change.
- Approve consent wording for Aadhaar, ABHA, SMS, and phone follow-up.
- Validate DPDP Act, ABDM, and local hospital compliance requirements.
- Confirm data retention, backup, and incident response SOP.
- Add CSV exports and scanner-friendly bulk receive if needed for high-volume days.
