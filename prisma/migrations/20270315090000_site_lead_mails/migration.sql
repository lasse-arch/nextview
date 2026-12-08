-- Mail to the customer when a message comes in from their website (off until the team switches it on).
ALTER TABLE "Site" ADD COLUMN "leadMails" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "Site" ADD COLUMN "leadMailAt" TIMESTAMP(3);
