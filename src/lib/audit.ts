import { createHash } from 'node:crypto';
import { asc, desc, eq } from 'drizzle-orm';
import type { AppDatabase } from '@/db/client';
import { auditEvents, deliveries, deliveryItems, proofOfDelivery, type AuditEvent } from '@/db/schema';
import type { UserRole } from '@/lib/session';

/** Transactions recorded in the audit log. */
export type AuditAction =
  | 'PROCUREMENT_RECORDED'
  | 'DISPATCH_CREATED'
  | 'DELIVERY_VERIFIED'
  | 'DELIVERY_REJECTED'
  | 'PURCHASE_CONFIRMED'
  | 'PURCHASE_DISPUTED'
  | 'REPORT_SUBMITTED'
  | 'REPORT_TRIAGED';

/** Facts about one transaction. Payloads are shown to auditors, so never put personal data in them. */
export interface AuditEntry {
  readonly action: AuditAction;
  readonly entityType: 'delivery' | 'delivery_item' | 'community_report';
  readonly entityId: number;
  readonly actorRole: UserRole;
  readonly payload: Readonly<Record<string, string | number | boolean | null>>;
}

/** Result of re-computing the whole hash chain. */
export type AuditChainStatus =
  | { readonly valid: true; readonly eventCount: number; readonly headHash: string }
  | {
      readonly valid: false;
      readonly eventCount: number;
      readonly brokenEventId: number;
      readonly reason: string;
    };

/** `prevHash` of the first event. */
export const GENESIS_HASH = '0'.repeat(64);

function sha256(value: string): string {
  return createHash('sha256').update(value).digest('hex');
}

function hashEvent(event: Omit<AuditEvent, 'hash'>): string {
  return sha256(
    JSON.stringify([
      event.id,
      event.prevHash,
      event.action,
      event.entityType,
      event.entityId,
      event.actorRole,
      event.payload,
      event.occurredAt,
    ]),
  );
}

/**
 * Digest of an inspected delivery: its items, received quantities and proof.
 * Stored in the audit payload so later edits to those tables are detectable.
 */
export function digestDeliveryRecord(db: AppDatabase, deliveryId: number): string {
  const delivery = db.select().from(deliveries).where(eq(deliveries.id, deliveryId)).get();
  const items = db
    .select()
    .from(deliveryItems)
    .where(eq(deliveryItems.deliveryId, deliveryId))
    .orderBy(asc(deliveryItems.id))
    .all();
  const proof = db
    .select()
    .from(proofOfDelivery)
    .where(eq(proofOfDelivery.deliveryId, deliveryId))
    .get();

  return sha256(
    JSON.stringify([
      delivery
        ? [delivery.cooperativeId, delivery.kitchenId, delivery.scheduledDate, delivery.status]
        : null,
      items.map((item) => [
        item.id,
        item.commodityId,
        item.farmerId,
        item.quantity,
        item.receivedQuantity,
        item.unitPrice,
        item.totalValue,
      ]),
      proof
        ? [proof.receiverName, proof.verifiedAt.getTime(), proof.signOffNote, proof.photoPath]
        : null,
    ]),
  );
}

/** Appends one event to the chain. Call inside the transaction that makes the change. */
export function appendAuditEvent(db: AppDatabase, entry: AuditEntry): void {
  const head = db.select().from(auditEvents).orderBy(desc(auditEvents.id)).limit(1).get();
  const event = {
    id: (head?.id ?? 0) + 1,
    action: entry.action,
    entityType: entry.entityType,
    entityId: entry.entityId,
    actorRole: entry.actorRole,
    payload: JSON.stringify(entry.payload),
    occurredAt: new Date().toISOString(),
    prevHash: head?.hash ?? GENESIS_HASH,
  };
  db.insert(auditEvents)
    .values({ ...event, hash: hashEvent(event) })
    .run();
}

/**
 * Recomputes every hash and compares inspected deliveries with the digest taken
 * when they were signed. Someone with full database access could rebuild the
 * entire chain, so the head hash is published for outsiders to compare over time.
 */
export function verifyAuditChain(db: AppDatabase): AuditChainStatus {
  const events = db.select().from(auditEvents).orderBy(asc(auditEvents.id)).all();
  let previousHash = GENESIS_HASH;

  const broken = (brokenEventId: number, reason: string): AuditChainStatus => ({
    valid: false,
    eventCount: events.length,
    brokenEventId,
    reason,
  });

  for (const [index, event] of events.entries()) {
    if (event.id !== index + 1 || event.prevHash !== previousHash) {
      return broken(event.id, 'Urutan catatan terputus: ada catatan yang hilang atau disisipkan.');
    }
    if (event.hash !== hashEvent(event)) {
      return broken(event.id, 'Isi catatan telah diubah setelah direkam.');
    }
    if (event.action === 'DELIVERY_VERIFIED' || event.action === 'DELIVERY_REJECTED') {
      const { recordDigest } = JSON.parse(event.payload) as { recordDigest?: string };
      if (recordDigest !== digestDeliveryRecord(db, event.entityId)) {
        return broken(
          event.id,
          `Data pengiriman #${event.entityId} berubah setelah disahkan dapur SPPG.`,
        );
      }
    }
    previousHash = event.hash;
  }

  return { valid: true, eventCount: events.length, headHash: previousHash };
}

/** Returns the newest audit events first. */
export function listRecentAuditEvents(db: AppDatabase, limit: number = 50): AuditEvent[] {
  return db.select().from(auditEvents).orderBy(desc(auditEvents.id)).limit(limit).all();
}
