-- AlterTable
ALTER TABLE `users` ADD COLUMN `customer_id` INTEGER NULL;

-- CreateTable
CREATE TABLE `customers` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `customer_code` VARCHAR(20) NULL,
    `type` ENUM('COMPANY', 'INDIVIDUAL') NOT NULL,
    `status` ENUM('PENDING_APPROVAL', 'ACTIVE', 'REJECTED', 'INACTIVE') NOT NULL DEFAULT 'PENDING_APPROVAL',
    `profile_picture` VARCHAR(191) NULL,
    `business_name` VARCHAR(191) NULL,
    `branch_name` VARCHAR(191) NULL,
    `nature_of_business` VARCHAR(191) NULL,
    `company_registration` VARCHAR(50) NULL,
    `website` VARCHAR(255) NULL,
    `full_name` VARCHAR(191) NULL,
    `ic_passport_no` VARCHAR(30) NULL,
    `address_line1` VARCHAR(191) NOT NULL,
    `address_line2` VARCHAR(191) NULL,
    `country` VARCHAR(100) NOT NULL,
    `zone` VARCHAR(50) NULL,
    `state` VARCHAR(100) NOT NULL,
    `city` VARCHAR(100) NOT NULL,
    `postal_code` VARCHAR(10) NOT NULL,
    `primary_phone` VARCHAR(20) NOT NULL,
    `secondary_phone` VARCHAR(20) NULL,
    `fax` VARCHAR(20) NULL,
    `currency` VARCHAR(10) NOT NULL DEFAULT 'MYR',
    `credit_terms_days` INTEGER NOT NULL DEFAULT 0,
    `invoice_frequency` VARCHAR(30) NULL,
    `billing_cycle` VARCHAR(20) NOT NULL DEFAULT 'SINGLE',
    `sst_number` VARCHAR(50) NULL,
    `tin_number` VARCHAR(50) NULL,
    `einvoice_id_type` VARCHAR(20) NULL,
    `einvoice_id_value` VARCHAR(50) NULL,
    `service_tax_b2b_exempted` BOOLEAN NOT NULL DEFAULT false,
    `tonnage` DECIMAL(12, 2) NULL,
    `customer_category` VARCHAR(30) NULL,
    `is_vendor` BOOLEAN NOT NULL DEFAULT false,
    `invoice_prefix` VARCHAR(20) NULL,
    `sales_commission` DECIMAL(10, 2) NULL,
    `fixed_commission_fee` DECIMAL(10, 2) NULL,
    `pod_local_hours` INTEGER NULL,
    `pod_outstation_hours` INTEGER NULL,
    `pod_mail_details` TEXT NULL,
    `send_pod_as_link` BOOLEAN NOT NULL DEFAULT false,
    `send_invoice_as_link` BOOLEAN NOT NULL DEFAULT false,
    `send_custom_bond_in_plan_mail` BOOLEAN NOT NULL DEFAULT false,
    `submitted_at` DATETIME(3) NULL,
    `approved_at` DATETIME(3) NULL,
    `approved_by` INTEGER NULL,
    `rejected_at` DATETIME(3) NULL,
    `rejection_reason` VARCHAR(500) NULL,
    `created_by` INTEGER NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,
    `deleted_at` DATETIME(3) NULL,

    UNIQUE INDEX `customers_customer_code_key`(`customer_code`),
    INDEX `customers_status_idx`(`status`),
    INDEX `customers_type_idx`(`type`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `customer_contacts` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `customer_id` INTEGER NOT NULL,
    `type` ENUM('OPERATION', 'FINANCE', 'POD') NOT NULL,
    `priority` ENUM('PRIMARY', 'SECONDARY') NOT NULL DEFAULT 'PRIMARY',
    `full_name` VARCHAR(191) NOT NULL,
    `email` VARCHAR(191) NULL,
    `mobile_no` VARCHAR(20) NULL,
    `phone_no` VARCHAR(20) NULL,
    `ext` VARCHAR(10) NULL,
    `fax_no` VARCHAR(20) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    UNIQUE INDEX `customer_contacts_customer_id_type_priority_key`(`customer_id`, `type`, `priority`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateIndex
CREATE INDEX `users_customer_id_idx` ON `users`(`customer_id`);

-- AddForeignKey
ALTER TABLE `customer_contacts` ADD CONSTRAINT `customer_contacts_customer_id_fkey` FOREIGN KEY (`customer_id`) REFERENCES `customers`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `users` ADD CONSTRAINT `users_customer_id_fkey` FOREIGN KEY (`customer_id`) REFERENCES `customers`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;
