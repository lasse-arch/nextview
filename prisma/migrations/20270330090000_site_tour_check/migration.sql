-- What a website shows of a virtual tour (Leadgeneration's scanner, lib/tour-scan): one row per domain, so a found
-- lead and a deal with the same website share it.
CREATE TABLE "SiteTourCheck" (
    "id" TEXT NOT NULL,
    "domain" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "platform" TEXT,
    "tourUrl" TEXT,
    "note" TEXT,
    "pagesRead" INTEGER NOT NULL DEFAULT 0,
    "error" TEXT,
    "checkedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "checkedById" TEXT,

    CONSTRAINT "SiteTourCheck_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "SiteTourCheck_domain_key" ON "SiteTourCheck"("domain");
CREATE INDEX "SiteTourCheck_status_idx" ON "SiteTourCheck"("status");
