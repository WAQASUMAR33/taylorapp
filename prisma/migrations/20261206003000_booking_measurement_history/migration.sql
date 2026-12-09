CREATE TABLE `bookingmeasurementhistory` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `bookingId` INTEGER NOT NULL,
    `customerId` INTEGER NOT NULL,
    `branchId` INTEGER NOT NULL,
    `updatedById` INTEGER NOT NULL,
    `measurementId` INTEGER NOT NULL,
    `beforeData` JSON NOT NULL,
    `afterData` JSON NOT NULL,
    `updatedSuits` DECIMAL(10,2) NOT NULL,
    `updatedAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `bookingmeasurementhistory_bookingId_key` (`bookingId`),
    INDEX `bookingmeasurementhistory_customerId_idx` (`customerId`),
    INDEX `bookingmeasurementhistory_branchId_idx` (`branchId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
