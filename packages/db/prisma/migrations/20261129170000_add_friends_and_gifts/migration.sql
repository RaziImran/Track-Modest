-- Com/Drop related COM-15 friend/gift models

-- AlterTable
ALTER TABLE "UserGlobal" ADD COLUMN "globalGamesLeaderboardOptIn" BOOLEAN NOT NULL DEFAULT false;

-- CreateTable
CREATE TABLE "Friend" (
    "guildId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "friendUserId" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'accepted',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Friend_pkey" PRIMARY KEY ("guildId","userId","friendUserId")
);

-- CreateIndex
CREATE INDEX "Friend_guildId_userId_idx" ON "Friend"("guildId", "userId");

-- CreateIndex
CREATE INDEX "Friend_guildId_friendUserId_idx" ON "Friend"("guildId", "friendUserId");

-- CreateTable
CREATE TABLE "Gift" (
    "id" SERIAL NOT NULL,
    "guildId" TEXT NOT NULL,
    "giverId" TEXT NOT NULL,
    "receiverId" TEXT NOT NULL,
    "itemKey" TEXT NOT NULL,
    "quantity" INTEGER NOT NULL DEFAULT 1,
    "claimed" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Gift_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Gift_guildId_receiverId_claimed_idx" ON "Gift"("guildId", "receiverId", "claimed");

-- CreateIndex
CREATE INDEX "Gift_guildId_giverId_createdAt_idx" ON "Gift"("guildId", "giverId", "createdAt");
