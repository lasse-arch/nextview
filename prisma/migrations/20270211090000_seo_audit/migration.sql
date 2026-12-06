-- SEO/GEO analyses of websites (src/lib/seo-audit), kept under the customer.
CREATE TABLE "SeoAudit" (
    "id" TEXT NOT NULL,
    "url" TEXT NOT NULL,
    "host" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'RUNNING',
    "error" TEXT,
    "dealId" TEXT,
    "createdById" TEXT,
    "scores" JSONB,
    "result" JSONB,
    "summary" TEXT,
    "sharedAt" TIMESTAMP(3),
    "sentAt" TIMESTAMP(3),
    "sentTo" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "finishedAt" TIMESTAMP(3),

    CONSTRAINT "SeoAudit_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "SeoAudit_dealId_createdAt_idx" ON "SeoAudit"("dealId", "createdAt");
CREATE INDEX "SeoAudit_createdAt_idx" ON "SeoAudit"("createdAt");
CREATE INDEX "SeoAudit_createdById_createdAt_idx" ON "SeoAudit"("createdById", "createdAt");

ALTER TABLE "SeoAudit" ADD CONSTRAINT "SeoAudit_dealId_fkey" FOREIGN KEY ("dealId") REFERENCES "Deal"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "SeoAudit" ADD CONSTRAINT "SeoAudit_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
