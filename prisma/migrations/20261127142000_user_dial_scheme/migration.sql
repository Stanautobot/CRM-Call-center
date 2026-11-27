-- CreateEnum
CREATE TYPE "DialScheme" AS ENUM ('TEL', 'SIP', 'CALLTO');

-- AlterTable
ALTER TABLE "User" ADD COLUMN     "dialScheme" "DialScheme" NOT NULL DEFAULT 'TEL';
