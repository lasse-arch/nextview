-- The two mail ids were added to 20270131090000_dunning after it had already run in production - so here as well.
-- IF NOT EXISTS: a database that got the edited version already has them.
ALTER TABLE "Invoice" ADD COLUMN IF NOT EXISTS "dunningFirstMailId" TEXT;
ALTER TABLE "Invoice" ADD COLUMN IF NOT EXISTS "dunningLastMailId" TEXT;
