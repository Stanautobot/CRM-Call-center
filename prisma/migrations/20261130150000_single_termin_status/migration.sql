-- Ein einziger Termin-Status: „Termin vereinbart“ (MEETING_SCHEDULED) geht in „Termin“ (CALLBACK, mit Datum/Uhrzeit) auf.
UPDATE "Contact" SET "leadStatus" = 'CALLBACK' WHERE "leadStatus" = 'MEETING_SCHEDULED';

-- AlterEnum
CREATE TYPE "LeadStatus_new" AS ENUM ('NEW', 'NO_ANSWER', 'CALLBACK', 'INTERESTED', 'OFFER_SENT', 'EMAIL_SENT', 'INVOICE_SENT', 'WON', 'NOT_INTERESTED', 'WRONG_NUMBER', 'DO_NOT_CALL');
ALTER TABLE "public"."Contact" ALTER COLUMN "leadStatus" DROP DEFAULT;
ALTER TABLE "Contact" ALTER COLUMN "leadStatus" TYPE "LeadStatus_new" USING ("leadStatus"::text::"LeadStatus_new");
ALTER TYPE "LeadStatus" RENAME TO "LeadStatus_old";
ALTER TYPE "LeadStatus_new" RENAME TO "LeadStatus";
DROP TYPE "public"."LeadStatus_old";
ALTER TABLE "Contact" ALTER COLUMN "leadStatus" SET DEFAULT 'NEW';

