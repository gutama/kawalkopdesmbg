# Implementation Plan: MVP Completion & Evidence Integrity

> Process note: this track runs autonomously at the user's request ("refresh the plan and finish the project"),
> so phase checkpoints use automated and browser verification instead of pausing for confirmation, and task
> summaries are kept in commit messages instead of git notes.

## Phase 1: Evidence Integrity
- [x] Task: Real photo evidence — client compression, EXIF stripping, storage adapter, serving route (A1) (e511c0b)
- [x] Task: Receiving integrity — token-bound handshake, server-side quantities, rejection flow (A2, A4) (e511c0b)
- [x] Task: Hash-chained append-only audit log (A5) (e511c0b)

## Phase 2: Trusted Session & Live Data
- [x] Task: Server-side session, organisation scoping and gated pages (A3) (e511c0b)
- [x] Task: Live server-rendered public pages, public token removal, date filter (A2, A6, A9) (e511c0b)
- [x] Task: Dispatch from the procurement pool (A7) (e511c0b)

## Phase 3: Remaining Roles & Field Resilience
- [x] Task: Farmer portal — supply offers and purchase confirmation (A8) (e511c0b)
- [x] Task: Oversight portal — compliance and audit log (A8) (e511c0b)
- [x] Task: Offline drafts, connection-failure handling and PWA manifest (A9) (e511c0b)

## Phase 4: Release Quality
- [x] Task: Playwright E2E, CI, migrations metadata and documentation (A10) (89f426c)

## Verification (2026-12-24)
Run in a fresh clone: lint, 164 unit and component tests (87% line coverage), production build with type
check, and 4 Playwright tests on desktop and phone sizes. All passed. `npm audit` reports no known
vulnerabilities in production dependencies.

Not verified: scanning a QR code with a real phone camera, and the CI workflow on GitHub.
