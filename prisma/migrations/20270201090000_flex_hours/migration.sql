-- "Efter behov": hourly paid without fixed hours - a minimum a week or a month, and any day of the week.
ALTER TABLE "Employee" ADD COLUMN "flexHours" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "Employee" ADD COLUMN "flexMinMinutes" INTEGER;
ALTER TABLE "Employee" ADD COLUMN "flexMinPer" TEXT;
