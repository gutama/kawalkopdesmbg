// @vitest-environment node
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { createDatabase } from '@/db/client';
import { MIGRATIONS_FOLDER, runMigrations } from '@/db/migrate';
import { getPublicTransparencySnapshot } from '@/lib/transparency';

describe('Upgrading a database created before migration 0003', () => {
  it('keeps existing deliveries and counts their full quantity as received', () => {
    const oldMigrations = mkdtempSync(path.join(tmpdir(), 'old-migrations-'));
    cpSync(MIGRATIONS_FOLDER, oldMigrations, { recursive: true });
    const journalPath = path.join(oldMigrations, 'meta', '_journal.json');
    const journal = JSON.parse(readFileSync(journalPath, 'utf8')) as { entries: unknown[] };
    writeFileSync(journalPath, JSON.stringify({ ...journal, entries: journal.entries.slice(0, 3) }));

    const db = createDatabase(':memory:');
    try {
      runMigrations(db, oldMigrations);
      db.$client.exec(`
        INSERT INTO cooperatives (id, name, village, district, regency, province)
          VALUES (1, 'Koperasi Lama', 'Desa A', 'Kec A', 'Kab A', 'Jawa Barat');
        INSERT INTO kitchens (id, name, address, regency, province, daily_capacity, service_area)
          VALUES (1, 'Dapur Lama', 'Jl. A', 'Kab A', 'Jawa Barat', 100, 'Kec A');
        INSERT INTO commodities (id, name, unit, benchmark_price) VALUES (1, 'Beras', 'kg', 13500);
        INSERT INTO deliveries (id, cooperative_id, kitchen_id, scheduled_date, status, qr_token)
          VALUES (1, 1, 1, '2026-10-01', 'VERIFIED', 'mbg_lama_1');
        INSERT INTO delivery_items (delivery_id, commodity_id, quantity, unit_price, total_value)
          VALUES (1, 1, 10, 13500, 135000);
      `);

      runMigrations(db);

      expect(getPublicTransparencySnapshot(db).kpis.verifiedFundsChanneledIdr).toBe(135_000);
      expect(
        db.$client.prepare('SELECT received_quantity AS q FROM delivery_items').get(),
      ).toEqual({ q: null });
    } finally {
      db.$client.close();
      rmSync(oldMigrations, { recursive: true, force: true });
    }
  });
});
