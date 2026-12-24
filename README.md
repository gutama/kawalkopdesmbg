# KawalKopdesMBG

A web app that follows food from village cooperatives (Koperasi Desa) to the central kitchens (SPPG)
of Indonesia's free school meals programme, Makan Bergizi Gratis (MBG). Prices, quantities, receipts
and photos are public; personal contact details are not. The interface is in Bahasa Indonesia.

> **This is a demo, not ready for real data.** Anyone can switch to any role, because there is no
> login yet. See [Before real use](#before-real-use).

## Run it

You need Node.js 22.

```bash
npm ci
```

```bash
npm run dev
```

Open http://localhost:3000. The database (`sqlite.db`) is created, migrated and filled with demo data
on the first request. To start over, stop the server and delete `sqlite.db*` and `uploads/`.

For a production build, run `npm run build` and then `npm start`.

| Setting | Default | Purpose |
| --- | --- | --- |
| `DATABASE_URL` | `sqlite.db` | SQLite file |
| `UPLOAD_DIR` | `./uploads` | Evidence photos |
| `SESSION_COOKIE_SECURE` | `false` | Set to `true` when served over HTTPS |

`.env.example` lists the same settings.

## Who does what

Switch roles in the bar at the top of the page.

| Role | Page | Can |
| --- | --- | --- |
| Pemantau Publik (public) | `/`, `/laporan` | See deliveries, prices and photos; report a problem anonymously |
| Petani Lokal (farmer) | `/petani` | Offer produce, confirm or dispute purchase receipts |
| Pengurus Koperasi (cooperative) | `/koperasi` | Record purchases, send goods with a QR delivery pass |
| Petugas Dapur SPPG (kitchen) | `/sppg` | Scan the pass, count goods, take a photo, accept or reject |
| Pengawas (oversight) | `/pengawas` | Compare cooperatives, read disputes, check the audit log |

A typical run: the farmer offers rice, the cooperative buys it and sends it, the kitchen enters the
token from the delivery pass and signs, and the result appears on the public page.

## How evidence is protected

- **The kitchen must have the delivery pass.** Receiving needs the QR token printed on it. Tokens never
  appear on public pages or in the kitchen's queue.
- **Identity comes from the server.** Role, cooperative and kitchen are read from the session cookie,
  never from the request.
- **Photos lose their metadata**, including GPS location, and are named after the SHA-256 of their
  content, so a swapped file no longer matches its name.
- **Signed deliveries are locked** by database triggers.
- **Transactions go into a hash chain.** Each entry includes the hash of the previous one, and signed
  deliveries are compared with a digest taken at signing. Someone with full database access could still
  rebuild the whole chain, so the latest hash is shown on the home page for others to keep.

## Before real use

- **Add real authentication.** Replace the body of `getServerPersona` in `src/lib/server-session.ts`;
  every page and action gets its identity from there.
- **Remove the demo data.** `ensureInitializedDatabase` in `src/lib/procurement-service.ts` loads it.
- **Protect the public report form.** It has no rate limiting, and reports and photos appear without
  moderation.
- **Run one server with a persistent disk.** SQLite and photos are local files, so serverless hosts such
  as Vercel will lose them. To use object storage, implement `PhotoStorage` in
  `src/lib/photo-storage.ts`. Back up both locations.
- **Use HTTPS.** Browsers only allow camera scanning on HTTPS or localhost.

## Development

| Command | Does |
| --- | --- |
| `npm run lint`, `npm run typecheck` | Static checks |
| `npm test`, `npm run test:coverage` | Unit and component tests (80% coverage required) |
| `npm run test:e2e` | Browser tests against the last `npm run build`; first time: `npx playwright install chromium` |
| `npm run db:generate` | Create a migration after changing `src/db/schema.ts` |
| `npm run db:seed` | Migrate and seed without starting the server |

Database rules live in `drizzle/*.sql`, and some of them (triggers) are written by hand. Do not use
`drizzle-kit push`, which would skip them.

`src/lib` holds the business rules, `src/app` the pages and Server Actions, `src/components` the
interface. Plans and product decisions are in [`conductor/`](conductor/index.md).
