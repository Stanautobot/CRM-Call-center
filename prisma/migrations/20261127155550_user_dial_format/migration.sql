-- CreateEnum
CREATE TYPE "DialNumberFormat" AS ENUM ('E164', 'INTL00', 'NATIONAL');

-- AlterTable
ALTER TABLE "User" ADD COLUMN     "copyOnDial" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "dialFormat" "DialNumberFormat" NOT NULL DEFAULT 'E164',
ADD COLUMN     "sipDomain" TEXT;
