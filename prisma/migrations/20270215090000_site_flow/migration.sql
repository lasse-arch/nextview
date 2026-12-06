-- Website-builder flow: the site's strategy and the draft the editor saves automatically.
ALTER TABLE "Site" ADD COLUMN "strategy" JSONB;
ALTER TABLE "Site" ADD COLUMN "draft" JSONB;
ALTER TABLE "Site" ADD COLUMN "draftAt" TIMESTAMP(3);
ALTER TABLE "Site" ADD COLUMN "draftByName" TEXT;
