-- CreateEnum
CREATE TYPE "LeadStatus" AS ENUM ('NEW', 'IN_PROGRESS', 'NO_ANSWER', 'CALLBACK', 'INTERESTED', 'MEETING_SCHEDULED', 'OFFER_SENT', 'EMAIL_SENT', 'WON', 'NOT_INTERESTED', 'WRONG_NUMBER', 'DO_NOT_CALL');

-- AlterTable
ALTER TABLE "Contact" ADD COLUMN     "lastContactAt" TIMESTAMP(3),
ADD COLUMN     "leadStatus" "LeadStatus" NOT NULL DEFAULT 'NEW',
ADD COLUMN     "leadStatusAt" TIMESTAMP(3);

-- CreateIndex
CREATE INDEX "Contact_ownerId_leadStatus_idx" ON "Contact"("ownerId", "leadStatus");

-- CreateIndex
CREATE INDEX "Contact_leadStatus_idx" ON "Contact"("leadStatus");

-- Bestehende Kontakte: Lead-Status und letzten Kontakt aus Anrufen/Deals ableiten

UPDATE "Contact" c SET "lastContactAt" = x.last
FROM (SELECT "contactId", MAX("startedAt") AS last FROM "Call" WHERE "contactId" IS NOT NULL GROUP BY "contactId") x
WHERE x."contactId" = c.id;

UPDATE "Contact" c SET "leadStatus" = CASE lc.disposition
    WHEN 'NO_ANSWER' THEN 'NO_ANSWER'::"LeadStatus"
    WHEN 'BUSY' THEN 'NO_ANSWER'::"LeadStatus"
    WHEN 'VOICEMAIL' THEN 'NO_ANSWER'::"LeadStatus"
    WHEN 'CALLBACK' THEN 'CALLBACK'::"LeadStatus"
    WHEN 'NOT_INTERESTED' THEN 'NOT_INTERESTED'::"LeadStatus"
    WHEN 'WRONG_NUMBER' THEN 'WRONG_NUMBER'::"LeadStatus"
    WHEN 'DO_NOT_CALL' THEN 'DO_NOT_CALL'::"LeadStatus"
    WHEN 'SUCCESS' THEN 'WON'::"LeadStatus"
    ELSE 'IN_PROGRESS'::"LeadStatus" END,
  "leadStatusAt" = lc."startedAt"
FROM (SELECT DISTINCT ON ("contactId") "contactId", disposition, "startedAt" FROM "Call"
      WHERE "contactId" IS NOT NULL AND disposition IS NOT NULL ORDER BY "contactId", "startedAt" DESC) lc
WHERE lc."contactId" = c.id;

UPDATE "Contact" c SET "leadStatus" = CASE d.stage WHEN 'OFFER' THEN 'OFFER_SENT'::"LeadStatus" ELSE 'WON'::"LeadStatus" END
FROM "Deal" d WHERE d."contactId" = c.id AND d.stage IN ('OFFER', 'WON');

UPDATE "Contact" c SET "leadStatus" = 'DO_NOT_CALL'
FROM "Phone" p JOIN "DoNotCall" n ON n.e164 = p.e164 WHERE p."contactId" = c.id;
