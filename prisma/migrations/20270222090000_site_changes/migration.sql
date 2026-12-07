-- AlterTable
ALTER TABLE "SiteSeoCard" ADD COLUMN "slug" TEXT;

-- CreateTable
CREATE TABLE "SiteChange" (
    "id" TEXT NOT NULL,
    "siteId" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "kinds" TEXT[],
    "what" TEXT NOT NULL,
    "version" INTEGER NOT NULL,
    "cardIds" TEXT[],
    "publishedAt" TIMESTAMP(3) NOT NULL,
    "judgeAt" TIMESTAMP(3) NOT NULL,
    "effect" JSONB,
    "verdict" TEXT,
    "verdictBy" TEXT,
    "verdictAt" TIMESTAMP(3),
    "note" TEXT,
    "createdByName" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SiteChange_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "SiteChange_siteId_publishedAt_idx" ON "SiteChange"("siteId", "publishedAt");

-- CreateIndex
CREATE INDEX "SiteChange_verdict_idx" ON "SiteChange"("verdict");

-- AddForeignKey
ALTER TABLE "SiteChange" ADD CONSTRAINT "SiteChange_siteId_fkey" FOREIGN KEY ("siteId") REFERENCES "Site"("id") ON DELETE CASCADE ON UPDATE CASCADE;
