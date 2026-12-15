-- "Tjek før lancering": an SEO analysis of a website built in Arpo, run on its temporary address before launch.
ALTER TABLE "SeoAudit" ADD COLUMN "siteId" TEXT;
CREATE INDEX "SeoAudit_siteId_createdAt_idx" ON "SeoAudit"("siteId", "createdAt");
