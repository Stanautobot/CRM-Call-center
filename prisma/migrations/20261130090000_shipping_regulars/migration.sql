-- Versand/Zustellung, Sendungsnummer an Kunden, Zuweisung durch Administrator; Stammkunden.
ALTER TYPE "ActivityType" ADD VALUE 'SHIPMENT';
ALTER TYPE "ActivityType" ADD VALUE 'TRACKING';
ALTER TYPE "ActivityType" ADD VALUE 'OWNER_CHANGE';

-- AlterTable
ALTER TABLE "Contact" ADD COLUMN     "isRegular" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "orderStage" "OrderStatus",
ADD COLUMN     "regularSince" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "Order" ADD COLUMN     "carrier" TEXT,
ADD COLUMN     "deliveredAt" TIMESTAMP(3),
ADD COLUMN     "shippedAt" TIMESTAMP(3),
ADD COLUMN     "trackingNumber" TEXT;


-- Bestehende „Bestellung“-Leads: Stand aus der letzten Bestellung übernehmen (sonst „bezahlt“)
UPDATE "Contact" c SET "orderStage" = COALESCE(
  (SELECT o.status FROM "Order" o WHERE o."contactId" = c.id AND o.status IN ('PAID','SHIPPED','DELIVERED') ORDER BY o."orderedAt" DESC LIMIT 1),
  'PAID')
WHERE c."leadStatus" = 'WON';
