-- Status „Interessiert“ entfällt: Interessierte bekommen ein Angebot oder eine Rechnung.
-- Bisherige „Interessiert“-Leads → „Neu“ (mit Vermerk in der Kundenhistorie, damit der Operator sie wiedererkennt).
INSERT INTO "Activity" ("id", "contactId", "userId", "type", "data", "createdAt")
SELECT 'mig_int_' || c.id, c.id, NULL, 'STATUS_CHANGE', '{"from":"INTERESTED","to":"NEW","via":"migration"}'::jsonb, NOW()
FROM "Contact" c WHERE c."leadStatus" = 'INTERESTED';
UPDATE "Contact" SET "leadStatus" = 'NEW', "leadStatusAt" = NOW() WHERE "leadStatus" = 'INTERESTED';

-- AlterEnum
CREATE TYPE "LeadStatus_new" AS ENUM ('NEW', 'NO_ANSWER', 'CALLBACK', 'OFFER_SENT', 'EMAIL_SENT', 'INVOICE_SENT', 'WON', 'NOT_INTERESTED', 'WRONG_NUMBER', 'DO_NOT_CALL');
ALTER TABLE "public"."Contact" ALTER COLUMN "leadStatus" DROP DEFAULT;
ALTER TABLE "Contact" ALTER COLUMN "leadStatus" TYPE "LeadStatus_new" USING ("leadStatus"::text::"LeadStatus_new");
ALTER TYPE "LeadStatus" RENAME TO "LeadStatus_old";
ALTER TYPE "LeadStatus_new" RENAME TO "LeadStatus";
DROP TYPE "public"."LeadStatus_old";
ALTER TABLE "Contact" ALTER COLUMN "leadStatus" SET DEFAULT 'NEW';

