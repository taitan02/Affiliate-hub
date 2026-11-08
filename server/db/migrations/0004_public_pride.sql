ALTER TABLE `jobs` ADD `created_at` integer;--> statement-breakpoint
ALTER TABLE `jobs` ADD `attempts` text DEFAULT '[]' NOT NULL;