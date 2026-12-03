-- "Send samlet til gennemgang": tours sent to the customer in one mail share an id (reminders and "rettelser lavet" go out together too).
ALTER TABLE "Tour" ADD COLUMN "reviewBatch" TEXT;
CREATE INDEX "Tour_reviewBatch_idx" ON "Tour"("reviewBatch");
