-- CreateTable
CREATE TABLE "SiteRank" (
    "id" TEXT NOT NULL,
    "siteId" TEXT NOT NULL,
    "query" TEXT NOT NULL,
    "day" DATE NOT NULL,
    "position" INTEGER,
    "url" TEXT,
    "top" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SiteRank_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "KeywordVolume" (
    "keyword" TEXT NOT NULL,
    "volume" INTEGER,
    "cpc" DOUBLE PRECISION,
    "competition" TEXT,
    "monthly" JSONB,
    "fetchedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "KeywordVolume_pkey" PRIMARY KEY ("keyword")
);

-- CreateIndex
CREATE INDEX "SiteRank_siteId_day_idx" ON "SiteRank"("siteId", "day");

-- CreateIndex
CREATE UNIQUE INDEX "SiteRank_siteId_query_day_key" ON "SiteRank"("siteId", "query", "day");

-- AddForeignKey
ALTER TABLE "SiteRank" ADD CONSTRAINT "SiteRank_siteId_fkey" FOREIGN KEY ("siteId") REFERENCES "Site"("id") ON DELETE CASCADE ON UPDATE CASCADE;
