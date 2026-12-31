-- AlterTable
ALTER TABLE `bookings` ADD COLUMN `invoice_id` INTEGER NULL;

-- AlterTable
ALTER TABLE `notifications` MODIFY `type` ENUM('CUSTOMER_REGISTRATION_PENDING', 'CUSTOMER_APPROVED', 'CUSTOMER_REJECTED', 'BOOKING_PENDING_REVIEW', 'BOOKING_CONFIRMED', 'BOOKING_REJECTED', 'BOOKING_ASSIGNED', 'BOOKING_CANCELLED', 'BOOKING_STATUS_CHANGED', 'TEST', 'CUSTOMER_CREATED', 'BOOKING_CREATED_BY_ADMIN', 'POD_SUBMITTED', 'POD_APPROVED', 'POD_REJECTED', 'POD_REMINDER', 'INVOICE_ISSUED') NOT NULL;

-- CreateTable
CREATE TABLE `invoices` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `invoice_no` VARCHAR(30) NULL,
    `customer_id` INTEGER NOT NULL,
    `status` ENUM('DRAFT', 'ISSUED', 'PAID', 'VOID') NOT NULL DEFAULT 'DRAFT',
    `type` ENUM('SUMMARY', 'INDIVIDUAL') NOT NULL DEFAULT 'SUMMARY',
    `currency` VARCHAR(10) NOT NULL DEFAULT 'MYR',
    `bill_to` JSON NULL,
    `period_from` DATETIME(3) NULL,
    `period_to` DATETIME(3) NULL,
    `credit_terms_days` INTEGER NOT NULL DEFAULT 0,
    `issue_date` DATE NULL,
    `due_date` DATE NULL,
    `subtotal` DECIMAL(12, 2) NOT NULL DEFAULT 0,
    `tax_rate` DECIMAL(5, 2) NOT NULL DEFAULT 0,
    `tax_amount` DECIMAL(12, 2) NOT NULL DEFAULT 0,
    `total` DECIMAL(12, 2) NOT NULL DEFAULT 0,
    `amount_paid` DECIMAL(12, 2) NOT NULL DEFAULT 0,
    `notes` VARCHAR(1000) NULL,
    `issued_at` DATETIME(3) NULL,
    `issued_by` INTEGER NULL,
    `sent_at` DATETIME(3) NULL,
    `sent_to` VARCHAR(500) NULL,
    `paid_at` DATETIME(3) NULL,
    `voided_at` DATETIME(3) NULL,
    `voided_by` INTEGER NULL,
    `void_reason` VARCHAR(500) NULL,
    `created_by` INTEGER NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    UNIQUE INDEX `invoices_invoice_no_key`(`invoice_no`),
    INDEX `invoices_customer_id_status_idx`(`customer_id`, `status`),
    INDEX `invoices_status_due_date_idx`(`status`, `due_date`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `invoice_items` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `invoice_id` INTEGER NOT NULL,
    `booking_id` INTEGER NULL,
    `description` VARCHAR(500) NOT NULL,
    `amount` DECIMAL(12, 2) NOT NULL,
    `sequence` INTEGER NOT NULL DEFAULT 0,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `invoice_items_invoice_id_idx`(`invoice_id`),
    INDEX `invoice_items_booking_id_idx`(`booking_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `invoice_payments` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `invoice_id` INTEGER NOT NULL,
    `amount` DECIMAL(12, 2) NOT NULL,
    `method` ENUM('BANK_TRANSFER', 'CHEQUE', 'CASH', 'ONLINE', 'OTHER') NOT NULL DEFAULT 'BANK_TRANSFER',
    `reference` VARCHAR(100) NULL,
    `paid_at` DATE NOT NULL,
    `note` VARCHAR(500) NULL,
    `recorded_by` INTEGER NULL,
    `recorder_name` VARCHAR(191) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    INDEX `invoice_payments_invoice_id_idx`(`invoice_id`),
    INDEX `invoice_payments_paid_at_idx`(`paid_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateIndex
CREATE INDEX `bookings_status_invoice_id_idx` ON `bookings`(`status`, `invoice_id`);

-- AddForeignKey
ALTER TABLE `invoices` ADD CONSTRAINT `invoices_customer_id_fkey` FOREIGN KEY (`customer_id`) REFERENCES `customers`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `invoice_items` ADD CONSTRAINT `invoice_items_invoice_id_fkey` FOREIGN KEY (`invoice_id`) REFERENCES `invoices`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `invoice_items` ADD CONSTRAINT `invoice_items_booking_id_fkey` FOREIGN KEY (`booking_id`) REFERENCES `bookings`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `invoice_payments` ADD CONSTRAINT `invoice_payments_invoice_id_fkey` FOREIGN KEY (`invoice_id`) REFERENCES `invoices`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `bookings` ADD CONSTRAINT `bookings_invoice_id_fkey` FOREIGN KEY (`invoice_id`) REFERENCES `invoices`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;
