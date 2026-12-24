import { beforeEach, describe, expect, it } from 'vitest';
import { createTestDatabase } from './helpers/db';
import { TEST_PHOTO } from './helpers/photo';
import { seedDatabase } from '@/db/seed';
import type { AppDatabase } from '@/db/client';
import { getPublicTransparencySnapshot } from '@/lib/transparency';
import {
  canTransitionDeliveryStatus,
  completeDeliveryVerification,
  evaluateItemInspection,
  listKitchenDeliveries,
  lookupDeliveryByQrToken,
  validateInspectionChecklist,
  type CompleteDeliveryVerificationRequest,
} from '@/lib/receiving';

describe('SPPG Delivery Receiving, State Transitions & Inspection Validation', () => {
  let db: AppDatabase;

  beforeEach(() => {
    db = createTestDatabase();
    seedDatabase(db);
  });

  describe('canTransitionDeliveryStatus', () => {
    it('allows valid forward lifecycle transitions and blocks terminal reversals', () => {
      expect(canTransitionDeliveryStatus('DRAFT', 'DISPATCHED')).toBe(true);
      expect(canTransitionDeliveryStatus('DISPATCHED', 'VERIFIED')).toBe(true);
      expect(canTransitionDeliveryStatus('DISPATCHED', 'REJECTED')).toBe(true);

      expect(canTransitionDeliveryStatus('DRAFT', 'VERIFIED')).toBe(false);
      expect(canTransitionDeliveryStatus('VERIFIED', 'DISPATCHED')).toBe(false);
      expect(canTransitionDeliveryStatus('VERIFIED', 'REJECTED')).toBe(false);
      expect(canTransitionDeliveryStatus('REJECTED', 'VERIFIED')).toBe(false);
    });
  });

  describe('evaluateItemInspection', () => {
    it('identifies exact match, shortage, and surplus quantities accurately', () => {
      const exact = evaluateItemInspection(200, 200);
      expect(exact.status).toBe('MATCH');
      expect(exact.hasDiscrepancy).toBe(false);
      expect(exact.deviation).toBe(0);
      expect(exact.label).toContain('Sesuai');

      const shortage = evaluateItemInspection(200, 185);
      expect(shortage.status).toBe('SHORTAGE');
      expect(shortage.hasDiscrepancy).toBe(true);
      expect(shortage.deviation).toBe(-15);
      expect(shortage.label).toContain('Kurang');

      const surplus = evaluateItemInspection(200, 205);
      expect(surplus.status).toBe('SURPLUS');
      expect(surplus.hasDiscrepancy).toBe(true);
      expect(surplus.deviation).toBe(5);
      expect(surplus.label).toContain('Lebih');
    });
  });

  describe('validateInspectionChecklist', () => {
    it('succeeds when all items are checked and quantities are valid', () => {
      const result = validateInspectionChecklist([
        {
          itemId: 1,
          commodityName: 'Beras Medium',
          unit: 'kg',
          dispatchedQuantity: 200,
          receivedQuantity: 200,
          checked: true,
        },
        {
          itemId: 2,
          commodityName: 'Daging Ayam Ras',
          unit: 'kg',
          dispatchedQuantity: 80,
          receivedQuantity: 78,
          checked: true,
        },
      ]);

      expect(result.success).toBe(true);
      if (result.success) {
        expect(result.hasAnyDiscrepancy).toBe(true);
        expect(result.generatedNote).toContain('Daging Ayam Ras: diterima 78 kg dari 80 kg');
      }
    });

    it('fails when any item is unchecked or has negative received quantity', () => {
      const unchecked = validateInspectionChecklist([
        {
          itemId: 1,
          commodityName: 'Beras Medium',
          unit: 'kg',
          dispatchedQuantity: 200,
          receivedQuantity: 200,
          checked: false,
        },
      ]);
      expect(unchecked.success).toBe(false);

      const negative = validateInspectionChecklist([
        {
          itemId: 1,
          commodityName: 'Beras Medium',
          unit: 'kg',
          dispatchedQuantity: 200,
          receivedQuantity: -5,
          checked: true,
        },
      ]);
      expect(negative.success).toBe(false);
    });
  });

  describe('lookupDeliveryByQrToken & listKitchenDeliveries', () => {
    it('loads a DISPATCHED delivery by raw QR token or verification URL', async () => {
      const token = 'mbg_sbg_20261016_dispatch_9c8b7a6f5e4d3c2b1a0f9e';
      const lookup = await lookupDeliveryByQrToken(
        db,
        `https://kawalkopdes.id/sppg?token=${token}`,
      );

      expect(lookup.success).toBe(true);
      if (lookup.success) {
        expect(lookup.delivery.qrToken).toBe(token);
        expect(lookup.delivery.status).toBe('DISPATCHED');
        expect(lookup.delivery.items.length).toBe(2);
      }
    });

    it('returns a friendly error when QR token is empty or unknown', async () => {
      const empty = await lookupDeliveryByQrToken(db, '   ');
      expect(empty.success).toBe(false);

      const unknown = await lookupDeliveryByQrToken(db, 'mbg_tidak_dikenal_123');
      expect(unknown.success).toBe(false);
      if (!unknown.success) {
        expect(unknown.error).toMatch(/tidak ditemukan/i);
      }
    });

    it('lists deliveries for the SPPG kitchen with DISPATCHED items prioritized', async () => {
      const deliveries = await listKitchenDeliveries(db, 1);
      expect(deliveries.length).toBeGreaterThanOrEqual(2);
      expect(deliveries.some((d) => d.status === 'DISPATCHED')).toBe(true);
      expect(deliveries.every((d) => d.qrToken === '' && d.qrCodeDataUrl === '')).toBe(true);
    });

    it('does not open a delivery addressed to another kitchen', async () => {
      const lookup = await lookupDeliveryByQrToken(
        db,
        'mbg_sbg_20261016_dispatch_9c8b7a6f5e4d3c2b1a0f9e',
        2,
      );
      expect(lookup.success ? '' : lookup.error).toMatch(/bukan dapur anda/i);
    });
  });

  describe('completeDeliveryVerification', () => {
    const TOKEN = 'mbg_sbg_20261016_dispatch_9c8b7a6f5e4d3c2b1a0f9e';

    /** A valid request for the seeded delivery on its way to kitchen 1. */
    async function buildRequest(
      overrides: Partial<CompleteDeliveryVerificationRequest> = {},
    ): Promise<CompleteDeliveryVerificationRequest> {
      const lookup = await lookupDeliveryByQrToken(db, TOKEN, 1);
      if (!lookup.success) throw new Error(lookup.error);
      return {
        role: 'SPPG_STAFF',
        kitchenId: 1,
        deliveryId: lookup.delivery.id,
        qrToken: TOKEN,
        decision: 'ACCEPT',
        receiverName: 'Ibu Siti Aminah (Kepala Dapur SPPG Subang)',
        signOffNote: 'Beras dan ayam segar diterima sesuai standar gizi MBG.',
        photoData: TEST_PHOTO,
        inspectionItems: lookup.delivery.items.map((item) => ({
          itemId: item.id,
          receivedQuantity: item.quantity,
          checked: true,
        })),
        ...overrides,
      };
    }

    async function expectRefused(
      overrides: Partial<CompleteDeliveryVerificationRequest>,
      message: RegExp,
    ) {
      const result = await completeDeliveryVerification(db, await buildRequest(overrides));
      expect(result.success ? 'accepted' : result.error).toMatch(message);
    }

    it('writes an immutable receipt and refuses a second verification', async () => {
      const request = await buildRequest();
      const result = await completeDeliveryVerification(db, request);
      if (!result.success) throw new Error(result.error);

      expect(result.delivery.status).toBe('VERIFIED');
      expect(result.delivery.receiverName).toContain('Ibu Siti Aminah');
      expect(result.delivery.photoPath).toMatch(/^\/uploads\/pod\/[a-f0-9]{64}\.jpg$/);
      expect(result.delivery.signOffNote).toContain('Beras dan ayam segar');

      expect((await completeDeliveryVerification(db, request)).success).toBe(false);
    });

    it('stores received quantities so shortages lower the accepted value', async () => {
      const request = await buildRequest();
      const [rice, chicken] = request.inspectionItems;
      const result = await completeDeliveryVerification(db, {
        ...request,
        inspectionItems: [rice, { ...chicken, receivedQuantity: 78 }],
      });
      if (!result.success) throw new Error(result.error);

      expect(result.delivery.totalValue).toBe(5_580_000);
      expect(result.delivery.receivedValue).toBe(5_580_000 - 2 * 36_000);
      expect(result.delivery.signOffNote).toContain('diterima 78 kg dari 80 kg');
      expect(getPublicTransparencySnapshot(db).kpis.verifiedFundsChanneledIdr).toBe(
        17_213_000 + 5_580_000 - 72_000,
      );
    });

    it('rejects a whole delivery only with a reason and leaves it out of the totals', async () => {
      await expectRefused({ decision: 'REJECT', signOffNote: 'busuk' }, /alasan penolakan/i);

      const result = await completeDeliveryVerification(
        db,
        await buildRequest({ decision: 'REJECT', signOffNote: 'Ayam berbau dan suhu boks tinggi.' }),
      );
      if (!result.success) throw new Error(result.error);
      expect(result.delivery.status).toBe('REJECTED');
      expect(result.delivery.receivedValue).toBe(0);

      const { kpis } = getPublicTransparencySnapshot(db);
      expect(kpis.rejectedDeliveriesCount).toBe(1);
      expect(kpis.totalFundsChanneledIdr).toBe(17_213_000);
    });

    it('requires the right role, kitchen, token, receiver, checklist and photo', async () => {
      await expectRefused({ role: 'PUBLIC_OBSERVER' }, /berwenang/i);
      await expectRefused({ deliveryId: 999 }, /tidak ditemukan/i);
      await expectRefused({ kitchenId: 2 }, /dapur sppg lain/i);
      await expectRefused({ qrToken: 'mbg_salah' }, /token qr tidak cocok/i);
      await expectRefused({ receiverName: ' ' }, /petugas penerima/i);
      await expectRefused({ inspectionItems: [] }, /./);
      await expectRefused({ photoData: '   ' }, /belum dilampirkan/i);
      await expectRefused({ photoData: 'data:image/jpeg;base64,AAAA' }, /tidak terbaca/i);
      expect((await listKitchenDeliveries(db, 1)).some((d) => d.status === 'DISPATCHED')).toBe(true);
    });
  });
});
