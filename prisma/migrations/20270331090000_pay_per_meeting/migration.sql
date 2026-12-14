-- Fixed provision per held meeting and per signed contract on the pay terms.
ALTER TABLE "PayTerms" ADD COLUMN "perMeetingOre" INTEGER;
ALTER TABLE "PayTerms" ADD COLUMN "perSaleOre" INTEGER;
