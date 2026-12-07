-- Mails to the families (Ønsk et besøg): sender, texts, settings, and what was sent.
ALTER TABLE "Site" ADD COLUMN     "familyMails" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "mailDomainId" TEXT,
ADD COLUMN     "mailDomainStatus" TEXT,
ADD COLUMN     "mailFrom" TEXT,
ADD COLUMN     "mailTexts" JSONB,
ADD COLUMN     "visitSettings" JSONB;
ALTER TABLE "SiteLead" ADD COLUMN     "reminderSentAt" TIMESTAMP(3),
ADD COLUMN     "thanksSentAt" TIMESTAMP(3);
