-- How long each automatic renewal is (section 3), when it isn't as long as the binding period (null = the same).
ALTER TABLE "Deal" ADD COLUMN "renewalMonths" INTEGER;
ALTER TABLE "ContractAddOn" ADD COLUMN "renewalMonths" INTEGER;
