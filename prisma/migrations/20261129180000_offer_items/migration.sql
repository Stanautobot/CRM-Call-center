-- AlterTable
ALTER TABLE "Invoice" ADD COLUMN     "lines" JSONB;

-- CreateTable
CREATE TABLE "OfferItem" (
    "id" TEXT NOT NULL,
    "contactId" TEXT NOT NULL,
    "productId" TEXT,
    "productName" TEXT NOT NULL,
    "unitPrice" DECIMAL(12,2) NOT NULL,
    "vatRate" DECIMAL(5,2) NOT NULL,
    "quantity" INTEGER NOT NULL DEFAULT 1,
    "discountPct" INTEGER,
    "position" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "OfferItem_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "OfferItem_contactId_position_idx" ON "OfferItem"("contactId", "position");

-- AddForeignKey
ALTER TABLE "OfferItem" ADD CONSTRAINT "OfferItem_contactId_fkey" FOREIGN KEY ("contactId") REFERENCES "Contact"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OfferItem" ADD CONSTRAINT "OfferItem_productId_fkey" FOREIGN KEY ("productId") REFERENCES "Product"("id") ON DELETE SET NULL ON UPDATE CASCADE;


-- Bisher gewähltes Produkt des Leads (Menge, Rabatt) wird Position 1 des Angebots
INSERT INTO "OfferItem" ("id", "contactId", "productId", "productName", "unitPrice", "vatRate", "quantity", "discountPct", "position")
SELECT 'oi_' || c.id, c.id, p.id, p.name, COALESCE(p.price, 0), p."vatRate", c."productQty", c."discountPct", 1
FROM "Contact" c JOIN "Product" p ON p.id = c."productId"
WHERE c."deletedAt" IS NULL;
