-- The team's own question to an SEO/GEO analysis, and nextviewAI's assessment for the team only.
ALTER TABLE "SeoAudit" ADD COLUMN "question" TEXT;
ALTER TABLE "SeoAudit" ADD COLUMN "internal" JSONB;
