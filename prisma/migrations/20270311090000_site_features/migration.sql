-- Tilvalg per site (lib/sites/features.ts), e.g. the Mini-CRM.
ALTER TABLE "Site" ADD COLUMN "features" TEXT[] DEFAULT ARRAY[]::TEXT[];
