CREATE TABLE `scans` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`keywords` text NOT NULL,
	`sources` text DEFAULT '[]' NOT NULL,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
ALTER TABLE `leads` ADD `scan_id` integer;--> statement-breakpoint
-- Backfill: every earlier radar-scan job becomes a scan with the same id. Keywords were not recorded then.
INSERT INTO `scans` (`id`, `keywords`, `sources`, `created_at`)
SELECT `id`, '[]', '[]', coalesce(`started_at`, 0) FROM `jobs` WHERE `product_id` = 'radar' AND `step` = 'radar-scan';
--> statement-breakpoint
UPDATE `scans` SET `sources` = (
	SELECT json_group_array(json_object('source', s.id, 'error', NULL))
	FROM (SELECT 'tinhte' AS id, 'Tinhte: ' AS label UNION ALL SELECT 'youtube', 'YouTube: ' UNION ALL SELECT 'web', 'Web qua Tavily: '
		UNION ALL SELECT 'facebook', 'Facebook: ' UNION ALL SELECT 'threads', 'Threads: ') AS s
	WHERE instr((SELECT `log` FROM `jobs` WHERE `jobs`.`id` = `scans`.`id`), s.label) > 0
);
--> statement-breakpoint
UPDATE `jobs` SET `payload` = json_object('scanId', CAST(`id` AS text)) WHERE `product_id` = 'radar' AND `step` = 'radar-scan';
--> statement-breakpoint
UPDATE `jobs` SET `payload` = json_object('scanId', CAST((
	SELECT max(j.`id`) FROM `jobs` AS j WHERE j.`product_id` = 'radar' AND j.`step` = 'radar-scan' AND j.`id` < `jobs`.`id`
) AS text)) WHERE `product_id` = 'radar' AND `step` = 'radar-score';
--> statement-breakpoint
UPDATE `leads` SET `scan_id` = (
	SELECT j.`id` FROM `jobs` AS j WHERE j.`product_id` = 'radar' AND j.`step` = 'radar-scan'
		AND `leads`.`created_at` BETWEEN j.`started_at` AND j.`finished_at`
);
