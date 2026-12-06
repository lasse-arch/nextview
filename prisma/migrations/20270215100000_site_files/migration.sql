-- Website-builder: pictures uploaded for a site (optimized, stored with us, published with the site).
CREATE TABLE "SiteFile" (
    "id" TEXT NOT NULL,
    "siteId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "contentType" TEXT NOT NULL,
    "size" INTEGER NOT NULL,
    "width" INTEGER NOT NULL,
    "height" INTEGER NOT NULL,
    "data" BYTEA NOT NULL,
    "createdByName" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "SiteFile_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "SiteFile_siteId_createdAt_idx" ON "SiteFile"("siteId", "createdAt");
ALTER TABLE "SiteFile" ADD CONSTRAINT "SiteFile_siteId_fkey" FOREIGN KEY ("siteId") REFERENCES "Site"("id") ON DELETE CASCADE ON UPDATE CASCADE;
