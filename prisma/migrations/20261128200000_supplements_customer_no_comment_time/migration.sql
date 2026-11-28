-- AlterTable
ALTER TABLE "Contact" ADD COLUMN     "customerNo" SERIAL NOT NULL,
ADD COLUMN     "leadCommentAt" TIMESTAMP(3),
ADD COLUMN     "leadCommentById" TEXT;

-- AlterTable
ALTER TABLE "Product" ADD COLUMN     "vatRate" DECIMAL(5,2) NOT NULL DEFAULT 19;

-- Kundennummern: bestehende Kontakte nach Anlagedatum ab 10001 durchnummerieren, Zähler danach fortsetzen
UPDATE "Contact" c SET "customerNo" = 10000 + x.rn
FROM (SELECT id, ROW_NUMBER() OVER (ORDER BY "createdAt", id) AS rn FROM "Contact") x
WHERE x.id = c.id;
SELECT setval('"Contact_customerNo_seq"', GREATEST((SELECT MAX("customerNo") FROM "Contact"), 10000));

-- CreateIndex
CREATE UNIQUE INDEX "Contact_customerNo_key" ON "Contact"("customerNo");

-- AddForeignKey
ALTER TABLE "Contact" ADD CONSTRAINT "Contact_leadCommentById_fkey" FOREIGN KEY ("leadCommentById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;


-- Zeitpunkt/Autor bestehender Kommentare aus der Kundenhistorie übernehmen
UPDATE "Contact" c SET "leadCommentAt" = a."createdAt", "leadCommentById" = a."userId"
FROM (SELECT DISTINCT ON ("contactId") "contactId", "createdAt", "userId" FROM "Activity" WHERE type = 'COMMENT' ORDER BY "contactId", "createdAt" DESC) a
WHERE a."contactId" = c.id AND c."leadComment" IS NOT NULL;

-- Produktkatalog: Nahrungsergänzungsmittel (Bruttopreise, ermäßigte USt. 7 %). Bestehende Artikelnummern bleiben unverändert.
INSERT INTO "Product" (id, name, sku, price, "vatRate", active, "createdAt", "updatedAt") VALUES
  ('prod_nem_001', 'Vitamin D3 + K2 Tropfen 50 ml', 'NEM-001', 24.90, 7, true, NOW(), NOW()),
  ('prod_nem_002', 'Omega-3 Fischöl 120 Kapseln', 'NEM-002', 29.90, 7, true, NOW(), NOW()),
  ('prod_nem_003', 'Magnesium 400 mg 120 Kapseln', 'NEM-003', 19.90, 7, true, NOW(), NOW()),
  ('prod_nem_004', 'Vitamin C 1000 mg Depot 100 Tabletten', 'NEM-004', 17.90, 7, true, NOW(), NOW()),
  ('prod_nem_005', 'Zink + Selen 90 Tabletten', 'NEM-005', 14.90, 7, true, NOW(), NOW()),
  ('prod_nem_006', 'Kollagen-Pulver 300 g', 'NEM-006', 39.90, 7, true, NOW(), NOW()),
  ('prod_nem_007', 'Probiotika-Komplex 60 Kapseln', 'NEM-007', 34.90, 7, true, NOW(), NOW()),
  ('prod_nem_008', 'Eisen + Vitamin C 60 Kapseln', 'NEM-008', 16.90, 7, true, NOW(), NOW()),
  ('prod_nem_009', 'Vitamin B12 1000 µg 60 Lutschtabletten', 'NEM-009', 15.90, 7, true, NOW(), NOW()),
  ('prod_nem_010', 'Multivitamin Komplett 120 Tabletten', 'NEM-010', 27.90, 7, true, NOW(), NOW())
ON CONFLICT (sku) DO NOTHING;
