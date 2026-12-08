-- The customer's own corrections from /kunde (lib/sites/site-edit.ts)
CREATE TABLE "SiteEdit" (
    "id" TEXT NOT NULL,
    "siteId" TEXT NOT NULL,
    "accountId" TEXT,
    "author" TEXT,
    "version" INTEGER NOT NULL,
    "changes" JSONB NOT NULL,
    "note" TEXT,
    "status" TEXT NOT NULL DEFAULT 'ny',
    "answer" TEXT,
    "decidedByName" TEXT,
    "decidedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "SiteEdit_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "SiteEdit_siteId_status_idx" ON "SiteEdit"("siteId", "status");
ALTER TABLE "SiteEdit" ADD CONSTRAINT "SiteEdit_siteId_fkey" FOREIGN KEY ("siteId") REFERENCES "Site"("id") ON DELETE CASCADE ON UPDATE CASCADE;
