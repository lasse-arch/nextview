-- SEO analysis: webshop or not (set by the team) and what the business is
ALTER TABLE "SeoAudit" ADD COLUMN "kind" TEXT;
ALTER TABLE "SeoAudit" ADD COLUMN "about" TEXT;
