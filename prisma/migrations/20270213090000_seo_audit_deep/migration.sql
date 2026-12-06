-- The extended SEO analysis ("Udvidet"): its result and state on the same row.
ALTER TABLE "SeoAudit" ADD COLUMN "deep" JSONB;
ALTER TABLE "SeoAudit" ADD COLUMN "deepStatus" TEXT;
ALTER TABLE "SeoAudit" ADD COLUMN "deepError" TEXT;
ALTER TABLE "SeoAudit" ADD COLUMN "deepStartedAt" TIMESTAMP(3);
ALTER TABLE "SeoAudit" ADD COLUMN "deepFinishedAt" TIMESTAMP(3);
