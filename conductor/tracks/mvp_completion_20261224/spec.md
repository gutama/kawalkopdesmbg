# Specification: MVP Completion & Evidence Integrity

## Overview
The two earlier tracks (`initial_mvp_20260925`, `whistleblower_feedback_20261113`) are complete and their
plans live in git history. An audit of the code against `product.md` on 2026-12-24 found that some flows are
simulated and some product promises are not built. This track closes those gaps and makes the MVP releasable
as a demo.

## Audit findings

| # | Finding | Impact |
|---|---------|--------|
| A1 | Proof-of-Delivery and report photos are discarded; only a made-up path is stored. The upload input sends the file *name*, not the image. | "100% of deliveries validated with photo evidence" is not true. |
| A2 | The secret QR token is printed on public dashboards, and verification does not check it. | The two-way handshake can be skipped. |
| A3 | Server Actions trust the `role`, organisation and dispatched quantities sent by the browser. `/koperasi` and `/sppg` send tokens and phone numbers to every visitor. | Any visitor can act as any role. |
| A4 | Received quantities are only kept as free text; public totals count goods that never arrived. `REJECTED` cannot be reached. | Public figures can be wrong. |
| A5 | No tamper-evident transaction log. | Unmet success metric. |
| A6 | `/` and `/laporan` render bundled sample data first, and keep it silently if the database call fails. | A transparency site can show fake numbers. |
| A7 | Procurement goes into a `DRAFT` pool that can never be dispatched. | Dead-end workflow, double entry. |
| A8 | No farmer or oversight role, although both are target users. | Unmet product scope. |
| A9 | No offline drafts, no date filter, no friendly handling of a dropped connection. | Unmet guideline / earlier spec. |
| A10 | No browser E2E, no CI, boilerplate README, missing Drizzle snapshot for `0002`. | Not releasable. |

## Acceptance Criteria
- [ ] An uploaded photo is compressed on the phone, stripped of EXIF/GPS, stored, and displayed from storage.
- [ ] A delivery can only be verified or rejected with its QR token, by staff of the destination kitchen.
- [ ] No public payload contains a QR token or phone number.
- [ ] Role and organisation come from the server-side session, never from the request body.
- [ ] Public totals use received quantities and exclude rejected deliveries.
- [ ] Each transaction appends to a hash-chained, append-only log whose integrity can be checked in the UI.
- [ ] Public pages show database data or an error, never sample data.
- [ ] Recorded procurement can be dispatched without retyping.
- [ ] Farmers can offer supplies and confirm or dispute purchases; oversight can review compliance and the log.
- [ ] Form input survives a reload or dropped connection.
- [ ] Unit tests >80% coverage, Playwright lifecycle test, lint, types and build all pass, and run in CI.

## Out of Scope
- Real user authentication. Persona switching remains a **demo** login (as in the MVP spec); real accounts are
  required before real data is used.
- S3 storage, GPS tracking, payments, WhatsApp/SMS notifications.
