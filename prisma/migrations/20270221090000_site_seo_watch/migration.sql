-- CreateTable
CREATE TABLE "SiteSeoCheck" (
    "id" TEXT NOT NULL,
    "siteId" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'RUNNING',
    "error" TEXT,
    "trigger" TEXT NOT NULL DEFAULT 'manuel',
    "result" JSONB,
    "summary" TEXT,
    "costUsd" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "createdByName" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "finishedAt" TIMESTAMP(3),

    CONSTRAINT "SiteSeoCheck_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SiteSeoCard" (
    "id" TEXT NOT NULL,
    "siteId" TEXT NOT NULL,
    "checkId" TEXT,
    "area" TEXT NOT NULL,
    "priority" INTEGER NOT NULL DEFAULT 2,
    "title" TEXT NOT NULL,
    "why" TEXT NOT NULL,
    "how" TEXT NOT NULL,
    "effect" TEXT NOT NULL,
    "fix" JSONB,
    "brief" JSONB,
    "status" TEXT NOT NULL DEFAULT 'ny',
    "key" TEXT NOT NULL,
    "doneByName" TEXT,
    "doneAt" TIMESTAMP(3),
    "outcome" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SiteSeoCard_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "SiteSeoCheck_siteId_createdAt_idx" ON "SiteSeoCheck"("siteId", "createdAt");

-- CreateIndex
CREATE INDEX "SiteSeoCard_siteId_status_idx" ON "SiteSeoCard"("siteId", "status");

-- CreateIndex
CREATE INDEX "SiteSeoCard_siteId_createdAt_idx" ON "SiteSeoCard"("siteId", "createdAt");

-- AddForeignKey
ALTER TABLE "SiteSeoCheck" ADD CONSTRAINT "SiteSeoCheck_siteId_fkey" FOREIGN KEY ("siteId") REFERENCES "Site"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SiteSeoCard" ADD CONSTRAINT "SiteSeoCard_siteId_fkey" FOREIGN KEY ("siteId") REFERENCES "Site"("id") ON DELETE CASCADE ON UPDATE CASCADE;
