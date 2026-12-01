-- "Spørg videre" on a meeting brief or a call card: the question and nextviewAI's answer, kept with the brief.
CREATE TABLE "BriefFollowUp" (
    "id" TEXT NOT NULL,
    "briefKind" TEXT NOT NULL,
    "briefId" TEXT NOT NULL,
    "question" TEXT NOT NULL,
    "answer" TEXT NOT NULL,
    "sources" JSONB NOT NULL DEFAULT '[]',
    "createdById" TEXT,
    "createdByName" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "BriefFollowUp_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "BriefFollowUp_briefKind_briefId_createdAt_idx" ON "BriefFollowUp"("briefKind", "briefId", "createdAt");
