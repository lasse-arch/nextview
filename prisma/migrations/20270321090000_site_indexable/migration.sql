-- AlterTable
ALTER TABLE "Site" ADD COLUMN "liveIndexable" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN "indexNowKey" TEXT;
