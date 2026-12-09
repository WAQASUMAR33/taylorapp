-- AlterTable
ALTER TABLE `stockmovement` ADD COLUMN `bookingId` INTEGER NULL,
    ADD COLUMN `customerId` INTEGER NULL,
    ADD COLUMN `movementReason` VARCHAR(40) NULL,
    ADD COLUMN `previousQuantity` DECIMAL(10, 2) NULL,
    ADD COLUMN `remainingQuantity` DECIMAL(10, 2) NULL,
    ADD COLUMN `saleReturnId` INTEGER NULL,
    ADD COLUMN `stockTransferId` INTEGER NULL;

-- CreateIndex
CREATE INDEX `stockmovement_product_history_idx` ON `stockmovement`(`productId`, `movedAt`, `id`);

-- CreateIndex
CREATE INDEX `stockmovement_branch_history_idx` ON `stockmovement`(`productId`, `branchId`, `movedAt`, `id`);

