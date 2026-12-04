-- When each fully signed contract was copied to Google Drev and to R2 outside Vercel (src/lib/contract-archive.ts).
-- Left empty for existing contracts: the next run copies whatever is missing (Drev is checked for the file first, so nothing is copied twice).
ALTER TABLE "Deal" ADD COLUMN "driveArchivedAt" TIMESTAMP(3), ADD COLUMN "offsiteAt" TIMESTAMP(3);
ALTER TABLE "StandaloneContract" ADD COLUMN "driveArchivedAt" TIMESTAMP(3), ADD COLUMN "offsiteAt" TIMESTAMP(3);
ALTER TABLE "ContractAddOn" ADD COLUMN "driveArchivedAt" TIMESTAMP(3), ADD COLUMN "offsiteAt" TIMESTAMP(3);
