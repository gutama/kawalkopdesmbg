// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { AppDatabase } from '@/db/client';
import { seedDatabase } from '@/db/seed';
import { GENESIS_HASH, listRecentAuditEvents, verifyAuditChain } from '@/lib/audit';
import { recordFarmerProcurement } from '@/lib/procurement-service';
import { completeDeliveryVerification } from '@/lib/receiving';
import { createTestDatabase } from './helpers/db';
import { TEST_PHOTO } from './helpers/photo';

describe('Tamper-evident audit log', () => {
  let db: AppDatabase;

  /** Changes the database the way an insider with file access could: without the triggers. */
  function tamper(sql: string) {
    const triggers = db.$client
      .prepare("SELECT name FROM sqlite_master WHERE type = 'trigger'")
      .all() as { name: string }[];
    triggers.forEach(({ name }) => db.$client.exec(`DROP TRIGGER "${name}"`));
    db.$client.exec(sql);
  }

  beforeEach(async () => {
    db = createTestDatabase();
    seedDatabase(db);
    for (const quantity of [100, 120]) {
      recordFarmerProcurement(db, {
        role: 'KOPERASI_ADMIN',
        cooperativeId: 1,
        farmerId: 1,
        commodityId: 1,
        quantity,
        unitPrice: 13500,
      });
    }
    const verified = await completeDeliveryVerification(db, {
      role: 'SPPG_STAFF',
      kitchenId: 1,
      deliveryId: 3,
      qrToken: 'mbg_sbg_20261016_dispatch_9c8b7a6f5e4d3c2b1a0f9e',
      decision: 'ACCEPT',
      receiverName: 'Ibu Siti Aminah',
      photoData: TEST_PHOTO,
      inspectionItems: [
        { itemId: 7, receivedQuantity: 200, checked: true },
        { itemId: 8, receivedQuantity: 80, checked: true },
      ],
    });
    if (!verified.success) throw new Error(verified.error);
  });
  afterEach(() => {
    db.$client.close();
  });

  it('links every transaction to the previous one', () => {
    const [newest, middle, oldest] = listRecentAuditEvents(db);
    expect(oldest.prevHash).toBe(GENESIS_HASH);
    expect(middle.prevHash).toBe(oldest.hash);
    expect(newest.prevHash).toBe(middle.hash);
    expect(newest.action).toBe('DELIVERY_VERIFIED');
    expect(verifyAuditChain(db)).toEqual({ valid: true, eventCount: 3, headHash: newest.hash });
  });

  it('blocks ordinary edits to the log and to inspected deliveries', () => {
    for (const sql of [
      "UPDATE audit_events SET payload = '{}'",
      'DELETE FROM audit_events',
      'DELETE FROM proof_of_delivery',
      "UPDATE deliveries SET status = 'DISPATCHED' WHERE id = 3",
      'UPDATE delivery_items SET received_quantity = 1 WHERE delivery_id = 3',
      'DELETE FROM delivery_items WHERE delivery_id = 3',
    ]) {
      expect(() => db.$client.exec(sql)).toThrow(/immutable|append-only/);
    }
  });

  it.each([
    ['an edited entry', "UPDATE audit_events SET payload = '{}' WHERE id = 1", 1],
    ['a removed entry', 'DELETE FROM audit_events WHERE id = 2', 3],
    ['a changed quantity', 'UPDATE delivery_items SET received_quantity = 150 WHERE id = 7', 3],
    ['a changed price', 'UPDATE delivery_items SET unit_price = 9000 WHERE id = 7', 3],
    ['a swapped photo', "UPDATE proof_of_delivery SET photo_path = '/x.jpg' WHERE delivery_id = 3", 3],
  ])('detects %s even when the triggers were removed', (_case, sql, brokenEventId) => {
    tamper(sql);
    expect(verifyAuditChain(db)).toMatchObject({ valid: false, brokenEventId });
  });
});
