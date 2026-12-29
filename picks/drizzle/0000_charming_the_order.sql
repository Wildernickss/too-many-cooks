CREATE TABLE `decisions` (
	`owner` text NOT NULL,
	`id` text NOT NULL,
	`kind` text NOT NULL,
	`data` text NOT NULL,
	`stamp` text NOT NULL,
	PRIMARY KEY(`owner`, `id`)
);
