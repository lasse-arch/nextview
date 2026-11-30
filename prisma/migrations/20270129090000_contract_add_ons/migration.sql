-- Tillægskontrakter: one more product on a customer's existing deal, with its own contract, binding and live date.
CREATE TABLE "ContractAddOn" (
    "id" TEXT NOT NULL,
    "dealId" TEXT NOT NULL,
    "products" JSONB NOT NULL,
    "soldProduct" TEXT NOT NULL,
    "saleAmount" INTEGER NOT NULL,
    "establishmentFee" INTEGER NOT NULL DEFAULT 0,
    "bindingMonths" INTEGER NOT NULL,
    "noticePeriodMonths" INTEGER NOT NULL,
    "autoRenew" BOOLEAN NOT NULL DEFAULT true,
    "establishmentOnApproval" BOOLEAN NOT NULL DEFAULT false,
    "docusealSubmissionId" TEXT,
    "contractStatus" "ContractStatus" NOT NULL DEFAULT 'SENT',
    "sentAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "sentById" TEXT NOT NULL,
    "viewedAt" TIMESTAMP(3),
    "signedAt" TIMESTAMP(3),
    "liveAt" TIMESTAMP(3),
    "endDate" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "ContractAddOn_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "ContractAddOn_docusealSubmissionId_key" ON "ContractAddOn"("docusealSubmissionId");
CREATE INDEX "ContractAddOn_dealId_idx" ON "ContractAddOn"("dealId");
ALTER TABLE "ContractAddOn" ADD CONSTRAINT "ContractAddOn_dealId_fkey" FOREIGN KEY ("dealId") REFERENCES "Deal"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ContractAddOn" ADD CONSTRAINT "ContractAddOn_sentById_fkey" FOREIGN KEY ("sentById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Invoices: an add-on's own rows (addOnKey = its id, "" for the deal's own), same unique key otherwise.
ALTER TABLE "Invoice" ADD COLUMN "addOnId" TEXT;
ALTER TABLE "Invoice" ADD COLUMN "addOnKey" TEXT NOT NULL DEFAULT '';
DROP INDEX "Invoice_dealId_termNumber_quarterIndex_key";
CREATE UNIQUE INDEX "Invoice_dealId_termNumber_quarterIndex_addOnKey_key" ON "Invoice"("dealId", "termNumber", "quarterIndex", "addOnKey");
ALTER TABLE "Invoice" ADD CONSTRAINT "Invoice_addOnId_fkey" FOREIGN KEY ("addOnId") REFERENCES "ContractAddOn"("id") ON DELETE NO ACTION ON UPDATE CASCADE;

-- Commission: the deal's own (addOnId null) plus one per signed add-on.
DROP INDEX "Commission_dealId_key";
CREATE INDEX "Commission_dealId_idx" ON "Commission"("dealId");
ALTER TABLE "Commission" ADD COLUMN "addOnId" TEXT;
CREATE UNIQUE INDEX "Commission_addOnId_key" ON "Commission"("addOnId");
ALTER TABLE "Commission" ADD CONSTRAINT "Commission_addOnId_fkey" FOREIGN KEY ("addOnId") REFERENCES "ContractAddOn"("id") ON DELETE CASCADE ON UPDATE CASCADE;
