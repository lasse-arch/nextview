-- The monthly price once the binding period is over (each automatic renewal), when it differs from the binding's (null = the same).
ALTER TABLE "Deal" ADD COLUMN "renewalAmount" INTEGER;
ALTER TABLE "ContractAddOn" ADD COLUMN "renewalAmount" INTEGER;
