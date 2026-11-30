-- Why a customer stopped (Konkurs, Lukket/ophørt, Andet), reported with "Meld kunden stoppet".
ALTER TABLE "Deal" ADD COLUMN "stopReason" TEXT;
