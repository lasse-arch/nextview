-- AlterTable
ALTER TABLE "Site" ADD COLUMN "reviewToken" TEXT;

-- CreateTable
CREATE TABLE "SiteReview" (
    "id" TEXT NOT NULL,
    "siteId" TEXT NOT NULL,
    "version" INTEGER NOT NULL,
    "message" TEXT,
    "sentByName" TEXT,
    "pages" JSONB,
    "approvedAt" TIMESTAMP(3),
    "approvedByName" TEXT,
    "approvedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SiteReview_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SiteFeedback" (
    "id" TEXT NOT NULL,
    "siteId" TEXT NOT NULL,
    "reviewId" TEXT NOT NULL,
    "page" TEXT NOT NULL,
    "device" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "block" INTEGER,
    "field" TEXT,
    "spot" TEXT,
    "text" TEXT NOT NULL,
    "oldText" TEXT,
    "image" BYTEA,
    "author" TEXT,
    "authorId" TEXT,
    "status" TEXT NOT NULL DEFAULT 'ny',
    "answer" TEXT,
    "answerBy" TEXT,
    "answeredAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SiteFeedback_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Site_reviewToken_key" ON "Site"("reviewToken");

-- CreateIndex
CREATE UNIQUE INDEX "SiteReview_siteId_version_key" ON "SiteReview"("siteId", "version");

-- CreateIndex
CREATE INDEX "SiteFeedback_siteId_createdAt_idx" ON "SiteFeedback"("siteId", "createdAt");

-- CreateIndex
CREATE INDEX "SiteFeedback_reviewId_idx" ON "SiteFeedback"("reviewId");

-- AddForeignKey
ALTER TABLE "SiteReview" ADD CONSTRAINT "SiteReview_siteId_fkey" FOREIGN KEY ("siteId") REFERENCES "Site"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SiteFeedback" ADD CONSTRAINT "SiteFeedback_siteId_fkey" FOREIGN KEY ("siteId") REFERENCES "Site"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SiteFeedback" ADD CONSTRAINT "SiteFeedback_reviewId_fkey" FOREIGN KEY ("reviewId") REFERENCES "SiteReview"("id") ON DELETE CASCADE ON UPDATE CASCADE;
