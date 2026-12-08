-- CreateTable
CREATE TABLE "SiteConsent" (
    "id" TEXT NOT NULL,
    "siteId" TEXT NOT NULL,
    "consentId" TEXT NOT NULL,
    "choice" TEXT NOT NULL,
    "services" TEXT[],
    "siteVersion" INTEGER NOT NULL,
    "at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SiteConsent_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "SiteConsent_siteId_at_idx" ON "SiteConsent"("siteId", "at");

-- CreateIndex
CREATE INDEX "SiteConsent_siteId_consentId_idx" ON "SiteConsent"("siteId", "consentId");

-- AddForeignKey
ALTER TABLE "SiteConsent" ADD CONSTRAINT "SiteConsent_siteId_fkey" FOREIGN KEY ("siteId") REFERENCES "Site"("id") ON DELETE CASCADE ON UPDATE CASCADE;
