-- CreateTable
CREATE TABLE "SiteInspiration" (
    "id" TEXT NOT NULL,
    "siteId" TEXT NOT NULL,
    "url" TEXT NOT NULL,
    "host" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'RUNNING',
    "result" JSONB,
    "error" TEXT,
    "createdByName" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SiteInspiration_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "SiteInspiration_siteId_createdAt_idx" ON "SiteInspiration"("siteId", "createdAt");

-- AddForeignKey
ALTER TABLE "SiteInspiration" ADD CONSTRAINT "SiteInspiration_siteId_fkey" FOREIGN KEY ("siteId") REFERENCES "Site"("id") ON DELETE CASCADE ON UPDATE CASCADE;
