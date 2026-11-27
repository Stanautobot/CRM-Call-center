-- AlterTable
ALTER TABLE "Call" ADD COLUMN     "wrapUpSec" INTEGER;

-- CreateTable
CREATE TABLE "AgentStatusLog" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "status" "AgentStatus" NOT NULL,
    "startedAt" TIMESTAMP(3) NOT NULL,
    "endedAt" TIMESTAMP(3),

    CONSTRAINT "AgentStatusLog_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "AgentStatusLog_userId_startedAt_idx" ON "AgentStatusLog"("userId", "startedAt");

-- CreateIndex
CREATE INDEX "AgentStatusLog_startedAt_idx" ON "AgentStatusLog"("startedAt");

-- AddForeignKey
ALTER TABLE "AgentStatusLog" ADD CONSTRAINT "AgentStatusLog_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
