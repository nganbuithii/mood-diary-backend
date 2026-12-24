-- AlterTable
ALTER TABLE "mood_entries" ADD COLUMN     "repliedAt" TIMESTAMP(3),
ADD COLUMN     "reply" TEXT,
ADD COLUMN     "returnOn" DATE,
ADD COLUMN     "returnOnHardDay" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "returnedAt" TIMESTAMP(3);

-- CreateIndex
CREATE INDEX "mood_entries_userId_returnOn_idx" ON "mood_entries"("userId", "returnOn");
