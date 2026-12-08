-- Goals per customer site with what we are doing now (lib/sites/goals.ts)
CREATE TABLE "SiteGoal" (
    "id" TEXT NOT NULL,
    "siteId" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "query" TEXT,
    "target" INTEGER NOT NULL,
    "startValue" INTEGER,
    "note" TEXT NOT NULL DEFAULT '',
    "status" TEXT NOT NULL DEFAULT 'aktiv',
    "reachedAt" TIMESTAMP(3),
    "createdByName" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "SiteGoal_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "SiteGoal_siteId_status_idx" ON "SiteGoal"("siteId", "status");
ALTER TABLE "SiteGoal" ADD CONSTRAINT "SiteGoal_siteId_fkey" FOREIGN KEY ("siteId") REFERENCES "Site"("id") ON DELETE CASCADE ON UPDATE CASCADE;
