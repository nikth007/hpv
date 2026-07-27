# Codex Task Brief

Use this brief when continuing the repository in Codex.

## Goal

Maintain the HPV screening app as a production-ready Next.js, React, Neon Postgres, and Vercel MVP for hub-and-spoke cervical cancer screening operations.

## Product Rules

1. Aadhaar and ABHA are equal-priority identity fields.
2. Aadhaar-first entry is supported because it is more available in the field.
3. Never store full Aadhaar in plaintext. Store only HMAC hash and last four digits.
4. Store ABHA as hash plus masked display unless a compliance-approved full-storage approach is added.
5. Spoke users only access their own center data.
6. Hub and admin users can monitor all centers.
7. Lab users can access received samples pending result.
8. Every sample has one sample ID/barcode and a clear status.
9. Every dispatch has a digital manifest.
10. Positive results create referral tasks automatically.
11. Audit sensitive actions.

## Workflow

Register or find patient -> collect sample -> create dispatch batch -> hub receive -> lab result -> referral follow-up.

## Next Implementation Tasks

See `docs/enhancement-plan.md` for the full prioritised list and
`docs/delivery-log.md` for what has already shipped. Outstanding:

- Hub receipt: wrap in a transaction, set-based updates, and give missing
  samples a terminal status instead of leaving them DISPATCHED forever.
- Notify the spoke when a result lands (`samples.result_seen_at`).
- Wrap remaining multi-write paths in transactions.
- Apply IST display formatting to the last few timestamp render sites.
- Bulk import: preview before insert, and chunk the commit (it currently does
  ~4 sequential round trips per row and will time out on a large file).
- User management CRUD under `/admin`, which is still a static page.
- Forced password change after first login.
- Result PDF generation.
- A worker that consumes `outbox_events` (nothing reads them today).
- Offline PWA for low-connectivity spokes.
- Automated tests for dedupe, role scoping, and status transitions.
