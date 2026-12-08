-- CreateTable
CREATE TABLE "SiteAiMemory" (
    "id" TEXT NOT NULL,
    "siteId" TEXT,
    "text" TEXT NOT NULL,
    "createdBy" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SiteAiMemory_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "SiteAiMemory_siteId_idx" ON "SiteAiMemory"("siteId");

-- AddForeignKey
ALTER TABLE "SiteAiMemory" ADD CONSTRAINT "SiteAiMemory_siteId_fkey" FOREIGN KEY ("siteId") REFERENCES "Site"("id") ON DELETE CASCADE ON UPDATE CASCADE;
