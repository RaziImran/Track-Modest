-- ECO-07 Streaks model (§40.4)

-- CreateTable
CREATE TABLE "Streak" (
    "guildId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "type" TEXT NOT NULL DEFAULT 'daily',
    "dailyStreak" INTEGER NOT NULL DEFAULT 0,
    "novaStreak" INTEGER NOT NULL DEFAULT 0,
    "questStreak" INTEGER NOT NULL DEFAULT 0,
    "lastClaimDate" TIMESTAMP(3),
    "lastNovaDate" TIMESTAMP(3),
    "lastQuestDate" TIMESTAMP(3),
    "freezes" INTEGER NOT NULL DEFAULT 0,
    "freezeLastGranted" TIMESTAMP(3),

    CONSTRAINT "Streak_pkey" PRIMARY KEY ("guildId","userId","type")
);