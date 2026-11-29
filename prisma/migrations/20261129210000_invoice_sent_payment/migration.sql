-- AlterEnum
ALTER TYPE "ActivityType" ADD VALUE 'PAYMENT';

-- „In Bearbeitung“ entfällt, an seine Stelle tritt „Rechnung gesendet“. Bisherige „In Bearbeitung“-Leads → „Interessiert“.
-- (Bei IN_PROGRESS wurde keine Rechnung verschickt — daher nicht automatisch „Rechnung gesendet“.)
UPDATE "Contact" SET "leadStatus" = 'INTERESTED' WHERE "leadStatus" = 'IN_PROGRESS';
-- Leads mit bereits versendeter Rechnung (und noch nicht „Bestellung“) → „Rechnung gesendet“ folgt unten nach der Typänderung.

-- AlterEnum
CREATE TYPE "LeadStatus_new" AS ENUM ('NEW', 'NO_ANSWER', 'CALLBACK', 'INTERESTED', 'MEETING_SCHEDULED', 'OFFER_SENT', 'EMAIL_SENT', 'INVOICE_SENT', 'WON', 'NOT_INTERESTED', 'WRONG_NUMBER', 'DO_NOT_CALL');
ALTER TABLE "public"."Contact" ALTER COLUMN "leadStatus" DROP DEFAULT;
ALTER TABLE "Contact" ALTER COLUMN "leadStatus" TYPE "LeadStatus_new" USING ("leadStatus"::text::"LeadStatus_new");
ALTER TYPE "LeadStatus" RENAME TO "LeadStatus_old";
ALTER TYPE "LeadStatus_new" RENAME TO "LeadStatus";
DROP TYPE "public"."LeadStatus_old";
ALTER TABLE "Contact" ALTER COLUMN "leadStatus" SET DEFAULT 'NEW';

-- AlterTable
ALTER TABLE "Invoice" ADD COLUMN     "paidAt" TIMESTAMP(3),
ADD COLUMN     "paidById" TEXT;

-- AddForeignKey
ALTER TABLE "Invoice" ADD CONSTRAINT "Invoice_paidById_fkey" FOREIGN KEY ("paidById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;


UPDATE "Contact" c SET "leadStatus" = 'INVOICE_SENT'
WHERE c."leadStatus" NOT IN ('WON', 'DO_NOT_CALL', 'NOT_INTERESTED', 'WRONG_NUMBER')
  AND EXISTS (SELECT 1 FROM "Activity" a WHERE a."contactId" = c.id AND a.type = 'INVOICE' AND a.data->>'action' = 'sent' AND a.delivery IN ('SENT', 'CONFIRMED_BY_AGENT'));
