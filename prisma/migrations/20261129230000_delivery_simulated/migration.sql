-- Testmodus für E-Mail: simulierter Versand (Kunde erhält nichts), Status ändern sich wie beim echten Versand.
ALTER TYPE "DeliveryStatus" ADD VALUE IF NOT EXISTS 'SIMULATED';
