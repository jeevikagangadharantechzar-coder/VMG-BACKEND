-- AlterTable
ALTER TABLE `bookings` ADD COLUMN `pod_reminded_at` DATETIME(3) NULL;

-- AlterTable
ALTER TABLE `notifications` MODIFY `type` ENUM('CUSTOMER_REGISTRATION_PENDING', 'CUSTOMER_APPROVED', 'CUSTOMER_REJECTED', 'BOOKING_PENDING_REVIEW', 'BOOKING_CONFIRMED', 'BOOKING_REJECTED', 'BOOKING_ASSIGNED', 'BOOKING_CANCELLED', 'BOOKING_STATUS_CHANGED', 'TEST', 'CUSTOMER_CREATED', 'BOOKING_CREATED_BY_ADMIN', 'POD_SUBMITTED', 'POD_APPROVED', 'POD_REJECTED', 'POD_REMINDER') NOT NULL;

-- CreateTable
CREATE TABLE `trip_pods` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `booking_id` INTEGER NOT NULL,
    `stop_id` INTEGER NOT NULL,
    `status` ENUM('PENDING', 'APPROVED', 'REJECTED') NOT NULL DEFAULT 'PENDING',
    `receiver_name` VARCHAR(100) NULL,
    `note` VARCHAR(500) NULL,
    `attempts` INTEGER NOT NULL DEFAULT 1,
    `submitted_by` INTEGER NULL,
    `submitted_at` DATETIME(3) NOT NULL,
    `reviewed_by` INTEGER NULL,
    `reviewer_name` VARCHAR(191) NULL,
    `reviewed_at` DATETIME(3) NULL,
    `reject_reason` VARCHAR(500) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    UNIQUE INDEX `trip_pods_stop_id_key`(`stop_id`),
    INDEX `trip_pods_booking_id_status_idx`(`booking_id`, `status`),
    INDEX `trip_pods_status_idx`(`status`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `trip_pod_photos` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `pod_id` INTEGER NOT NULL,
    `url` VARCHAR(255) NOT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `trip_pod_photos_pod_id_idx`(`pod_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `trip_pods` ADD CONSTRAINT `trip_pods_booking_id_fkey` FOREIGN KEY (`booking_id`) REFERENCES `bookings`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `trip_pods` ADD CONSTRAINT `trip_pods_stop_id_fkey` FOREIGN KEY (`stop_id`) REFERENCES `booking_stops`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `trip_pod_photos` ADD CONSTRAINT `trip_pod_photos_pod_id_fkey` FOREIGN KEY (`pod_id`) REFERENCES `trip_pods`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
