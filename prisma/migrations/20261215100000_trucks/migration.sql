-- AlterTable
ALTER TABLE `bookings` ADD COLUMN `truck_id` INTEGER NULL;

-- CreateTable
CREATE TABLE `trucks` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `truck_no` VARCHAR(20) NOT NULL,
    `truck_key` VARCHAR(60) NOT NULL,
    `type` VARCHAR(50) NOT NULL,
    `capacity_tonnes` DECIMAL(10, 2) NOT NULL,
    `road_tax_expiry` DATE NULL,
    `insurance_expiry` DATE NULL,
    `notes` VARCHAR(500) NULL,
    `status` ENUM('ACTIVE', 'MAINTENANCE', 'INACTIVE') NOT NULL DEFAULT 'ACTIVE',
    `created_by` INTEGER NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,
    `deleted_at` DATETIME(3) NULL,

    UNIQUE INDEX `trucks_truck_key_key`(`truck_key`),
    INDEX `trucks_status_idx`(`status`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateIndex
CREATE INDEX `bookings_truck_id_status_idx` ON `bookings`(`truck_id`, `status`);

-- AddForeignKey
ALTER TABLE `bookings` ADD CONSTRAINT `bookings_truck_id_fkey` FOREIGN KEY (`truck_id`) REFERENCES `trucks`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- Rename the unused "vehicles.*" permissions to "trucks.*" (keeps the roles that already have them)
UPDATE `permissions`
SET `key` = CONCAT('trucks.', `action`), `module` = 'trucks', `description` = REPLACE(`description`, 'vehicles', 'trucks')
WHERE `module` = 'vehicles';
