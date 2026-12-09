ALTER TABLE `ledgerpaymentallocation`
    ADD COLUMN `productAmount` DECIMAL(10,2) NULL,
    ADD COLUMN `stitchingAmount` DECIMAL(10,2) NULL,
    ADD COLUMN `unclassifiedAmount` DECIMAL(10,2) NULL;

ALTER TABLE `receiving`
    ADD COLUMN `classificationVersion` INT NULL;
