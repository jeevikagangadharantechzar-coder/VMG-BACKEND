-- Brings the database in line with the notification and device token changes merged from main.
-- Written by hand so existing rows survive: old notification types are mapped to the new list,
-- read notifications stay read, and saved device platforms are kept.

-- ---------- notifications ----------
ALTER TABLE `notifications` DROP FOREIGN KEY `notifications_user_id_fkey`;
DROP INDEX `notifications_user_id_read_at_idx` ON `notifications`;
DROP INDEX `notifications_user_id_created_at_idx` ON `notifications`;

ALTER TABLE `notifications` ADD COLUMN `is_read` BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN `updated_at` DATETIME(3) NULL,
    MODIFY `title` VARCHAR(191) NOT NULL;

UPDATE `notifications` SET `is_read` = (`read_at` IS NOT NULL), `updated_at` = COALESCE(`read_at`, `created_at`);
ALTER TABLE `notifications` MODIFY `updated_at` DATETIME(3) NOT NULL;

-- Old free-text types -> the NotificationType list
UPDATE `notifications` SET `type` = CASE `type`
    WHEN 'NEW_TRIP' THEN 'BOOKING_PENDING_REVIEW'
    WHEN 'TRIP_ASSIGNED' THEN 'BOOKING_ASSIGNED'
    WHEN 'TRIP_REMINDER' THEN 'BOOKING_ASSIGNED'
    WHEN 'CUSTOMER_CANCELLED' THEN 'BOOKING_CANCELLED'
    ELSE `type` END;
UPDATE `notifications` SET `type` = 'BOOKING_STATUS_CHANGED'
WHERE `type` NOT IN ('CUSTOMER_REGISTRATION_PENDING', 'CUSTOMER_APPROVED', 'CUSTOMER_REJECTED', 'BOOKING_PENDING_REVIEW', 'BOOKING_CONFIRMED', 'BOOKING_REJECTED', 'BOOKING_ASSIGNED', 'BOOKING_CANCELLED', 'BOOKING_STATUS_CHANGED', 'TEST', 'CUSTOMER_CREATED', 'BOOKING_CREATED_BY_ADMIN');

ALTER TABLE `notifications` MODIFY `type` ENUM('CUSTOMER_REGISTRATION_PENDING', 'CUSTOMER_APPROVED', 'CUSTOMER_REJECTED', 'BOOKING_PENDING_REVIEW', 'BOOKING_CONFIRMED', 'BOOKING_REJECTED', 'BOOKING_ASSIGNED', 'BOOKING_CANCELLED', 'BOOKING_STATUS_CHANGED', 'TEST', 'CUSTOMER_CREATED', 'BOOKING_CREATED_BY_ADMIN') NOT NULL;

CREATE INDEX `notifications_user_id_is_read_created_at_idx` ON `notifications`(`user_id`, `is_read`, `created_at`);
ALTER TABLE `notifications` ADD CONSTRAINT `notifications_user_id_fkey` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- ---------- device_tokens ----------
UPDATE `device_tokens` SET `platform` = UPPER(`platform`);
UPDATE `device_tokens` SET `platform` = 'ANDROID' WHERE `platform` NOT IN ('ANDROID', 'IOS', 'WEB');

ALTER TABLE `device_tokens` ADD COLUMN `app_version` VARCHAR(50) NULL,
    ADD COLUMN `device_name` VARCHAR(191) NULL,
    ADD COLUMN `last_seen_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    MODIFY `platform` ENUM('ANDROID', 'IOS', 'WEB') NOT NULL DEFAULT 'ANDROID';

UPDATE `device_tokens` SET `last_seen_at` = `updated_at`;





