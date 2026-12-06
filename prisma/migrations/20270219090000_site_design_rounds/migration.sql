-- AlterTable
ALTER TABLE "Site" ADD COLUMN "designToken" TEXT;

-- CreateTable
CREATE TABLE "SiteDesignRound" (
    "id" TEXT NOT NULL,
    "siteId" TEXT NOT NULL,
    "number" INTEGER NOT NULL,
    "kind" TEXT NOT NULL,
    "message" TEXT,
    "brief" JSONB,
    "content" JSONB,
    "directions" TEXT[],
    "sentByName" TEXT,
    "deadline" TIMESTAMP(3),
    "answer" TEXT,
    "chosen" TEXT,
    "answeredAt" TIMESTAMP(3),
    "answeredByName" TEXT,
    "answeredById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SiteDesignRound_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SiteDesignNote" (
    "id" TEXT NOT NULL,
    "siteId" TEXT NOT NULL,
    "roundId" TEXT NOT NULL,
    "direction" TEXT,
    "page" TEXT,
    "spot" TEXT,
    "text" TEXT NOT NULL,
    "author" TEXT,
    "status" TEXT NOT NULL DEFAULT 'ny',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SiteDesignNote_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Site_designToken_key" ON "Site"("designToken");

-- CreateIndex
CREATE UNIQUE INDEX "SiteDesignRound_siteId_number_key" ON "SiteDesignRound"("siteId", "number");

-- CreateIndex
CREATE INDEX "SiteDesignNote_siteId_createdAt_idx" ON "SiteDesignNote"("siteId", "createdAt");

-- CreateIndex
CREATE INDEX "SiteDesignNote_roundId_idx" ON "SiteDesignNote"("roundId");

-- AddForeignKey
ALTER TABLE "SiteDesignRound" ADD CONSTRAINT "SiteDesignRound_siteId_fkey" FOREIGN KEY ("siteId") REFERENCES "Site"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SiteDesignNote" ADD CONSTRAINT "SiteDesignNote_siteId_fkey" FOREIGN KEY ("siteId") REFERENCES "Site"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SiteDesignNote" ADD CONSTRAINT "SiteDesignNote_roundId_fkey" FOREIGN KEY ("roundId") REFERENCES "SiteDesignRound"("id") ON DELETE CASCADE ON UPDATE CASCADE;
