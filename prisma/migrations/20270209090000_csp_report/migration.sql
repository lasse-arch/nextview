-- Content-Security-Policy reports, counted per kind of block (src/app/api/csp-report).
CREATE TABLE "CspReport" (
    "id" TEXT NOT NULL,
    "directive" TEXT NOT NULL,
    "blocked" TEXT NOT NULL,
    "page" TEXT NOT NULL,
    "count" INTEGER NOT NULL DEFAULT 1,
    "firstAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CspReport_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "CspReport_directive_blocked_page_key" ON "CspReport"("directive", "blocked", "page");
CREATE INDEX "CspReport_lastAt_idx" ON "CspReport"("lastAt");
