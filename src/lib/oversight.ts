import { asc, desc, eq } from 'drizzle-orm';
import type { AppDatabase } from '@/db/client';
import {
  commodities,
  communityReports,
  cooperatives,
  deliveries,
  deliveryItems,
  farmers,
  purchaseConfirmations,
} from '@/db/schema';
import {
  listRecentAuditEvents,
  verifyAuditChain,
  type AuditChainStatus,
} from '@/lib/audit';
import { calculateLineTotal, evaluateFairPrice } from '@/lib/procurement';

/** Compliance figures for one cooperative. */
export interface CooperativeCompliance {
  readonly cooperativeId: number;
  readonly cooperativeName: string;
  readonly regency: string;
  readonly verifiedDeliveries: number;
  readonly inTransitDeliveries: number;
  readonly rejectedDeliveries: number;
  /** Rupiah value of goods sent, whatever the outcome. */
  readonly dispatchedValue: number;
  /** Rupiah value of goods kitchens accepted. */
  readonly acceptedValue: number;
  /** Accepted lines where less arrived than was sent. */
  readonly shortageLines: number;
  /** Purchases priced under 95% of the benchmark, drafts included. */
  readonly belowBenchmarkLines: number;
  readonly disputedPurchases: number;
  readonly unresolvedReports: number;
}

/** A purchase the farmer says is wrong. */
export interface DisputedPurchase {
  readonly itemId: number;
  readonly cooperativeName: string;
  readonly farmerName: string;
  readonly commodityName: string;
  readonly unit: string;
  readonly quantity: number;
  readonly unitPrice: number;
  readonly note: string | null;
}

/** Audit event as shown to oversight. */
export interface AuditEventView {
  readonly id: number;
  readonly action: string;
  readonly entityType: string;
  readonly entityId: number;
  readonly actorRole: string;
  readonly occurredAt: string;
  readonly hash: string;
}

/** Everything shown on the oversight portal. */
export interface OversightReport {
  readonly chain: AuditChainStatus;
  readonly events: readonly AuditEventView[];
  readonly compliance: readonly CooperativeCompliance[];
  readonly disputes: readonly DisputedPurchase[];
}

/** Builds the compliance table, dispute list and audit log for oversight bodies. */
export function getOversightReport(db: AppDatabase): OversightReport {
  const deliveryRows = db.select().from(deliveries).all();
  const statusById = new Map(deliveryRows.map((delivery) => [delivery.id, delivery.status]));
  const reports = db.select().from(communityReports).all();

  const lines = db
    .select({
      deliveryId: deliveryItems.deliveryId,
      itemId: deliveryItems.id,
      cooperativeId: deliveries.cooperativeId,
      cooperativeName: cooperatives.name,
      farmerName: farmers.name,
      commodityName: commodities.name,
      unit: commodities.unit,
      benchmarkPrice: commodities.benchmarkPrice,
      quantity: deliveryItems.quantity,
      receivedQuantity: deliveryItems.receivedQuantity,
      unitPrice: deliveryItems.unitPrice,
      totalValue: deliveryItems.totalValue,
      confirmation: purchaseConfirmations.status,
      note: purchaseConfirmations.note,
    })
    .from(deliveryItems)
    .innerJoin(deliveries, eq(deliveryItems.deliveryId, deliveries.id))
    .innerJoin(cooperatives, eq(deliveries.cooperativeId, cooperatives.id))
    .innerJoin(commodities, eq(deliveryItems.commodityId, commodities.id))
    .leftJoin(farmers, eq(deliveryItems.farmerId, farmers.id))
    .leftJoin(purchaseConfirmations, eq(purchaseConfirmations.deliveryItemId, deliveryItems.id))
    .orderBy(desc(deliveryItems.id))
    .all();

  const compliance = db
    .select()
    .from(cooperatives)
    .orderBy(asc(cooperatives.id))
    .all()
    .map((cooperative): CooperativeCompliance => {
      const ownDeliveries = deliveryRows.filter((row) => row.cooperativeId === cooperative.id);
      const countStatus = (status: string) =>
        ownDeliveries.filter((row) => row.status === status).length;
      const ownLines = lines.filter((line) => line.cooperativeId === cooperative.id);
      const sentLines = ownLines.filter((line) => statusById.get(line.deliveryId) !== 'DRAFT');
      const acceptedLines = ownLines.filter(
        (line) => statusById.get(line.deliveryId) === 'VERIFIED',
      );

      return {
        cooperativeId: cooperative.id,
        cooperativeName: cooperative.name,
        regency: cooperative.regency,
        verifiedDeliveries: countStatus('VERIFIED'),
        inTransitDeliveries: countStatus('DISPATCHED'),
        rejectedDeliveries: countStatus('REJECTED'),
        dispatchedValue: sentLines.reduce((sum, line) => sum + line.totalValue, 0),
        acceptedValue: acceptedLines.reduce(
          (sum, line) =>
            sum + calculateLineTotal(line.receivedQuantity ?? line.quantity, line.unitPrice),
          0,
        ),
        shortageLines: acceptedLines.filter(
          (line) => line.receivedQuantity !== null && line.receivedQuantity < line.quantity,
        ).length,
        belowBenchmarkLines: ownLines.filter(
          (line) => evaluateFairPrice(line.unitPrice, line.benchmarkPrice).status === 'BELOW_BENCHMARK',
        ).length,
        disputedPurchases: ownLines.filter((line) => line.confirmation === 'DISPUTED').length,
        unresolvedReports: reports.filter(
          (report) => report.cooperativeId === cooperative.id && report.status !== 'SELESAI',
        ).length,
      };
    });

  return {
    chain: verifyAuditChain(db),
    events: listRecentAuditEvents(db).map(
      ({ id, action, entityType, entityId, actorRole, occurredAt, hash }) => ({
        id,
        action,
        entityType,
        entityId,
        actorRole,
        occurredAt,
        hash,
      }),
    ),
    compliance,
    disputes: lines
      .filter((line) => line.confirmation === 'DISPUTED')
      .map((line) => ({
        itemId: line.itemId,
        cooperativeName: line.cooperativeName,
        farmerName: line.farmerName ?? 'Gabungan Petani Desa',
        commodityName: line.commodityName,
        unit: line.unit,
        quantity: line.quantity,
        unitPrice: line.unitPrice,
        note: line.note,
      })),
  };
}
