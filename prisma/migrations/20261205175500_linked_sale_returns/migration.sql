-- AlterTable
ALTER TABLE `booking_item` ADD COLUMN `returnedQuantity` DECIMAL(10, 2) NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE `salereturn` ADD COLUMN `bookingId` INTEGER NULL,
    ADD COLUMN `cashRefundAmount` DECIMAL(10, 2) NULL,
    ADD COLUMN `createdById` INTEGER NULL,
    ADD COLUMN `requestId` VARCHAR(64) NULL;

-- AlterTable
ALTER TABLE `salereturnitem` ADD COLUMN `bookingItemId` INTEGER NULL,
    ADD COLUMN `costPrice` DECIMAL(10, 2) NULL;

-- CreateIndex
CREATE UNIQUE INDEX `salereturn_requestId_key` ON `salereturn`(`requestId`);

-- CreateIndex
CREATE INDEX `salereturn_booking_idx` ON `salereturn`(`bookingId`);

-- CreateIndex
CREATE INDEX `salereturnitem_booking_item_idx` ON `salereturnitem`(`bookingItemId`);

