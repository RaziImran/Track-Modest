CREATE TABLE "GuardrailSettings" (
  "guildId" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "showDropOdds" BOOLEAN NOT NULL DEFAULT true,
  "breakReminderEnabled" BOOLEAN NOT NULL DEFAULT true,
  "leaderboardOptOut" BOOLEAN NOT NULL DEFAULT false,
  "privacyOptOut" BOOLEAN NOT NULL DEFAULT false,
  CONSTRAINT "GuardrailSettings_pkey" PRIMARY KEY ("guildId", "userId")
);