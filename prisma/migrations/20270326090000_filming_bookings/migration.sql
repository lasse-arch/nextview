-- CreateTable
CREATE TABLE "FilmingBooking" (
    "id" TEXT NOT NULL,
    "dealId" TEXT NOT NULL,
    "at" TIMESTAMP(3) NOT NULL,
    "durationMinutes" INTEGER NOT NULL,
    "crewIds" TEXT NOT NULL,
    "bookedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "outcome" TEXT,
    "endedAt" TIMESTAMP(3),
    "endedById" TEXT,

    CONSTRAINT "FilmingBooking_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "FilmingBooking_dealId_at_idx" ON "FilmingBooking"("dealId", "at");

-- AddForeignKey
ALTER TABLE "FilmingBooking" ADD CONSTRAINT "FilmingBooking_dealId_fkey" FOREIGN KEY ("dealId") REFERENCES "Deal"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- The filming days already booked on deals become their first row.
INSERT INTO "FilmingBooking" ("id", "dealId", "at", "durationMinutes", "crewIds", "createdAt")
SELECT 'fb_' || md5("id"), "id", "filmingAt", COALESCE("filmingDurationMinutes", 120), COALESCE("filmingCrewIds", ''), CURRENT_TIMESTAMP
FROM "Deal" WHERE "filmingAt" IS NOT NULL;
