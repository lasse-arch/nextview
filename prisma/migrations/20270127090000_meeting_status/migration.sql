-- How a meeting was cancelled (in Arpo or in Google Calendar), and a cancelled first meeting kept for the history.
ALTER TABLE "FollowUpMeeting" ADD COLUMN "cancelledVia" TEXT;
ALTER TABLE "FollowUpMeeting" ADD COLUMN "wasFirst" BOOLEAN NOT NULL DEFAULT false;
