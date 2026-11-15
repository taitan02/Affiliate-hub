CREATE TABLE `sheet_items` (
	`item_id` text PRIMARY KEY NOT NULL,
	`row` integer NOT NULL,
	`data` text NOT NULL,
	`in_sheet` integer DEFAULT true NOT NULL,
	`first_seen_at` integer NOT NULL,
	`changed_at` integer NOT NULL,
	`skipped_at` integer,
	`remote` text,
	`error` text
);
--> statement-breakpoint
CREATE TABLE `sheet_scans` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`auto` integer NOT NULL,
	`rows` integer DEFAULT 0 NOT NULL,
	`added` text DEFAULT '[]' NOT NULL,
	`changed` text DEFAULT '[]' NOT NULL,
	`removed` text DEFAULT '[]' NOT NULL,
	`queued` integer DEFAULT 0 NOT NULL,
	`error` text,
	`created_at` integer NOT NULL,
	`finished_at` integer
);
