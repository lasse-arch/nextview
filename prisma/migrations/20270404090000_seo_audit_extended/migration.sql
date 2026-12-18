-- The extended analysis ("Udvidet analyse", lib/seo-audit/extended.ts), started by the team with a button.
ALTER TABLE "SeoAudit" ADD COLUMN "extended" JSONB;
ALTER TABLE "SeoAudit" ADD COLUMN "extendedStatus" TEXT;
ALTER TABLE "SeoAudit" ADD COLUMN "extendedError" TEXT;
ALTER TABLE "SeoAudit" ADD COLUMN "extendedStartedAt" TIMESTAMP(3);
ALTER TABLE "SeoAudit" ADD COLUMN "extendedFinishedAt" TIMESTAMP(3);
