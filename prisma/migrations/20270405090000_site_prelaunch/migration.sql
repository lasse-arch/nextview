-- "Klar til udgivelse" (lib/sites/prelaunch.ts): a review of the whole unpublished site, started by the team with a button,
-- and the team's shared ticks on its to-do list and the launch checklist.
CREATE TABLE "SitePrelaunch" (
    "id" TEXT NOT NULL,
    "siteId" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'RUNNING',
    "error" TEXT,
    "result" JSONB,
    "costUsd" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "createdByName" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "finishedAt" TIMESTAMP(3),

    CONSTRAINT "SitePrelaunch_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "SitePrelaunch_siteId_createdAt_idx" ON "SitePrelaunch"("siteId", "createdAt");

ALTER TABLE "SitePrelaunch" ADD CONSTRAINT "SitePrelaunch_siteId_fkey" FOREIGN KEY ("siteId") REFERENCES "Site"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "Site" ADD COLUMN "prelaunchTicks" JSONB;
