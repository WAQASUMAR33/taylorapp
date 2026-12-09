ALTER TABLE `receiving`
    ADD COLUMN `voidedAt` DATETIME(3) NULL;

CREATE INDEX `receiving_voided_idx`
    ON `receiving`(`voidedAt`);

ALTER TABLE `ledgerentry`
    ADD COLUMN `receivingVoidId` INTEGER NULL,
    ADD COLUMN `voidEntryType` VARCHAR(30) NULL;

CREATE INDEX `ledgerentry_void_idx`
    ON `ledgerentry`(`receivingVoidId`);

CREATE TABLE `receivingvoid` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `receivingId` INTEGER NOT NULL,
    `customerId` INTEGER NOT NULL,
    `branchId` INTEGER NULL,
    `voidType` VARCHAR(30) NOT NULL,
    `originalAmount` DECIMAL(10,2) NOT NULL,
    `reason` TEXT NOT NULL,
    `voidedById` INTEGER NOT NULL,
    `voidedAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `customerBalanceBefore` DECIMAL(14,2) NOT NULL,
    `customerBalanceAfter` DECIMAL(14,2) NOT NULL,
    `beforeData` JSON NOT NULL,
    `afterData` JSON NOT NULL,

    UNIQUE INDEX `receivingvoid_receivingId_key` (`receivingId`),
    INDEX `receivingvoid_customerId_voidedAt_idx` (`customerId`, `voidedAt`),
    INDEX `receivingvoid_branchId_voidedAt_idx` (`branchId`, `voidedAt`),
    INDEX `receivingvoid_voidedById_idx` (`voidedById`),

    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

ALTER TABLE `receivingvoid`
    ADD CONSTRAINT `receivingvoid_receivingId_fkey`
    FOREIGN KEY (`receivingId`)
    REFERENCES `receiving`(`id`)
    ON DELETE RESTRICT ON UPDATE CASCADE;
