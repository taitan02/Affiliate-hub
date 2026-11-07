CREATE TABLE `jobs` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`product_id` text NOT NULL,
	`run_id` integer,
	`step` text NOT NULL,
	`lane` text NOT NULL,
	`status` text NOT NULL,
	`payload` text DEFAULT '{}' NOT NULL,
	`progress` integer,
	`detail` text,
	`log` text DEFAULT '' NOT NULL,
	`error` text,
	`started_at` integer,
	`finished_at` integer
);
--> statement-breakpoint
CREATE TABLE `products` (
	`id` text PRIMARY KEY NOT NULL,
	`shopee_url` text,
	`claude_session` text
);
--> statement-breakpoint
CREATE TABLE `runs` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`product_id` text NOT NULL,
	`stage` text NOT NULL,
	`settings` text NOT NULL,
	`inputs` text,
	`analysis` text,
	`voices` text DEFAULT '[]' NOT NULL,
	`selection` text,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `tracks` (
	`file` text PRIMARY KEY NOT NULL,
	`title` text NOT NULL,
	`source_url` text
);
