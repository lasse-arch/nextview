-- "Hæv aftalen og fakturér resten": the final invoice's rows, and invoices handed to debt collection.
ALTER TABLE "Invoice" ADD COLUMN "finalSettlement" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "Invoice" ADD COLUMN "debtCollectionAt" TIMESTAMP(3);
