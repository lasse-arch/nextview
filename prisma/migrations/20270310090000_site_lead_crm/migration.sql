-- Mini-CRM: where a form message came from, its status changes and notes.
ALTER TABLE "SiteLead" ADD COLUMN "statusAt" TIMESTAMP(3),
ADD COLUMN "channel" TEXT,
ADD COLUMN "referrer" TEXT,
ADD COLUMN "utmSource" TEXT,
ADD COLUMN "utmMedium" TEXT,
ADD COLUMN "utmCampaign" TEXT,
ADD COLUMN "utmTerm" TEXT,
ADD COLUMN "adClick" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN "landing" TEXT;

CREATE TABLE "SiteLeadNote" (
    "id" TEXT NOT NULL,
    "leadId" TEXT NOT NULL,
    "kind" TEXT NOT NULL DEFAULT 'note',
    "text" TEXT NOT NULL,
    "byName" TEXT,
    "byTeam" BOOLEAN NOT NULL DEFAULT false,
    "userId" TEXT,
    "accountId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SiteLeadNote_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "SiteLeadNote_leadId_createdAt_idx" ON "SiteLeadNote"("leadId", "createdAt");

ALTER TABLE "SiteLeadNote" ADD CONSTRAINT "SiteLeadNote_leadId_fkey" FOREIGN KEY ("leadId") REFERENCES "SiteLead"("id") ON DELETE CASCADE ON UPDATE CASCADE;
