ALTER TABLE `receiving`
    ADD COLUMN `productReceivingAmount` DECIMAL(10,2) NULL,
    ADD COLUMN `stitchingReceivingAmount` DECIMAL(10,2) NULL,
    ADD COLUMN `unclassifiedReceivingAmount` DECIMAL(10,2) NULL;
