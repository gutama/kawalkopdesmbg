import { relations, sql } from "drizzle-orm";
import { check, index, integer, real, sqliteTable, text } from "drizzle-orm/sqlite-core";

/**
 * Lifecycle of a delivery dispatch. A delivery starts as a cooperative's
 * DRAFT, becomes DISPATCHED when the truck leaves with its QR pass, and ends
 * VERIFIED (or REJECTED) after the SPPG kitchen's receiving handshake.
 */
export const DELIVERY_STATUSES = ["DRAFT", "DISPATCHED", "VERIFIED", "REJECTED"] as const;
export type DeliveryStatus = (typeof DELIVERY_STATUSES)[number];

/** Units used by village markets for staple MBG commodities. */
export const COMMODITY_UNITS = ["kg", "liter", "ikat", "butir"] as const;
export type CommodityUnit = (typeof COMMODITY_UNITS)[number];

/** Categories for community whistleblower and feedback reports. */
export const REPORT_CATEGORIES = [
  "KUALITAS_PANGAN",
  "HARGA_PETANI",
  "KENDALA_DISTRIBUSI",
  "SELISIH_KUANTITAS",
] as const;
export type ReportCategory = (typeof REPORT_CATEGORIES)[number];

/** Severity levels for community reports. */
export const REPORT_SEVERITIES = ["HIGH", "MEDIUM", "LOW"] as const;
export type ReportSeverity = (typeof REPORT_SEVERITIES)[number];

/** Resolution lifecycle statuses for community reports. */
export const REPORT_STATUSES = ["BARU", "DITINDAKLANJUTI", "SELESAI"] as const;
export type ReportStatus = (typeof REPORT_STATUSES)[number];

/** A farmer's answer to a purchase receipt recorded by the cooperative. */
export const CONFIRMATION_STATUSES = ["CONFIRMED", "DISPUTED"] as const;
export type ConfirmationStatus = (typeof CONFIRMATION_STATUSES)[number];

/** Lifecycle of a farmer's supply offer. */
export const SUPPLY_OFFER_STATUSES = ["OPEN", "ACCEPTED"] as const;
export type SupplyOfferStatus = (typeof SUPPLY_OFFER_STATUSES)[number];

/** Renders a TypeScript string tuple as a SQL `IN (...)` list for CHECK constraints. */
function sqlInList(values: readonly string[]) {
  return sql.raw(values.map((value) => `'${value}'`).join(", "));
}

/** Unix-epoch creation timestamp shared by all tables (stored in seconds). */
function createdAt() {
  return integer("created_at", { mode: "timestamp" })
    .notNull()
    .default(sql`(unixepoch())`);
}

/** Village cooperative (Koperasi Desa) that aggregates farmer produce. */
export const cooperatives = sqliteTable("cooperatives", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  name: text("name").notNull(),
  village: text("village").notNull(),
  district: text("district").notNull(),
  regency: text("regency").notNull(),
  province: text("province").notNull(),
  contactName: text("contact_name"),
  contactPhone: text("contact_phone"),
  createdAt: createdAt(),
});

/** SPPG central kitchen (Satuan Pelayanan Pemenuhan Gizi) receiving deliveries. */
export const kitchens = sqliteTable(
  "kitchens",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    name: text("name").notNull(),
    address: text("address").notNull(),
    regency: text("regency").notNull(),
    province: text("province").notNull(),
    /** Meal portions the kitchen can prepare per day. */
    dailyCapacity: integer("daily_capacity").notNull(),
    serviceArea: text("service_area"),
    createdAt: createdAt(),
  },
  (table) => [check("kitchens_daily_capacity_positive", sql`${table.dailyCapacity} > 0`)],
);

/** Local farmer affiliated with exactly one village cooperative. */
export const farmers = sqliteTable(
  "farmers",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    cooperativeId: integer("cooperative_id")
      .notNull()
      .references(() => cooperatives.id, { onDelete: "restrict" }),
    name: text("name").notNull(),
    village: text("village").notNull(),
    phone: text("phone"),
    createdAt: createdAt(),
  },
  (table) => [index("farmers_cooperative_id_idx").on(table.cooperativeId)],
);

/** Agricultural product with its regional government benchmark price. */
export const commodities = sqliteTable(
  "commodities",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    name: text("name").notNull().unique(),
    unit: text("unit", { enum: COMMODITY_UNITS }).notNull(),
    /** Benchmark price per unit in whole Rupiah (IDR has no minor unit in practice). */
    benchmarkPrice: integer("benchmark_price").notNull(),
    createdAt: createdAt(),
  },
  (table) => [
    check("commodities_unit_valid", sql`${table.unit} IN (${sqlInList(COMMODITY_UNITS)})`),
    check("commodities_benchmark_price_positive", sql`${table.benchmarkPrice} > 0`),
  ],
);

/** Delivery dispatch from a cooperative to an SPPG kitchen, secured by a QR token. */
export const deliveries = sqliteTable(
  "deliveries",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    cooperativeId: integer("cooperative_id")
      .notNull()
      .references(() => cooperatives.id, { onDelete: "restrict" }),
    kitchenId: integer("kitchen_id")
      .notNull()
      .references(() => kitchens.id, { onDelete: "restrict" }),
    /** Calendar date (YYYY-MM-DD, Asia/Jakarta) the delivery is scheduled for. */
    scheduledDate: text("scheduled_date").notNull(),
    status: text("status", { enum: DELIVERY_STATUSES }).notNull().default("DRAFT"),
    /** Random, unguessable token encoded in the Surat Jalan Digital QR code. */
    qrToken: text("qr_token").notNull().unique(),
    dispatchedAt: integer("dispatched_at", { mode: "timestamp" }),
    createdAt: createdAt(),
    updatedAt: integer("updated_at", { mode: "timestamp" })
      .notNull()
      .default(sql`(unixepoch())`)
      .$onUpdate(() => new Date()),
  },
  (table) => [
    check("deliveries_status_valid", sql`${table.status} IN (${sqlInList(DELIVERY_STATUSES)})`),
    index("deliveries_status_idx").on(table.status),
    index("deliveries_cooperative_id_idx").on(table.cooperativeId),
    index("deliveries_kitchen_id_idx").on(table.kitchenId),
  ],
);

/** Line item of a delivery: which commodity, how much, and what the farmer was paid. */
export const deliveryItems = sqliteTable(
  "delivery_items",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    deliveryId: integer("delivery_id")
      .notNull()
      .references(() => deliveries.id, { onDelete: "cascade" }),
    commodityId: integer("commodity_id")
      .notNull()
      .references(() => commodities.id, { onDelete: "restrict" }),
    /** Supplying farmer; optional when produce is pooled from several farmers. */
    farmerId: integer("farmer_id").references(() => farmers.id, { onDelete: "restrict" }),
    quantity: real("quantity").notNull(),
    /** Quantity the SPPG kitchen actually accepted; null until inspected. */
    receivedQuantity: real("received_quantity"),
    /** Price per unit paid to the farmer, in whole Rupiah. */
    unitPrice: integer("unit_price").notNull(),
    /** Line total in whole Rupiah, i.e. round(quantity * unitPrice). */
    totalValue: integer("total_value").notNull(),
    createdAt: createdAt(),
  },
  (table) => [
    check("delivery_items_quantity_positive", sql`${table.quantity} > 0`),
    check(
      "delivery_items_received_quantity_non_negative",
      sql`${table.receivedQuantity} IS NULL OR ${table.receivedQuantity} >= 0`,
    ),
    check("delivery_items_unit_price_positive", sql`${table.unitPrice} > 0`),
    check("delivery_items_total_value_non_negative", sql`${table.totalValue} >= 0`),
    index("delivery_items_delivery_id_idx").on(table.deliveryId),
  ],
);

/**
 * Receiving-side inspection record, for accepted and rejected deliveries. One per delivery, and immutable once
 * written: the migrations add triggers that abort any UPDATE or DELETE.
 */
export const proofOfDelivery = sqliteTable("proof_of_delivery", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  deliveryId: integer("delivery_id")
    .notNull()
    .unique()
    .references(() => deliveries.id, { onDelete: "cascade" }),
  receiverName: text("receiver_name").notNull(),
  verifiedAt: integer("verified_at", { mode: "timestamp" })
    .notNull()
    .default(sql`(unixepoch())`),
  signOffNote: text("sign_off_note"),
  /** Storage key/path of the compressed proof-of-delivery photo. */
  photoPath: text("photo_path").notNull(),
});

/**
 * Community whistleblower and feedback report submitted by residents, parents,
 * local farmers, or field officers regarding MBG supply chain integrity.
 */
export const communityReports = sqliteTable(
  "community_reports",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    category: text("category", { enum: REPORT_CATEGORIES }).notNull(),
    severity: text("severity", { enum: REPORT_SEVERITIES }).notNull().default("MEDIUM"),
    status: text("status", { enum: REPORT_STATUSES }).notNull().default("BARU"),
    reporterRoleLabel: text("reporter_role_label").notNull(),
    reporterName: text("reporter_name"),
    reporterContact: text("reporter_contact"),
    isAnonymous: integer("is_anonymous", { mode: "boolean" }).notNull().default(true),
    deliveryId: integer("delivery_id").references(() => deliveries.id, { onDelete: "set null" }),
    cooperativeId: integer("cooperative_id").references(() => cooperatives.id, {
      onDelete: "restrict",
    }),
    kitchenId: integer("kitchen_id").references(() => kitchens.id, { onDelete: "restrict" }),
    title: text("title").notNull(),
    description: text("description").notNull(),
    photoPath: text("photo_path"),
    responseNote: text("response_note"),
    respondedBy: text("responded_by"),
    resolvedAt: integer("resolved_at", { mode: "timestamp" }),
    createdAt: createdAt(),
  },
  (table) => [
    check(
      "community_reports_category_valid",
      sql`${table.category} IN (${sqlInList(REPORT_CATEGORIES)})`,
    ),
    check(
      "community_reports_severity_valid",
      sql`${table.severity} IN (${sqlInList(REPORT_SEVERITIES)})`,
    ),
    check(
      "community_reports_status_valid",
      sql`${table.status} IN (${sqlInList(REPORT_STATUSES)})`,
    ),
    index("community_reports_status_idx").on(table.status),
    index("community_reports_category_idx").on(table.category),
    index("community_reports_cooperative_id_idx").on(table.cooperativeId),
    index("community_reports_kitchen_id_idx").on(table.kitchenId),
  ],
);

/**
 * Append-only transaction log. Each row stores the hash of the row before it,
 * so editing or removing any past row breaks the chain (see `lib/audit.ts`).
 * The migration adds triggers that abort UPDATE and DELETE.
 */
export const auditEvents = sqliteTable("audit_events", {
  id: integer("id").primaryKey(),
  action: text("action").notNull(),
  entityType: text("entity_type").notNull(),
  entityId: integer("entity_id").notNull(),
  actorRole: text("actor_role").notNull(),
  /** Canonical JSON facts about the transaction; never contains personal data. */
  payload: text("payload").notNull(),
  occurredAt: text("occurred_at").notNull(),
  prevHash: text("prev_hash").notNull().unique(),
  hash: text("hash").notNull().unique(),
});

/** Farmer's one-time confirmation or dispute of a recorded purchase. */
export const purchaseConfirmations = sqliteTable(
  "purchase_confirmations",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    deliveryItemId: integer("delivery_item_id")
      .notNull()
      .unique()
      .references(() => deliveryItems.id, { onDelete: "cascade" }),
    status: text("status", { enum: CONFIRMATION_STATUSES }).notNull(),
    note: text("note"),
    createdAt: createdAt(),
  },
  (table) => [
    check(
      "purchase_confirmations_status_valid",
      sql`${table.status} IN (${sqlInList(CONFIRMATION_STATUSES)})`,
    ),
  ],
);

/** Produce a farmer offers to their cooperative ahead of a purchase. */
export const supplyOffers = sqliteTable(
  "supply_offers",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    farmerId: integer("farmer_id")
      .notNull()
      .references(() => farmers.id, { onDelete: "restrict" }),
    commodityId: integer("commodity_id")
      .notNull()
      .references(() => commodities.id, { onDelete: "restrict" }),
    quantity: real("quantity").notNull(),
    /** Calendar date (YYYY-MM-DD, Asia/Jakarta) the produce is ready. */
    availableDate: text("available_date").notNull(),
    status: text("status", { enum: SUPPLY_OFFER_STATUSES }).notNull().default("OPEN"),
    createdAt: createdAt(),
  },
  (table) => [
    check("supply_offers_quantity_positive", sql`${table.quantity} > 0`),
    check(
      "supply_offers_status_valid",
      sql`${table.status} IN (${sqlInList(SUPPLY_OFFER_STATUSES)})`,
    ),
    index("supply_offers_farmer_id_idx").on(table.farmerId),
  ],
);

export const cooperativesRelations = relations(cooperatives, ({ many }) => ({
  farmers: many(farmers),
  deliveries: many(deliveries),
  communityReports: many(communityReports),
}));

export const kitchensRelations = relations(kitchens, ({ many }) => ({
  deliveries: many(deliveries),
  communityReports: many(communityReports),
}));

export const farmersRelations = relations(farmers, ({ one, many }) => ({
  cooperative: one(cooperatives, {
    fields: [farmers.cooperativeId],
    references: [cooperatives.id],
  }),
  deliveryItems: many(deliveryItems),
}));

export const commoditiesRelations = relations(commodities, ({ many }) => ({
  deliveryItems: many(deliveryItems),
}));

export const deliveriesRelations = relations(deliveries, ({ one, many }) => ({
  cooperative: one(cooperatives, {
    fields: [deliveries.cooperativeId],
    references: [cooperatives.id],
  }),
  kitchen: one(kitchens, {
    fields: [deliveries.kitchenId],
    references: [kitchens.id],
  }),
  items: many(deliveryItems),
  proofOfDelivery: one(proofOfDelivery),
  communityReports: many(communityReports),
}));

export const deliveryItemsRelations = relations(deliveryItems, ({ one }) => ({
  delivery: one(deliveries, {
    fields: [deliveryItems.deliveryId],
    references: [deliveries.id],
  }),
  commodity: one(commodities, {
    fields: [deliveryItems.commodityId],
    references: [commodities.id],
  }),
  farmer: one(farmers, {
    fields: [deliveryItems.farmerId],
    references: [farmers.id],
  }),
}));

export const proofOfDeliveryRelations = relations(proofOfDelivery, ({ one }) => ({
  delivery: one(deliveries, {
    fields: [proofOfDelivery.deliveryId],
    references: [deliveries.id],
  }),
}));

export const communityReportsRelations = relations(communityReports, ({ one }) => ({
  delivery: one(deliveries, {
    fields: [communityReports.deliveryId],
    references: [deliveries.id],
  }),
  cooperative: one(cooperatives, {
    fields: [communityReports.cooperativeId],
    references: [cooperatives.id],
  }),
  kitchen: one(kitchens, {
    fields: [communityReports.kitchenId],
    references: [kitchens.id],
  }),
}));

export type Cooperative = typeof cooperatives.$inferSelect;
export type NewCooperative = typeof cooperatives.$inferInsert;
export type Kitchen = typeof kitchens.$inferSelect;
export type NewKitchen = typeof kitchens.$inferInsert;
export type Farmer = typeof farmers.$inferSelect;
export type NewFarmer = typeof farmers.$inferInsert;
export type Commodity = typeof commodities.$inferSelect;
export type NewCommodity = typeof commodities.$inferInsert;
export type Delivery = typeof deliveries.$inferSelect;
export type NewDelivery = typeof deliveries.$inferInsert;
export type DeliveryItem = typeof deliveryItems.$inferSelect;
export type NewDeliveryItem = typeof deliveryItems.$inferInsert;
export type ProofOfDelivery = typeof proofOfDelivery.$inferSelect;
export type NewProofOfDelivery = typeof proofOfDelivery.$inferInsert;
export type CommunityReport = typeof communityReports.$inferSelect;
export type NewCommunityReport = typeof communityReports.$inferInsert;
export type AuditEvent = typeof auditEvents.$inferSelect;
export type PurchaseConfirmation = typeof purchaseConfirmations.$inferSelect;
export type SupplyOffer = typeof supplyOffers.$inferSelect;
