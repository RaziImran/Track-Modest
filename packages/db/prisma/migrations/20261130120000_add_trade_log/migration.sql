-- GAME-08 Trading trade log (§27.7)

-- CreateTable
CREATE TABLE "TradeLog" (
    "id" BIGSERIAL NOT NULL,
    "guildId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "partnerId" TEXT NOT NULL,
    "givenCoins" BIGINT NOT NULL DEFAULT 0,
    "receivedCoins" BIGINT NOT NULL DEFAULT 0,
    "givenItems" JSONB NOT NULL DEFAULT '[]',
    "receivedItems" JSONB NOT NULL DEFAULT '[]',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TradeLog_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "TradeLog_guildId_userId_createdAt_idx" ON "TradeLog"("guildId", "userId", "createdAt");