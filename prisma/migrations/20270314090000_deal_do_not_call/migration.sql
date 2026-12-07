-- "Ring ikke" on a deal: when and by whom.
ALTER TABLE "Deal" ADD COLUMN "doNotCallAt" TIMESTAMP(3);
ALTER TABLE "Deal" ADD COLUMN "doNotCallBy" TEXT;
