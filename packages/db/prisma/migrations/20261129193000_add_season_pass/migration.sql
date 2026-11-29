-- ECO-05 Season Pass models

-- CreateTable
CREATE TABLE "Season" (
    "seasonId" TEXT NOT NULL,
    "startDate" TIMESTAMP(3) NOT NULL,
    "endDate" TIMESTAMP(3) NOT NULL,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "tierCount" INTEGER NOT NULL DEFAULT 50,

    CONSTRAINT "Season_pkey" PRIMARY KEY ("seasonId")
);

-- CreateTable
CREATE TABLE "SeasonProgress" (
    "guildId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "seasonId" TEXT NOT NULL,
    "seasonXp" INTEGER NOT NULL DEFAULT 0,
    "claimedTiers" INTEGER[] NOT NULL DEFAULT '{}',

    CONSTRAINT "SeasonProgress_pkey" PRIMARY KEY ("guildId","userId","seasonId")
);

-- CreateIndex
CREATE INDEX "SeasonProgress_seasonId_idx" ON "SeasonProgress"("seasonId");
