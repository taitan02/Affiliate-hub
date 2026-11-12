CREATE TABLE `uploads` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`product_id` text NOT NULL,
	`job_id` integer NOT NULL,
	`item_id` text NOT NULL,
	`parent_id` text NOT NULL,
	`parent_name` text NOT NULL,
	`folder_id` text NOT NULL,
	`folder_name` text NOT NULL,
	`files` text DEFAULT '[]' NOT NULL,
	`created_at` integer NOT NULL,
	`finished_at` integer
);
--> statement-breakpoint
ALTER TABLE `products` DROP COLUMN `drive`;--> statement-breakpoint
DELETE FROM `preferences` WHERE `key` = 'drive:auto';