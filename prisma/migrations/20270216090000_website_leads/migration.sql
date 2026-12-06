-- Leads from our own website's contact form: into Leadindbakken, waiting for an admin to give them to a seller.
ALTER TABLE "Deal" ADD COLUMN "fromWebsiteAt" TIMESTAMP(3), ADD COLUMN "assignedAt" TIMESTAMP(3);
ALTER TABLE "SiteLead" ADD COLUMN "dealId" TEXT;
ALTER TABLE "SiteLead" ADD CONSTRAINT "SiteLead_dealId_fkey" FOREIGN KEY ("dealId") REFERENCES "Deal"("id") ON DELETE SET NULL ON UPDATE CASCADE;
CREATE INDEX "SiteLead_dealId_idx" ON "SiteLead"("dealId");
CREATE INDEX "Deal_fromWebsiteAt_idx" ON "Deal"("fromWebsiteAt");

-- The leads today's website form has already made: under "Fra hjemmesiden" too. Those still in Leadindbakken wait for a seller; the rest count as given.
UPDATE "Deal" d SET "fromWebsiteAt" = d."createdAt", "assignedAt" = CASE WHEN d."inLeadInbox" THEN NULL ELSE d."createdAt" END
WHERE d."id" IN (SELECT "dealId" FROM "SiteInquiry" WHERE "dealId" IS NOT NULL);
