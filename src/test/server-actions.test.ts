// @vitest-environment node
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { closeDatabase, getDatabase } from '@/db/client';
import { communityReports } from '@/db/schema';
import { loadPublicTransparencySnapshotAction, switchRoleAction } from '@/app/actions';
import {
  createDeliveryDispatchAction,
  dispatchProcurementPoolAction,
  recordFarmerProcurementAction,
} from '@/app/koperasi/actions';
import {
  loadPublicWhistleblowerSnapshotAction,
  submitCommunityReportAction,
  triageCommunityReportAction,
} from '@/app/laporan/actions';
import { answerPurchaseAction, offerSupplyAction } from '@/app/petani/actions';
import {
  completeDeliveryVerificationAction,
  lookupDeliveryByQrTokenAction,
} from '@/app/sppg/actions';
import { todayInJakarta } from '@/lib/dates';
import { SESSION_COOKIE_NAME, type UserRole } from '@/lib/session';
import { TEST_PHOTO } from './helpers/photo';

process.env.DATABASE_URL = ':memory:';

const cookieJar = vi.hoisted(() => new Map<string, string>());
vi.mock('next/headers', () => ({
  cookies: async () => ({
    get: (name: string) => {
      const value = cookieJar.get(name);
      return value === undefined ? undefined : { name, value };
    },
    set: (name: string, value: string) => cookieJar.set(name, value),
  }),
}));
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));

const SEEDED_TOKEN = 'mbg_sbg_20261016_dispatch_9c8b7a6f5e4d3c2b1a0f9e';
const purchase = {
  role: 'KOPERASI_ADMIN',
  cooperativeId: 1,
  farmerId: 1,
  commodityId: 1,
  quantity: 100,
  unitPrice: 13500,
} as const;

describe('Server Actions take identity from the session, not the request', () => {
  beforeEach(() => {
    closeDatabase();
    cookieJar.clear();
  });
  afterAll(() => closeDatabase());

  it('ignores a role claimed by the browser', async () => {
    expect((await recordFarmerProcurementAction(purchase)).success).toBe(false);
    expect(
      (
        await createDeliveryDispatchAction({
          ...purchase,
          kitchenId: 1,
          scheduledDate: todayInJakarta(),
          items: [purchase],
        })
      ).success,
    ).toBe(false);
    expect((await lookupDeliveryByQrTokenAction(SEEDED_TOKEN)).success).toBe(false);
    expect(
      (await offerSupplyAction({ commodityId: 1, quantity: 5, availableDate: todayInJakarta() }))
        .success,
    ).toBe(false);
    expect((await answerPurchaseAction({ itemId: 1, status: 'CONFIRMED' })).success).toBe(false);
    expect(
      (
        await triageCommunityReportAction({
          role: 'KOPERASI_ADMIN',
          reportId: 2,
          newStatus: 'SELESAI',
          responseNote: 'Menutup laporan tanpa hak.',
          respondedBy: 'Penyusup',
        })
      ).success,
    ).toBe(false);
  });

  it('falls back to the public role for an unknown one', async () => {
    await switchRoleAction('SUPER_ADMIN' as UserRole);
    expect(cookieJar.get(SESSION_COOKIE_NAME)).not.toBe('SUPER_ADMIN');
    expect((await recordFarmerProcurementAction(purchase)).success).toBe(false);
  });

  it('uses the session cooperative instead of the one in the request', async () => {
    await switchRoleAction('KOPERASI_ADMIN');
    // Farmer 3 belongs to cooperative 2; the session is cooperative 1.
    expect(
      (await recordFarmerProcurementAction({ ...purchase, cooperativeId: 2, farmerId: 3 })).success,
    ).toBe(false);
    // Delivery 4 is cooperative 2's pool.
    expect(
      (
        await dispatchProcurementPoolAction({
          role: 'KOPERASI_ADMIN',
          cooperativeId: 2,
          deliveryId: 4,
          kitchenId: 1,
          scheduledDate: todayInJakarta(),
        })
      ).success,
    ).toBe(false);
  });

  it('carries goods from offer to receipt across the roles', async () => {
    await switchRoleAction('FARMER');
    expect(
      (await offerSupplyAction({ commodityId: 1, quantity: 100, availableDate: todayInJakarta() }))
        .success,
    ).toBe(true);

    await switchRoleAction('KOPERASI_ADMIN');
    const recorded = await recordFarmerProcurementAction({ ...purchase, offerId: 1 });
    if (!recorded.success) throw new Error(recorded.error);
    const sent = await dispatchProcurementPoolAction({
      role: 'KOPERASI_ADMIN',
      cooperativeId: 1,
      deliveryId: recorded.item.deliveryId,
      kitchenId: 1,
      scheduledDate: todayInJakarta(),
    });
    if (!sent.success) throw new Error(sent.error);

    await switchRoleAction('SPPG_STAFF');
    expect((await lookupDeliveryByQrTokenAction(sent.dispatch.qrToken)).success).toBe(true);
    const received = await completeDeliveryVerificationAction({
      role: 'SPPG_STAFF',
      kitchenId: 1,
      deliveryId: sent.dispatch.id,
      qrToken: sent.dispatch.qrToken,
      decision: 'ACCEPT',
      receiverName: 'Ibu Siti Aminah',
      photoData: TEST_PHOTO,
      inspectionItems: sent.dispatch.items.map((item) => ({
        itemId: item.id,
        receivedQuantity: item.quantity,
        checked: true,
      })),
    });
    expect(received.success).toBe(true);

    await switchRoleAction('FARMER');
    expect(
      (await answerPurchaseAction({ itemId: recorded.item.id, status: 'CONFIRMED' })).success,
    ).toBe(true);
    const { kpis } = await loadPublicTransparencySnapshotAction();
    expect(kpis.verifiedDeliveriesCount).toBe(3);
  });

  it('signs a follow-up with the session identity and keeps contacts private', async () => {
    const submitted = await submitCommunityReportAction({
      role: 'PUBLIC_OBSERVER',
      category: 'KUALITAS_PANGAN',
      severity: 'HIGH',
      reporterRoleLabel: 'Warga / Orang Tua Siswa',
      reporterContact: '081234567890',
      isAnonymous: true,
      deliveryId: 1,
      title: 'Beras tercampur kerikil',
      description: 'Ditemukan kerikil di dua karung beras pagi ini.',
      photoData: TEST_PHOTO,
    });
    if (!submitted.success) throw new Error(submitted.error);

    await switchRoleAction('KOPERASI_ADMIN');
    const triaged = await triageCommunityReportAction({
      role: 'KOPERASI_ADMIN',
      reportId: submitted.report.id,
      newStatus: 'SELESAI',
      responseNote: 'Dua karung sudah diganti.',
      respondedBy: 'Nama Palsu',
    });
    expect(triaged.success && triaged.report.respondedBy).toContain('Pak Tatang Ruhiyat');

    const board = JSON.stringify(await loadPublicWhistleblowerSnapshotAction());
    expect(board).not.toContain('081234567890');
    expect(getDatabase().select().from(communityReports).all().at(-1)?.reporterContact).toBe(
      '081234567890',
    );
  });
});
