# Technology Stack: KawalKopdesMBG

## Core Architecture
- **Paradigm:** Full-stack TypeScript web application with Next.js App Router.
- **Client Strategy:** Mobile-first responsive web app (PWA ready), optimized for low-bandwidth rural mobile networks.
- **Server Strategy:** Next.js Server Actions and Route Handlers in one Node.js process with a persistent disk. Serverless hosting is not supported while SQLite and photos are local files.

## Languages & Frameworks
- **Primary Language:** TypeScript (strict mode enabled across client, server, and database schemas).
- **Web & Backend Framework:** Next.js (App Router, Server Actions, Route Handlers).
- **UI & Styling:** React 19, Tailwind CSS, Lucide Icons.
- **Data Visualization & Dashboards:** Plain HTML tables and CSS bars; no chart library.

## Data & Storage Layer
- **Database Engine:** SQLite through `better-sqlite3`.
- **ORM / Query Builder:** Drizzle ORM (type-safe, lightweight SQL-like syntax tailored for SQLite).
- **Migrations:** Drizzle Kit generates migrations; triggers are added to them by hand. The app applies them on start.
- **Media & Photo Storage:** `PhotoStorage` adapter with a local filesystem implementation. An S3-compatible one is still to be written.

## Peripheral & Client Capabilities
- **QR Code Scanning & Generation:** `html5-qrcode` for responsive in-browser camera scanning; `qrcode` for delivery pass generation.
- **Offline & Local Caching:** LocalStorage and SessionStorage for draft caching and form resilience on unstable field connections.

## Quality Assurance & Tooling
- **Package Manager:** `npm`.
- **Testing:** Vitest for unit & integration testing, Playwright for E2E delivery flows.
- **Linting & Formatting:** ESLint, TypeScript compiler (`tsc`).

## Changes
- **2026-12-24:** Removed Shadcn UI, Recharts, LibSQL/Turso and Prettier from this list because the code never used them. CSS bars are enough for the current dashboard and cost no extra download on rural networks. Upgraded Next.js from 16.3.6 to 16.5.3 for security fixes.
