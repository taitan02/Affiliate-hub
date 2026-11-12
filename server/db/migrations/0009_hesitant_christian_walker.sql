ALTER TABLE `jobs` ADD `ask` text;--> statement-breakpoint
ALTER TABLE `jobs` ADD `waited_ms` integer DEFAULT 0 NOT NULL;