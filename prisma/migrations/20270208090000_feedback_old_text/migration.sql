-- Tekst-feedback: the text as it stood when the customer wrote a new one (the new one is in "text").
ALTER TABLE "TourFeedback" ADD COLUMN "oldText" TEXT;
