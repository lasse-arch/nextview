-- Efterskole-CRM and Ønsk et besøg on a site's leads.
ALTER TABLE "SiteLead" ADD COLUMN     "followUpAt" TIMESTAMP(3),
ADD COLUMN     "kind" TEXT NOT NULL DEFAULT 'besked',
ADD COLUMN     "line" TEXT,
ADD COLUMN     "role" TEXT,
ADD COLUMN     "schoolYear" TEXT,
ADD COLUMN     "visitAt" TIMESTAMP(3),
ADD COLUMN     "visitHost" TEXT,
ADD COLUMN     "visitWishes" JSONB;
