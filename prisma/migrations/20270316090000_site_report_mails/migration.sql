-- Mail to the customer when a website report is approved (off until the team switches it on), once per report.
ALTER TABLE "Site" ADD COLUMN "reportMails" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "SiteReport" ADD COLUMN "mailedAt" TIMESTAMP(3);
