CREATE TABLE `audit_events` (
	`id` integer PRIMARY KEY NOT NULL,
	`action` text NOT NULL,
	`entity_type` text NOT NULL,
	`entity_id` integer NOT NULL,
	`actor_role` text NOT NULL,
	`payload` text NOT NULL,
	`occurred_at` text NOT NULL,
	`prev_hash` text NOT NULL,
	`hash` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `audit_events_prev_hash_unique` ON `audit_events` (`prev_hash`);--> statement-breakpoint
CREATE UNIQUE INDEX `audit_events_hash_unique` ON `audit_events` (`hash`);--> statement-breakpoint
CREATE TABLE `purchase_confirmations` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`delivery_item_id` integer NOT NULL,
	`status` text NOT NULL,
	`note` text,
	`created_at` integer DEFAULT (unixepoch()) NOT NULL,
	FOREIGN KEY (`delivery_item_id`) REFERENCES `delivery_items`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "purchase_confirmations_status_valid" CHECK("purchase_confirmations"."status" IN ('CONFIRMED', 'DISPUTED'))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `purchase_confirmations_delivery_item_id_unique` ON `purchase_confirmations` (`delivery_item_id`);--> statement-breakpoint
CREATE TABLE `supply_offers` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`farmer_id` integer NOT NULL,
	`commodity_id` integer NOT NULL,
	`quantity` real NOT NULL,
	`available_date` text NOT NULL,
	`status` text DEFAULT 'OPEN' NOT NULL,
	`created_at` integer DEFAULT (unixepoch()) NOT NULL,
	FOREIGN KEY (`farmer_id`) REFERENCES `farmers`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`commodity_id`) REFERENCES `commodities`(`id`) ON UPDATE no action ON DELETE restrict,
	CONSTRAINT "supply_offers_quantity_positive" CHECK("supply_offers"."quantity" > 0),
	CONSTRAINT "supply_offers_status_valid" CHECK("supply_offers"."status" IN ('OPEN', 'ACCEPTED'))
);
--> statement-breakpoint
CREATE INDEX `supply_offers_farmer_id_idx` ON `supply_offers` (`farmer_id`);--> statement-breakpoint
ALTER TABLE `delivery_items` ADD `received_quantity` real CONSTRAINT "delivery_items_received_quantity_non_negative" CHECK("received_quantity" IS NULL OR "received_quantity" >= 0);--> statement-breakpoint
CREATE TRIGGER `proof_of_delivery_no_delete`
BEFORE DELETE ON `proof_of_delivery`
FOR EACH ROW
BEGIN
	SELECT RAISE(ABORT, 'proof_of_delivery records are immutable');
END;--> statement-breakpoint
CREATE TRIGGER `deliveries_final_status_immutable`
BEFORE UPDATE ON `deliveries`
FOR EACH ROW WHEN OLD.`status` IN ('VERIFIED', 'REJECTED')
BEGIN
	SELECT RAISE(ABORT, 'inspected deliveries are immutable');
END;--> statement-breakpoint
CREATE TRIGGER `delivery_items_final_no_update`
BEFORE UPDATE ON `delivery_items`
FOR EACH ROW WHEN (SELECT `status` FROM `deliveries` WHERE `id` = OLD.`delivery_id`) IN ('VERIFIED', 'REJECTED')
BEGIN
	SELECT RAISE(ABORT, 'items of inspected deliveries are immutable');
END;--> statement-breakpoint
CREATE TRIGGER `delivery_items_final_no_delete`
BEFORE DELETE ON `delivery_items`
FOR EACH ROW WHEN (SELECT `status` FROM `deliveries` WHERE `id` = OLD.`delivery_id`) IN ('VERIFIED', 'REJECTED')
BEGIN
	SELECT RAISE(ABORT, 'items of inspected deliveries are immutable');
END;--> statement-breakpoint
CREATE TRIGGER `audit_events_no_update`
BEFORE UPDATE ON `audit_events`
FOR EACH ROW
BEGIN
	SELECT RAISE(ABORT, 'audit_events is append-only');
END;--> statement-breakpoint
CREATE TRIGGER `audit_events_no_delete`
BEFORE DELETE ON `audit_events`
FOR EACH ROW
BEGIN
	SELECT RAISE(ABORT, 'audit_events is append-only');
END;
