-- CreateTable
CREATE TABLE "SiteReport" (
    "id" TEXT NOT NULL,
    "siteId" TEXT NOT NULL,
    "month" TEXT NOT NULL,
    "numbers" JSONB NOT NULL,
    "text" JSONB NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'kladde',
    "writtenByName" TEXT,
    "editedByName" TEXT,
    "approvedByName" TEXT,
    "approvedAt" TIMESTAMP(3),
    "costUsd" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SiteReport_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "SiteReport_siteId_month_key" ON "SiteReport"("siteId", "month");

-- CreateIndex
CREATE INDEX "SiteReport_status_idx" ON "SiteReport"("status");

-- AddForeignKey
ALTER TABLE "SiteReport" ADD CONSTRAINT "SiteReport_siteId_fkey" FOREIGN KEY ("siteId") REFERENCES "Site"("id") ON DELETE CASCADE ON UPDATE CASCADE;
