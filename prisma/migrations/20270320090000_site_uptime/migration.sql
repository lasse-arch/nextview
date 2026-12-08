-- AlterTable
ALTER TABLE "Site" ADD COLUMN "uptime" JSONB;

-- CreateTable
CREATE TABLE "SiteOutage" (
    "id" TEXT NOT NULL,
    "siteId" TEXT NOT NULL,
    "url" TEXT NOT NULL,
    "reason" TEXT NOT NULL,
    "startedAt" TIMESTAMP(3) NOT NULL,
    "endedAt" TIMESTAMP(3),

    CONSTRAINT "SiteOutage_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "SiteOutage_siteId_startedAt_idx" ON "SiteOutage"("siteId", "startedAt");

-- AddForeignKey
ALTER TABLE "SiteOutage" ADD CONSTRAINT "SiteOutage_siteId_fkey" FOREIGN KEY ("siteId") REFERENCES "Site"("id") ON DELETE CASCADE ON UPDATE CASCADE;
