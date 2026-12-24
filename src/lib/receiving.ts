import { and, desc, eq, ne } from 'drizzle-orm';
import type { AppDatabase } from '@/db/client';
import {
  deliveries,
  deliveryItems,
  proofOfDelivery,
  type DeliveryStatus,
} from '@/db/schema';
import { appendAuditEvent, digestDeliveryRecord } from '@/lib/audit';
import {
  extractQrToken,
  getDeliveryPassById,
  type DeliveryPassView,
} from '@/lib/dispatch';
import {
  PhotoValidationError,
  decodePhotoDataUrl,
  getPhotoStorage,
  type PhotoStorage,
} from '@/lib/photo-storage';
import {
  validateInspectionChecklist,
  type ItemInspectionInput,
} from '@/lib/receiving-checklist';
import { canPerformAction, type UserRole } from '@/lib/session';

export * from '@/lib/receiving-checklist';

/** Most recent deliveries shown in a kitchen's receiving queue. */
const KITCHEN_QUEUE_LIMIT = 50;

/** Shortest explanation accepted when a kitchen refuses a delivery. */
const MIN_REJECTION_REASON_LENGTH = 10;

/** Allowed forward state transitions for a delivery dispatch. */
const VALID_STATUS_TRANSITIONS: Record<DeliveryStatus, readonly DeliveryStatus[]> = {
  DRAFT: ['DISPATCHED'],
  DISPATCHED: ['VERIFIED', 'REJECTED'],
  VERIFIED: [],
  REJECTED: [],
};

/** Lookup outcome when searching for a delivery by QR token. */
export type DeliveryLookupResult =
  | { readonly success: true; readonly delivery: DeliveryPassView }
  | { readonly success: false; readonly error: string };

/** One line of the kitchen's inspection. Everything else is read from the database. */
export type InspectedItem = Pick<ItemInspectionInput, 'itemId' | 'receivedQuantity' | 'checked'>;

/** Request payload for completing the two-way SPPG receiving handshake. */
export interface CompleteDeliveryVerificationRequest {
  readonly role: UserRole;
  /** Kitchen the staff member works for; must be the delivery's destination. */
  readonly kitchenId: number;
  readonly deliveryId: number;
  /** Token scanned from the driver's Surat Jalan, proving the goods are present. */
  readonly qrToken: string;
  /** `REJECT` refuses the whole delivery and requires a reason in `signOffNote`. */
  readonly decision: 'ACCEPT' | 'REJECT';
  readonly receiverName: string;
  readonly signOffNote?: string;
  /** Compressed photo as a JPEG data URL. */
  readonly photoData: string;
  readonly inspectionItems: readonly InspectedItem[];
}

/** Result returned when completing the receiving handshake. */
export type CompleteDeliveryVerificationResult =
  | { readonly success: true; readonly delivery: DeliveryPassView }
  | { readonly success: false; readonly error: string };

/**
 * Checks whether a delivery can legally transition from `currentStatus` to `targetStatus`.
 * Once `VERIFIED` or `REJECTED`, the delivery is in an immutable terminal state.
 */
export function canTransitionDeliveryStatus(
  currentStatus: DeliveryStatus,
  targetStatus: DeliveryStatus,
): boolean {
  return VALID_STATUS_TRANSITIONS[currentStatus].includes(targetStatus);
}

/**
 * Records the kitchen's inspection as an immutable receipt and moves the
 * delivery from `DISPATCHED` to `VERIFIED` or `REJECTED`.
 *
 * Dispatched quantities come from the database, so the browser can only state
 * what arrived, never what was sent.
 */
export async function completeDeliveryVerification(
  db: AppDatabase,
  request: CompleteDeliveryVerificationRequest,
  storage: PhotoStorage = getPhotoStorage(),
): Promise<CompleteDeliveryVerificationResult> {
  const fail = (error: string): CompleteDeliveryVerificationResult => ({ success: false, error });

  if (!canPerformAction(request.role, 'VERIFY_DELIVERY')) {
    return fail(
      'Hanya Petugas Dapur SPPG (SPPG_STAFF) yang berwenang mengesahkan Bukti Terima pengiriman.',
    );
  }

  const delivery = db
    .select()
    .from(deliveries)
    .where(eq(deliveries.id, request.deliveryId))
    .get();
  if (!delivery) {
    return fail('Data pengiriman Surat Jalan tidak ditemukan.');
  }
  if (delivery.kitchenId !== request.kitchenId) {
    return fail('Pengiriman ini ditujukan ke Dapur SPPG lain.');
  }
  if (extractQrToken(request.qrToken) !== delivery.qrToken) {
    return fail('Token QR tidak cocok. Yuk pindai QR pada Surat Jalan yang dibawa pengemudi.');
  }

  const isRejection = request.decision === 'REJECT';
  const nextStatus: DeliveryStatus = isRejection ? 'REJECTED' : 'VERIFIED';
  if (!canTransitionDeliveryStatus(delivery.status, nextStatus)) {
    return fail(
      `Pengiriman berstatus ${delivery.status} tidak dapat diperiksa ulang karena sudah bersifat permanen.`,
    );
  }

  const receiverName = String(request.receiverName ?? '').trim();
  if (receiverName.length < 3) {
    return fail('Masukkan nama lengkap & jabatan petugas penerima di Dapur SPPG.');
  }

  const note = String(request.signOffNote ?? '').trim();
  if (isRejection && note.length < MIN_REJECTION_REASON_LENGTH) {
    return fail('Tuliskan alasan penolakan minimal 10 karakter agar koperasi bisa memperbaiki.');
  }

  const passBefore = await getDeliveryPassById(db, delivery.id);
  const inspectedById = new Map(
    (request.inspectionItems ?? []).map((item) => [item.itemId, item]),
  );
  const checklistItems = (passBefore?.items ?? []).map((item) => ({
    itemId: item.id,
    commodityName: item.commodityName,
    unit: item.unit,
    dispatchedQuantity: item.quantity,
    receivedQuantity: Number(inspectedById.get(item.id)?.receivedQuantity ?? Number.NaN),
    checked: inspectedById.get(item.id)?.checked === true,
  }));

  let signOffNote = note;
  if (!isRejection) {
    const checklist = validateInspectionChecklist(checklistItems);
    if (!checklist.success) {
      return checklist;
    }
    signOffNote = note ? `${note} (${checklist.generatedNote})` : checklist.generatedNote;
  }

  const photoData = String(request.photoData ?? '').trim();
  if (!photoData) {
    return fail(
      'Foto bukti komoditas belum dilampirkan. Yuk ambil atau unggah foto terlebih dahulu.',
    );
  }
  let photoPath: string;
  try {
    photoPath = storage.save('pod', decodePhotoDataUrl(photoData));
  } catch (error) {
    if (error instanceof PhotoValidationError) {
      return fail(error.message);
    }
    throw error;
  }

  const recorded = db.$client
    .transaction(() => {
      // Re-check inside the write lock so two devices cannot sign the same delivery.
      const current = db
        .select({ status: deliveries.status })
        .from(deliveries)
        .where(eq(deliveries.id, delivery.id))
        .get();
      if (!current || !canTransitionDeliveryStatus(current.status, nextStatus)) {
        return false;
      }

      // Items are locked by a trigger once the delivery is final, so write them first.
      for (const item of checklistItems) {
        db.update(deliveryItems)
          .set({ receivedQuantity: isRejection ? 0 : item.receivedQuantity })
          .where(eq(deliveryItems.id, item.itemId))
          .run();
      }
      db.insert(proofOfDelivery)
        .values({ deliveryId: delivery.id, receiverName, verifiedAt: new Date(), signOffNote, photoPath })
        .run();
      db.update(deliveries)
        .set({ status: nextStatus, updatedAt: new Date() })
        .where(eq(deliveries.id, delivery.id))
        .run();

      appendAuditEvent(db, {
        action: isRejection ? 'DELIVERY_REJECTED' : 'DELIVERY_VERIFIED',
        entityType: 'delivery',
        entityId: delivery.id,
        actorRole: request.role,
        payload: {
          cooperativeId: delivery.cooperativeId,
          kitchenId: delivery.kitchenId,
          photoPath,
          recordDigest: digestDeliveryRecord(db, delivery.id),
        },
      });
      return true;
    })
    .immediate();

  if (!recorded) {
    return fail('Pengiriman ini baru saja disahkan dari perangkat lain.');
  }

  const updatedPass = await getDeliveryPassById(db, delivery.id);
  return updatedPass
    ? { success: true, delivery: updatedPass }
    : fail('Gagal memuat tanda terima pengiriman.');
}

/**
 * Looks up a delivery dispatch by its QR token (or verification URL containing the token)
 * so the SPPG receiving team can inspect its items. When `kitchenId` is given,
 * deliveries addressed to another kitchen are refused.
 */
export async function lookupDeliveryByQrToken(
  db: AppDatabase,
  rawInput: string,
  kitchenId?: number,
): Promise<DeliveryLookupResult> {
  const token = extractQrToken(rawInput);
  if (!token) {
    return {
      success: false,
      error: 'Masukkan atau pindai kode token QR Surat Jalan terlebih dahulu.',
    };
  }

  const found = db
    .select({ id: deliveries.id })
    .from(deliveries)
    .where(eq(deliveries.qrToken, token))
    .get();

  if (!found) {
    return {
      success: false,
      error: `Surat Jalan dengan token "${token}" tidak ditemukan. Pastikan kode QR benar.`,
    };
  }

  const pass = await getDeliveryPassById(db, found.id);
  if (!pass) {
    return {
      success: false,
      error: 'Data Surat Jalan tidak dapat dimuat.',
    };
  }

  if (kitchenId !== undefined && pass.kitchenId !== kitchenId) {
    return {
      success: false,
      error: `Surat Jalan ini ditujukan ke ${pass.kitchenName}, bukan dapur Anda.`,
    };
  }

  return {
    success: true,
    delivery: pass,
  };
}

/**
 * Lists deliveries headed to an SPPG kitchen, `DISPATCHED` first. QR tokens are
 * left out on purpose: staff must get them from the driver's Surat Jalan.
 */
export async function listKitchenDeliveries(
  db: AppDatabase,
  kitchenId: number,
): Promise<DeliveryPassView[]> {
  const rows = db
    .select({ id: deliveries.id })
    .from(deliveries)
    .where(and(eq(deliveries.kitchenId, kitchenId), ne(deliveries.status, 'DRAFT')))
    .orderBy(desc(deliveries.id))
    .limit(KITCHEN_QUEUE_LIMIT)
    .all();

  const passes: DeliveryPassView[] = [];
  for (const row of rows) {
    const pass = await getDeliveryPassById(db, row.id);
    if (pass) {
      passes.push({ ...pass, qrToken: '', qrCodeDataUrl: '' });
    }
  }

  return passes.sort(
    (a, b) => Number(b.status === 'DISPATCHED') - Number(a.status === 'DISPATCHED') || b.id - a.id,
  );
}
