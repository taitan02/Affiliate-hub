CREATE TABLE `buyers` (
	`product_id` text PRIMARY KEY NOT NULL,
	`stage` text NOT NULL,
	`item_id` text,
	`links` text DEFAULT '[]' NOT NULL,
	`imported` integer DEFAULT false NOT NULL,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `buyers_versions` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`product_id` text NOT NULL,
	`n` integer NOT NULL,
	`spec` text NOT NULL,
	`video` text,
	`contact_sheet` text,
	`qc` text,
	`feedback` text,
	`created_at` integer NOT NULL
);
