CREATE TABLE `keywords` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`keyword` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `keywords_keyword_unique` ON `keywords` (`keyword`);--> statement-breakpoint
CREATE TABLE `leads` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`source` text NOT NULL,
	`external_id` text NOT NULL,
	`url` text,
	`author` text,
	`context` text,
	`body` text NOT NULL,
	`published_at` text,
	`status` text DEFAULT 'new' NOT NULL,
	`score` integer,
	`product_id` text,
	`topic` text,
	`draft` text,
	`created_at` integer NOT NULL,
	`replied_at` integer
);
--> statement-breakpoint
CREATE UNIQUE INDEX `leads_external_id_unique` ON `leads` (`external_id`);--> statement-breakpoint
CREATE TABLE `videos` (
	`keyword` text NOT NULL,
	`video_id` text NOT NULL,
	`title` text NOT NULL,
	`channel` text NOT NULL,
	`published_at` text NOT NULL,
	`views` integer NOT NULL,
	`comments` integer NOT NULL,
	PRIMARY KEY(`keyword`, `video_id`)
);
