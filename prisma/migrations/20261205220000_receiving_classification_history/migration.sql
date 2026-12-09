CREATE TABLE `receivingclassificationhistory` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `receivingId` INTEGER NOT NULL,
    `branchId` INTEGER NOT NULL,
    `correctedById` INTEGER NOT NULL,
    `reason` TEXT NOT NULL,
    `beforeData` JSON NOT NULL,
    `afterData` JSON NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `rch_receiving_date_idx` (`receivingId`, `createdAt`),
    INDEX `rch_branch_date_idx` (`branchId`, `createdAt`),
    INDEX `rch_corrected_by_idx` (`correctedById`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
