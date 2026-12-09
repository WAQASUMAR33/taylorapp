-- CreateTable
CREATE TABLE `bookingedithistory` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `bookingId` INTEGER NOT NULL,
    `bookingNumber` VARCHAR(191) NOT NULL,
    `branchId` INTEGER NOT NULL,
    `customerId` INTEGER NOT NULL,
    `billingCustomerId` INTEGER NOT NULL,
    `editedById` INTEGER NOT NULL,
    `previousTotal` DECIMAL(10, 2) NOT NULL,
    `revisedTotal` DECIMAL(10, 2) NOT NULL,
    `adjustment` DECIMAL(10, 2) NOT NULL,
    `previousBalance` DECIMAL(10, 2) NOT NULL,
    `revisedBalance` DECIMAL(10, 2) NOT NULL,
    `previousDiscount` DECIMAL(10, 2) NOT NULL,
    `revisedDiscount` DECIMAL(10, 2) NOT NULL,
    `advanceAmount` DECIMAL(10, 2) NOT NULL,
    `ledgerEntryId` INTEGER NULL,
    `beforeData` JSON NOT NULL,
    `afterData` JSON NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `bookingedithistory_bookingId_createdAt_idx`(`bookingId`, `createdAt`),
    INDEX `bookingedithistory_branchId_createdAt_idx`(`branchId`, `createdAt`),
    INDEX `bookingedithistory_billingCustomerId_idx`(`billingCustomerId`),
    INDEX `bookingedithistory_editedById_idx`(`editedById`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
