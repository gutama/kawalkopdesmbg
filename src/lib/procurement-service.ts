import { and, desc, eq } from 'drizzle-orm';
import type { AppDatabase } from '@/db/client';
import { runMigrations } from '@/db/migrate';
import {
  commodities,
  cooperatives,
  deliveries,
  deliveryItems,
  farmers,
  kitchens,
  supplyOffers,
  type Commodity,
  type Cooperative,
  type Delivery,
  type DeliveryStatus,
  type Farmer,
  type Kitchen,
} from '@/db/schema';
import { seedDatabase } from '@/db/seed';
import { appendAuditEvent } from '@/lib/audit';
import { todayInJakarta } from '@/lib/dates';
import {
  calculateLineTotal,
  evaluateFairPrice,
  summarizeProcurementItems,
  validateProcurementInput,
  type FairPriceEvaluation,
  type ProcurementInput,
  type ProcurementSummary,
} from '@/lib/procurement';
import { canPerformAction, type UserRole } from '@/lib/session';

/** Enriched procurement line item with farmer, commodity, and fair-price benchmark evaluation. */
export interface ProcurementLedgerItem {
  readonly id: number;
  readonly deliveryId: number;
  readonly deliveryStatus: DeliveryStatus;
  readonly scheduledDate: string;
  readonly commodityId: number;
  readonly commodityName: string;
  readonly unit: Commodity['unit'];
  readonly benchmarkPrice: number;
  readonly farmerId: number | null;
  readonly farmerName: string;
  readonly farmerVillage: string;
  readonly quantity: number;
  readonly unitPrice: number;
  readonly totalValue: number;
  readonly evaluation: FairPriceEvaluation;
}

/** Open offer from a member farmer, ready to be turned into a purchase. */
export interface OpenSupplyOffer {
  readonly id: number;
  readonly farmerId: number;
  readonly farmerName: string;
  readonly commodityId: number;
  readonly commodityName: string;
  readonly unit: Commodity['unit'];
  readonly quantity: number;
  readonly availableDate: string;
}

/** Complete workspace payload for the Cooperative Procurement & Dispatch portal. */
export interface CooperativeProcurementWorkspace {
  readonly cooperative: Cooperative;
  readonly kitchens: readonly Kitchen[];
  readonly farmers: readonly Farmer[];
  readonly commodities: readonly Commodity[];
  readonly items: readonly ProcurementLedgerItem[];
  readonly openOffers: readonly OpenSupplyOffer[];
  readonly summary: ProcurementSummary;
}

/** Request payload for recording a local farmer produce procurement entry. */
export interface RecordFarmerProcurementRequest extends ProcurementInput {
  readonly role: UserRole;
  /** Supply offer this purchase fulfils; it is marked `ACCEPTED`. */
  readonly offerId?: number | null;
}

/** Result returned when recording a local farmer produce procurement entry. */
export type RecordFarmerProcurementResult =
  | {
      readonly success: true;
      readonly item: ProcurementLedgerItem;
    }
  | {
      readonly success: false;
      readonly error: string;
    };

const initializedDatabases = new WeakSet<AppDatabase>();

/** Applies migrations and loads demo data once per connection before serving requests. */
export function ensureInitializedDatabase(db: AppDatabase): void {
  if (initializedDatabases.has(db)) {
    return;
  }
  runMigrations(db);
  seedDatabase(db);
  initializedDatabases.add(db);
}

/**
 * Loads the procurement workspace for a specific village cooperative, including
 * its affiliated farmers, regional commodity benchmarks, recorded procurement items,
 * and aggregated fairness metrics.
 */
export function getCooperativeProcurementWorkspace(
  db: AppDatabase,
  cooperativeId: number,
): CooperativeProcurementWorkspace {
  const activeCooperative = db
    .select()
    .from(cooperatives)
    .where(eq(cooperatives.id, cooperativeId))
    .get();

  if (!activeCooperative) {
    throw new Error(`Cooperative ${cooperativeId} was not found.`);
  }

  const allKitchens = db.select().from(kitchens).all();
  const coopFarmers = db
    .select()
    .from(farmers)
    .where(eq(farmers.cooperativeId, activeCooperative.id))
    .all();
  const allCommodities = db.select().from(commodities).all();

  const rows = db
    .select({
      id: deliveryItems.id,
      deliveryId: deliveryItems.deliveryId,
      deliveryStatus: deliveries.status,
      scheduledDate: deliveries.scheduledDate,
      commodityId: commodities.id,
      commodityName: commodities.name,
      unit: commodities.unit,
      benchmarkPrice: commodities.benchmarkPrice,
      farmerId: deliveryItems.farmerId,
      farmerName: farmers.name,
      farmerVillage: farmers.village,
      quantity: deliveryItems.quantity,
      unitPrice: deliveryItems.unitPrice,
      totalValue: deliveryItems.totalValue,
    })
    .from(deliveryItems)
    .innerJoin(deliveries, eq(deliveryItems.deliveryId, deliveries.id))
    .innerJoin(commodities, eq(deliveryItems.commodityId, commodities.id))
    .leftJoin(farmers, eq(deliveryItems.farmerId, farmers.id))
    .where(eq(deliveries.cooperativeId, activeCooperative.id))
    .orderBy(desc(deliveryItems.id))
    .all();

  const items: ProcurementLedgerItem[] = rows.map((row) => ({
    id: row.id,
    deliveryId: row.deliveryId,
    deliveryStatus: row.deliveryStatus,
    scheduledDate: row.scheduledDate,
    commodityId: row.commodityId,
    commodityName: row.commodityName,
    unit: row.unit,
    benchmarkPrice: row.benchmarkPrice,
    farmerId: row.farmerId,
    farmerName: row.farmerName ?? 'Gabungan Petani Desa',
    farmerVillage: row.farmerVillage ?? activeCooperative.village,
    quantity: row.quantity,
    unitPrice: row.unitPrice,
    totalValue: row.totalValue,
    evaluation: evaluateFairPrice(row.unitPrice, row.benchmarkPrice),
  }));

  const openOffers = db
    .select({
      id: supplyOffers.id,
      farmerId: farmers.id,
      farmerName: farmers.name,
      commodityId: commodities.id,
      commodityName: commodities.name,
      unit: commodities.unit,
      quantity: supplyOffers.quantity,
      availableDate: supplyOffers.availableDate,
    })
    .from(supplyOffers)
    .innerJoin(farmers, eq(supplyOffers.farmerId, farmers.id))
    .innerJoin(commodities, eq(supplyOffers.commodityId, commodities.id))
    .where(and(eq(farmers.cooperativeId, activeCooperative.id), eq(supplyOffers.status, 'OPEN')))
    .orderBy(supplyOffers.availableDate)
    .all();

  const summary = summarizeProcurementItems(
    items.map((item) => ({
      quantity: item.quantity,
      unitPrice: item.unitPrice,
      benchmarkPrice: item.benchmarkPrice,
    })),
  );

  return {
    cooperative: activeCooperative,
    kitchens: allKitchens,
    farmers: coopFarmers,
    commodities: allCommodities,
    items,
    openOffers,
    summary,
  };
}

/** Finds the cooperative's open procurement pool. */
function findDraftDelivery(db: AppDatabase, cooperativeId: number): Delivery | undefined {
  return db
    .select()
    .from(deliveries)
    .where(and(eq(deliveries.cooperativeId, cooperativeId), eq(deliveries.status, 'DRAFT')))
    .get();
}

/** Opens a new procurement pool, provisionally addressed to a kitchen in the same regency. */
function createDraftDelivery(db: AppDatabase, cooperative: Cooperative): Delivery | null {
  const allKitchens = db.select().from(kitchens).all();
  const kitchen =
    allKitchens.find((candidate) => candidate.regency === cooperative.regency) ?? allKitchens[0];
  if (!kitchen) {
    return null;
  }
  return db
    .insert(deliveries)
    .values({
      cooperativeId: cooperative.id,
      kitchenId: kitchen.id,
      scheduledDate: todayInJakarta(),
      status: 'DRAFT',
      // Replaced by a dispatch token once the pool is sent.
      qrToken: `mbg_draft_${globalThis.crypto.randomUUID()}`,
    })
    .returning()
    .get();
}

/**
 * Records a new commodity procurement from a local farmer into the cooperative's
 * active `DRAFT` delivery pool (creating a `DRAFT` delivery record if none exists).
 */
export function recordFarmerProcurement(
  db: AppDatabase,
  request: RecordFarmerProcurementRequest,
): RecordFarmerProcurementResult {
  if (!canPerformAction(request.role, 'RECORD_PROCUREMENT')) {
    return {
      success: false,
      error:
        'Hanya Pengurus Koperasi (KOPERASI_ADMIN) yang dapat mencatat pengadaan hasil tani.',
    };
  }

  const validation = validateProcurementInput(request);
  if (!validation.success) {
    return validation;
  }

  const { cooperativeId, farmerId, commodityId, quantity, unitPrice } = validation.data;

  const cooperative = db
    .select()
    .from(cooperatives)
    .where(eq(cooperatives.id, cooperativeId))
    .get();
  if (!cooperative) {
    return { success: false, error: 'Data koperasi tidak ditemukan.' };
  }

  const farmer = db.select().from(farmers).where(eq(farmers.id, farmerId)).get();
  if (!farmer || farmer.cooperativeId !== cooperative.id) {
    return {
      success: false,
      error: 'Petani yang dipilih tidak terdaftar pada koperasi ini.',
    };
  }

  const commodity = db
    .select()
    .from(commodities)
    .where(eq(commodities.id, commodityId))
    .get();
  if (!commodity) {
    return { success: false, error: 'Komoditas pangan tidak ditemukan.' };
  }

  const offerId = request.offerId ?? null;
  if (offerId !== null) {
    const offer = db.select().from(supplyOffers).where(eq(supplyOffers.id, offerId)).get();
    if (
      !offer ||
      offer.status !== 'OPEN' ||
      offer.farmerId !== farmer.id ||
      offer.commodityId !== commodity.id
    ) {
      return { success: false, error: 'Tawaran panen sudah tidak berlaku atau tidak cocok.' };
    }
  }

  const totalValue = calculateLineTotal(quantity, unitPrice);
  const evaluation = evaluateFairPrice(unitPrice, commodity.benchmarkPrice);

  const recorded = db.$client
    .transaction(() => {
      const targetDelivery =
        findDraftDelivery(db, cooperative.id) ?? createDraftDelivery(db, cooperative);
      if (!targetDelivery) {
        return null;
      }

      const insertedItem = db
        .insert(deliveryItems)
        .values({
          deliveryId: targetDelivery.id,
          commodityId: commodity.id,
          farmerId: farmer.id,
          quantity,
          unitPrice,
          totalValue,
        })
        .returning()
        .get();

      if (offerId !== null) {
        db.update(supplyOffers)
          .set({ status: 'ACCEPTED' })
          .where(eq(supplyOffers.id, offerId))
          .run();
      }

      appendAuditEvent(db, {
        action: 'PROCUREMENT_RECORDED',
        entityType: 'delivery_item',
        entityId: insertedItem.id,
        actorRole: request.role,
        payload: {
          cooperativeId: cooperative.id,
          commodityId: commodity.id,
          quantity,
          unitPrice,
          benchmarkPrice: commodity.benchmarkPrice,
        },
      });
      return { targetDelivery, insertedItem };
    })
    .immediate();

  if (!recorded) {
    return { success: false, error: 'Belum ada Dapur SPPG tujuan yang terdaftar.' };
  }
  const { targetDelivery, insertedItem } = recorded;

  return {
    success: true,
    item: {
      id: insertedItem.id,
      deliveryId: targetDelivery.id,
      deliveryStatus: targetDelivery.status,
      scheduledDate: targetDelivery.scheduledDate,
      commodityId: commodity.id,
      commodityName: commodity.name,
      unit: commodity.unit,
      benchmarkPrice: commodity.benchmarkPrice,
      farmerId: farmer.id,
      farmerName: farmer.name,
      farmerVillage: farmer.village,
      quantity: insertedItem.quantity,
      unitPrice: insertedItem.unitPrice,
      totalValue: insertedItem.totalValue,
      evaluation,
    },
  };
}
