-- Betalingspåmindelser: each invoice's step in the reminder flow, and a pause per customer.
ALTER TABLE "Invoice" ADD COLUMN "dunningStep" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "Invoice" ADD COLUMN "dunningAt" TIMESTAMP(3);
ALTER TABLE "Invoice" ADD COLUMN "dunningError" TEXT;
ALTER TABLE "Deal" ADD COLUMN "dunningPaused" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "Invoice" ADD COLUMN "dunningFirstMailId" TEXT;
ALTER TABLE "Invoice" ADD COLUMN "dunningLastMailId" TEXT;
