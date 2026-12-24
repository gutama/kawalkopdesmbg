# Implementation Plan: MVP Completion & Evidence Integrity

> Process note: this track runs autonomously at the user's request ("refresh the plan and finish the project"),
> so phase checkpoints use automated and browser verification instead of pausing for confirmation, and task
> summaries are kept in commit messages instead of git notes.

## Phase 1: Evidence Integrity
- [ ] Task: Real photo evidence — client compression, EXIF stripping, storage adapter, serving route (A1)
- [ ] Task: Receiving integrity — token-bound handshake, server-side quantities, rejection flow (A2, A4)
- [ ] Task: Hash-chained append-only audit log (A5)

## Phase 2: Trusted Session & Live Data
- [ ] Task: Server-side session, organisation scoping and gated pages (A3)
- [ ] Task: Live server-rendered public pages, public token removal, date filter (A2, A6, A9)
- [ ] Task: Dispatch from the procurement pool (A7)

## Phase 3: Remaining Roles & Field Resilience
- [ ] Task: Farmer portal — supply offers and purchase confirmation (A8)
- [ ] Task: Oversight portal — compliance and audit log (A8)
- [ ] Task: Offline drafts, connection-failure handling and PWA manifest (A9)

## Phase 4: Release Quality
- [ ] Task: Playwright E2E, CI, migrations metadata and documentation (A10)
