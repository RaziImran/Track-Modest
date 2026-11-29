CREATE TABLE "Reminder" (
  "id" TEXT NOT NULL,
  "guildId" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "reminderType" TEXT NOT NULL DEFAULT 'daily',
  "enabled" BOOLEAN NOT NULL DEFAULT false,
  "quietHoursStart" INTEGER NOT NULL DEFAULT 22,
  "quietHoursEnd" INTEGER NOT NULL DEFAULT 8,
  "lastReminderDate" TIMESTAMP(3),
  "timezone" TEXT NOT NULL DEFAULT 'UTC',
  CONSTRAINT "Reminder_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "Reminder_guildId_userId_reminderType_key" ON "Reminder"("guildId", "userId", "reminderType");
