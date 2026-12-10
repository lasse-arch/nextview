-- Slettefrist for form messages (off until an admin chooses one).
ALTER TABLE "Site" ADD COLUMN "leadKeepMonths" INTEGER;
ALTER TABLE "Site" ADD COLUMN "leadKeepBy" TEXT;
ALTER TABLE "Site" ADD COLUMN "leadKeepAt" TIMESTAMP(3);
