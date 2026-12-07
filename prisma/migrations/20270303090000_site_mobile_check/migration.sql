-- CreateTable
CREATE TABLE "SiteMobileCheck" (
    "id" TEXT NOT NULL,
    "siteId" TEXT NOT NULL,
    "version" INTEGER,
    "status" TEXT NOT NULL,
    "result" JSONB NOT NULL,
    "byName" TEXT,
    "overriddenBy" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SiteMobileCheck_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SiteMobileShot" (
    "id" TEXT NOT NULL,
    "checkId" TEXT NOT NULL,
    "jpeg" BYTEA NOT NULL,

    CONSTRAINT "SiteMobileShot_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "SiteMobileCheck_siteId_createdAt_idx" ON "SiteMobileCheck"("siteId", "createdAt");

-- CreateIndex
CREATE INDEX "SiteMobileShot_checkId_idx" ON "SiteMobileShot"("checkId");

-- AddForeignKey
ALTER TABLE "SiteMobileCheck" ADD CONSTRAINT "SiteMobileCheck_siteId_fkey" FOREIGN KEY ("siteId") REFERENCES "Site"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SiteMobileShot" ADD CONSTRAINT "SiteMobileShot_checkId_fkey" FOREIGN KEY ("checkId") REFERENCES "SiteMobileCheck"("id") ON DELETE CASCADE ON UPDATE CASCADE;
