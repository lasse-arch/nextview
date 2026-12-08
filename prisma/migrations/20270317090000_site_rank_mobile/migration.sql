-- Mobile places from the customer's town, map results and Google's AI answer (lib/sites/site-ranks.ts)
ALTER TABLE "SiteRank" ADD COLUMN "mobilePlace" TEXT;
ALTER TABLE "SiteRank" ADD COLUMN "mobilePosition" INTEGER;
ALTER TABLE "SiteRank" ADD COLUMN "mapShown" BOOLEAN;
ALTER TABLE "SiteRank" ADD COLUMN "mapPosition" INTEGER;
ALTER TABLE "SiteRank" ADD COLUMN "aiShown" BOOLEAN;
ALTER TABLE "SiteRank" ADD COLUMN "aiCited" BOOLEAN;
