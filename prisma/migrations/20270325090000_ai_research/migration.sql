-- CreateTable
CREATE TABLE "AiResearch" (
    "id" TEXT NOT NULL,
    "topic" TEXT NOT NULL,
    "branch" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "sources" JSONB NOT NULL,
    "createdByName" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AiResearch_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "AiResearch_topic_branch_createdAt_idx" ON "AiResearch"("topic", "branch", "createdAt");
