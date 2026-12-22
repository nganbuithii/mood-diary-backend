-- CreateTable
CREATE TABLE "outgoing_letters" (
    "id" TEXT NOT NULL,
    "senderId" TEXT NOT NULL,
    "recipientEmail" TEXT NOT NULL,
    "recipientName" TEXT,
    "accessToken" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "moodAtWriting" "Mood",
    "deliverAt" TIMESTAMP(3) NOT NULL,
    "openedAt" TIMESTAMP(3),
    "noticeSentAt" TIMESTAMP(3),
    "noticeAttempts" INTEGER NOT NULL DEFAULT 0,
    "deliveryEmailSentAt" TIMESTAMP(3),
    "deliveryEmailAttempts" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "outgoing_letters_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "email_opt_outs" (
    "emailHash" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "email_opt_outs_pkey" PRIMARY KEY ("emailHash")
);

-- CreateIndex
CREATE UNIQUE INDEX "outgoing_letters_accessToken_key" ON "outgoing_letters"("accessToken");

-- CreateIndex
CREATE INDEX "outgoing_letters_senderId_createdAt_idx" ON "outgoing_letters"("senderId", "createdAt");

-- CreateIndex
CREATE INDEX "outgoing_letters_noticeSentAt_deliverAt_idx" ON "outgoing_letters"("noticeSentAt", "deliverAt");

-- CreateIndex
CREATE INDEX "outgoing_letters_deliveryEmailSentAt_deliverAt_idx" ON "outgoing_letters"("deliveryEmailSentAt", "deliverAt");

-- AddForeignKey
ALTER TABLE "outgoing_letters" ADD CONSTRAINT "outgoing_letters_senderId_fkey" FOREIGN KEY ("senderId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

