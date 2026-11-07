CREATE TABLE `orders` (
	`key` text PRIMARY KEY NOT NULL,
	`order_id` text NOT NULL,
	`tag` text,
	`status` text NOT NULL,
	`status_raw` text NOT NULL,
	`amount` integer NOT NULL,
	`commission` integer NOT NULL,
	`ordered_at` text,
	`imported_at` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `posts` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`product_id` text NOT NULL,
	`variant_id` text NOT NULL,
	`platform` text NOT NULL,
	`tag` text NOT NULL,
	`affiliate_link` text,
	`post_url` text,
	`posted_at` integer,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `posts_tag_unique` ON `posts` (`tag`);--> statement-breakpoint
CREATE TABLE `preferences` (
	`key` text PRIMARY KEY NOT NULL,
	`value` text NOT NULL
);
