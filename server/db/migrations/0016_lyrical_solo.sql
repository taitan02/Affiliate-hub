CREATE TABLE `carousel_versions` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`carousel_id` integer NOT NULL,
	`n` integer NOT NULL,
	`spec` text NOT NULL,
	`feedback` text,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `carousels` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`batch_id` integer,
	`idea` text NOT NULL,
	`item_ids` text NOT NULL,
	`stage` text NOT NULL,
	`hooks` text DEFAULT '[]' NOT NULL,
	`hook` integer,
	`spec` text,
	`ignored` text DEFAULT '[]' NOT NULL,
	`exported_at` integer,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `idea_batches` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`parent_id` integer,
	`request` text NOT NULL,
	`feedback` text,
	`ideas` text,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `market_items` (
	`item_id` text PRIMARY KEY NOT NULL,
	`rank` integer NOT NULL,
	`name` text NOT NULL,
	`l1` text DEFAULT '' NOT NULL,
	`l2` text DEFAULT '' NOT NULL,
	`l3` text DEFAULT '' NOT NULL,
	`shop` text DEFAULT '' NOT NULL,
	`shop_id` text DEFAULT '' NOT NULL,
	`price` integer,
	`url` text DEFAULT '' NOT NULL,
	`aff_url` text DEFAULT '' NOT NULL,
	`period` text DEFAULT '' NOT NULL,
	`in_sheet` integer DEFAULT true NOT NULL,
	`first_seen_at` integer NOT NULL,
	`changed_at` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `market_loads` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`rows` integer DEFAULT 0 NOT NULL,
	`added` integer DEFAULT 0 NOT NULL,
	`changed` integer DEFAULT 0 NOT NULL,
	`removed` integer DEFAULT 0 NOT NULL,
	`error` text,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `product_profiles` (
	`item_id` text PRIMARY KEY NOT NULL,
	`page` text,
	`page_at` integer,
	`images` text DEFAULT '[]' NOT NULL,
	`research` text,
	`research_at` integer,
	`score` text,
	`score_at` integer,
	`overrides` text DEFAULT '{}' NOT NULL
);
