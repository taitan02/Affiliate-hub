ALTER TABLE `leads` ADD `intent` text;--> statement-breakpoint
ALTER TABLE `leads` ADD `keyword` text;--> statement-breakpoint
ALTER TABLE `leads` ADD `thread_url` text;--> statement-breakpoint
ALTER TABLE `leads` ADD `own_link` text;--> statement-breakpoint
ALTER TABLE `leads` ADD `reply_tag` text;--> statement-breakpoint
ALTER TABLE `leads` ADD `follow_replies` text DEFAULT '[]' NOT NULL;--> statement-breakpoint
ALTER TABLE `leads` ADD `follow_seen_at` integer;