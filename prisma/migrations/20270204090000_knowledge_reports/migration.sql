-- Reports the team gives nextviewAI (Generator → Spørg → Rapporter), kept as its notes with the key numbers.
CREATE TABLE "KnowledgeReport" (
    "id" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "publisher" TEXT,
    "year" INTEGER,
    "topics" TEXT,
    "url" TEXT,
    "fileName" TEXT,
    "notes" TEXT NOT NULL,
    "createdById" TEXT,
    "createdByName" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "KnowledgeReport_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "KnowledgeReport_createdAt_idx" ON "KnowledgeReport"("createdAt");
