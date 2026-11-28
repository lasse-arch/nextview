-- Follow-up meetings with a customer after the first one - never counted as a booked meeting.
CREATE TABLE "FollowUpMeeting" (
    "id" TEXT NOT NULL,
    "dealId" TEXT NOT NULL,
    "at" TIMESTAMP(3) NOT NULL,
    "durationMinutes" INTEGER NOT NULL DEFAULT 30,
    "online" BOOLEAN NOT NULL DEFAULT false,
    "googleEventId" TEXT,
    "organizerId" TEXT,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "cancelledAt" TIMESTAMP(3),

    CONSTRAINT "FollowUpMeeting_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "FollowUpMeeting_dealId_idx" ON "FollowUpMeeting"("dealId");
CREATE INDEX "FollowUpMeeting_at_idx" ON "FollowUpMeeting"("at");

ALTER TABLE "FollowUpMeeting" ADD CONSTRAINT "FollowUpMeeting_dealId_fkey" FOREIGN KEY ("dealId") REFERENCES "Deal"("id") ON DELETE CASCADE ON UPDATE CASCADE;
