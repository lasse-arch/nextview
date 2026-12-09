-- CreateTable
CREATE TABLE "SiteMetaAd" (
    "id" TEXT NOT NULL,
    "siteId" TEXT NOT NULL,
    "campaignId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT '',
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SiteMetaAd_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SiteAdDay" (
    "id" TEXT NOT NULL,
    "adId" TEXT NOT NULL,
    "siteId" TEXT NOT NULL,
    "day" DATE NOT NULL,
    "spend" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "impressions" INTEGER NOT NULL DEFAULT 0,
    "clicks" INTEGER NOT NULL DEFAULT 0,
    "leads" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "SiteAdDay_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "SiteMetaAd_siteId_idx" ON "SiteMetaAd"("siteId");

-- CreateIndex
CREATE UNIQUE INDEX "SiteAdDay_adId_day_key" ON "SiteAdDay"("adId", "day");

-- CreateIndex
CREATE INDEX "SiteAdDay_siteId_day_idx" ON "SiteAdDay"("siteId", "day");

-- AddForeignKey
ALTER TABLE "SiteMetaAd" ADD CONSTRAINT "SiteMetaAd_siteId_fkey" FOREIGN KEY ("siteId") REFERENCES "Site"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SiteAdDay" ADD CONSTRAINT "SiteAdDay_adId_fkey" FOREIGN KEY ("adId") REFERENCES "SiteMetaAd"("id") ON DELETE CASCADE ON UPDATE CASCADE;
