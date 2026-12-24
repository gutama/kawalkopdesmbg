import { desc, eq } from 'drizzle-orm';
import type { AppDatabase } from '@/db/client';
import {
  commodities,
  cooperatives,
  deliveries,
  deliveryItems,
  farmers,
  purchaseConfirmations,
  supplyOffers,
  type Commodity,
  type ConfirmationStatus,
  type DeliveryStatus,
  type SupplyOfferStatus,
} from '@/db/schema';
import { appendAuditEvent } from '@/lib/audit';
import { isCalendarDate, todayInJakarta } from '@/lib/dates';
import { evaluateFairPrice, type FairPriceEvaluation } from '@/lib/procurement';
import { canPerformAction, type UserRole } from '@/lib/session';

/** A purchase the cooperative recorded, as seen by the farmer who supplied it. */
export interface FarmerPurchase {
  readonly itemId: number;
  readonly scheduledDate: string;
  readonly deliveryStatus: DeliveryStatus;
  readonly commodityName: string;
  readonly unit: Commodity['unit'];
  readonly quantity: number;
  readonly unitPrice: number;
  readonly totalValue: number;
  readonly evaluation: FairPriceEvaluation;
  readonly confirmation: { readonly status: ConfirmationStatus; readonly note: string | null } | null;
}

/** A supply offer made by the farmer. */
export interface FarmerOffer {
  readonly id: number;
  readonly commodityName: string;
  readonly unit: Commodity['unit'];
  readonly quantity: number;
  readonly availableDate: string;
  readonly status: SupplyOfferStatus;
}

/** Everything shown on the farmer portal. */
export interface FarmerWorkspace {
  readonly farmerName: string;
  readonly village: string;
  readonly cooperativeName: string;
  readonly purchases: readonly FarmerPurchase[];
  readonly offers: readonly FarmerOffer[];
  readonly commodities: readonly Commodity[];
}

/** Result of a farmer action. */
export type FarmerActionResult =
  | { readonly success: true }
  | { readonly success: false; readonly error: string };

/** Request to offer produce to the farmer's cooperative. */
export interface OfferSupplyRequest {
  readonly role: UserRole;
  readonly farmerId: number;
  readonly commodityId: number;
  readonly quantity: number;
  readonly availableDate: string;
}

/** Request to confirm or dispute a recorded purchase. */
export interface AnswerPurchaseRequest {
  readonly role: UserRole;
  readonly farmerId: number;
  readonly itemId: number;
  readonly status: ConfirmationStatus;
  readonly note?: string;
}

/** Loads the farmer's own purchases and offers plus current benchmark prices. */
export function getFarmerWorkspace(db: AppDatabase, farmerId: number): FarmerWorkspace {
  const farmer = db
    .select({
      name: farmers.name,
      village: farmers.village,
      cooperativeName: cooperatives.name,
    })
    .from(farmers)
    .innerJoin(cooperatives, eq(farmers.cooperativeId, cooperatives.id))
    .where(eq(farmers.id, farmerId))
    .get();
  if (!farmer) {
    throw new Error(`Farmer ${farmerId} was not found.`);
  }

  const purchases = db
    .select({
      itemId: deliveryItems.id,
      scheduledDate: deliveries.scheduledDate,
      deliveryStatus: deliveries.status,
      commodityName: commodities.name,
      unit: commodities.unit,
      benchmarkPrice: commodities.benchmarkPrice,
      quantity: deliveryItems.quantity,
      unitPrice: deliveryItems.unitPrice,
      totalValue: deliveryItems.totalValue,
      confirmationStatus: purchaseConfirmations.status,
      confirmationNote: purchaseConfirmations.note,
    })
    .from(deliveryItems)
    .innerJoin(deliveries, eq(deliveryItems.deliveryId, deliveries.id))
    .innerJoin(commodities, eq(deliveryItems.commodityId, commodities.id))
    .leftJoin(purchaseConfirmations, eq(purchaseConfirmations.deliveryItemId, deliveryItems.id))
    .where(eq(deliveryItems.farmerId, farmerId))
    .orderBy(desc(deliveryItems.id))
    .all()
    .map(({ benchmarkPrice, confirmationStatus, confirmationNote, ...purchase }) => ({
      ...purchase,
      evaluation: evaluateFairPrice(purchase.unitPrice, benchmarkPrice),
      confirmation: confirmationStatus
        ? { status: confirmationStatus, note: confirmationNote }
        : null,
    }));

  const offers = db
    .select({
      id: supplyOffers.id,
      commodityName: commodities.name,
      unit: commodities.unit,
      quantity: supplyOffers.quantity,
      availableDate: supplyOffers.availableDate,
      status: supplyOffers.status,
    })
    .from(supplyOffers)
    .innerJoin(commodities, eq(supplyOffers.commodityId, commodities.id))
    .where(eq(supplyOffers.farmerId, farmerId))
    .orderBy(desc(supplyOffers.id))
    .all();

  return {
    farmerName: farmer.name,
    village: farmer.village,
    cooperativeName: farmer.cooperativeName,
    purchases,
    offers,
    commodities: db.select().from(commodities).all(),
  };
}

/** Registers produce the farmer wants to sell to their cooperative. */
export function offerSupply(db: AppDatabase, request: OfferSupplyRequest): FarmerActionResult {
  if (!canPerformAction(request.role, 'OFFER_SUPPLY')) {
    return { success: false, error: 'Hanya petani anggota yang dapat menawarkan hasil panen.' };
  }
  const quantity = Math.round(Number(request.quantity) * 100) / 100;
  if (!Number.isFinite(quantity) || quantity <= 0) {
    return { success: false, error: 'Jumlah panen harus lebih dari 0.' };
  }
  const availableDate = String(request.availableDate ?? '').trim();
  if (!isCalendarDate(availableDate) || availableDate < todayInJakarta()) {
    return { success: false, error: 'Tanggal siap panen harus hari ini atau setelahnya.' };
  }
  const commodity = db
    .select({ id: commodities.id })
    .from(commodities)
    .where(eq(commodities.id, Number(request.commodityId)))
    .get();
  if (!commodity) {
    return { success: false, error: 'Komoditas pangan tidak ditemukan.' };
  }

  db.insert(supplyOffers)
    .values({ farmerId: request.farmerId, commodityId: commodity.id, quantity, availableDate })
    .run();
  return { success: true };
}

/** Records the farmer's one-time answer to a purchase receipt. */
export function answerPurchase(db: AppDatabase, request: AnswerPurchaseRequest): FarmerActionResult {
  if (!canPerformAction(request.role, 'CONFIRM_PURCHASE')) {
    return { success: false, error: 'Hanya petani pemasok yang dapat menjawab nota pembelian.' };
  }
  if (request.status !== 'CONFIRMED' && request.status !== 'DISPUTED') {
    return { success: false, error: 'Jawaban nota tidak valid.' };
  }
  const note = String(request.note ?? '').trim();
  if (request.status === 'DISPUTED' && note.length < 10) {
    return { success: false, error: 'Ceritakan apa yang tidak sesuai, minimal 10 karakter.' };
  }

  const item = db
    .select()
    .from(deliveryItems)
    .where(eq(deliveryItems.id, Number(request.itemId)))
    .get();
  if (!item || item.farmerId !== request.farmerId) {
    return { success: false, error: 'Nota pembelian tidak ditemukan.' };
  }

  return db.$client
    .transaction((): FarmerActionResult => {
      const inserted = db
        .insert(purchaseConfirmations)
        .values({ deliveryItemId: item.id, status: request.status, note: note || null })
        .onConflictDoNothing()
        .run();
      if (inserted.changes === 0) {
        return { success: false, error: 'Nota ini sudah pernah Anda jawab.' };
      }
      appendAuditEvent(db, {
        action: request.status === 'CONFIRMED' ? 'PURCHASE_CONFIRMED' : 'PURCHASE_DISPUTED',
        entityType: 'delivery_item',
        entityId: item.id,
        actorRole: request.role,
        payload: { quantity: item.quantity, unitPrice: item.unitPrice },
      });
      return { success: true };
    })
    .immediate();
}
