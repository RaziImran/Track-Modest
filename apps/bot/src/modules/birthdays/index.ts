// §17.2 Birthdays — module registration, hourly sweep, and Discord wiring.
import { client } from "../../client.js";
import { EmbedBuilder, type TextChannel } from "discord.js";
import { registerCommand } from "../../core/commandRegistry.js";
import { COLORS } from "../../core/reply.js";
import { birthdayCommand } from "./commands/birthday.js";
import { timezoneCommand } from "./commands/timezone.js";
import { BirthdaysRepository } from "./repository.js";
import { isBirthdayToday } from "./service.js";

export const birthdayRepository = new BirthdaysRepository({
  redisUrl: process.env["REDIS_URL"] ?? "",
});

registerCommand(birthdayCommand, import.meta.url);
registerCommand(timezoneCommand, import.meta.url);

const T = (key: string, _params?: Record<string, unknown>): string => key;

// ───────────────────────────── Hourly birthday sweep ─────────────────────────────

async function runBirthdaySweep(): Promise<void> {
  const now = new Date();
  // Iterate over cached guilds
  for (const guild of client.guilds.cache.values()) {
    try {
      const settings = await birthdayRepository.getBirthdaySettings(guild.id);
      if (!settings.enabled || !settings.channelId || !settings.announceEnabled) continue;

      const members = await birthdayRepository.getMembersWithBirthdays(guild.id);
      if (members.length === 0) continue;

      const birthdayMembers = members.filter((m) =>
        isBirthdayToday(m.birthday, m.timezone ?? "UTC", now)
      );

      if (birthdayMembers.length === 0) continue;

      const channel = await guild.channels.fetch(settings.channelId).catch(() => null);
      if (!channel || !channel.isTextBased()) continue;

      const textChannel = channel as TextChannel;

      for (const member of birthdayMembers) {
        try {
          const guildMember = await guild.members.fetch(member.userId).catch(() => null);
          if (!guildMember) continue;

          // Post announcement
          const embed = new EmbedBuilder()
            .setTitle(T("birthdays:announce:title"))
            .setDescription(
              T("birthdays:announce:body", { user: `<@${member.userId}>` })
            )
            .setColor(COLORS.success)
            .setTimestamp();

          await textChannel.send({
            embeds: [embed.toJSON() as any],
            allowedMentions: { parse: [] },
          });

          // Assign birthday role for 24h
          if (settings.roleId) {
            const roleId = settings.roleId;
            try {
              await guildMember.roles.add(roleId, "Birthday role (24h)");

              // Schedule removal after 24h
              globalThis.setTimeout(async () => {
                try {
                  const freshMember = await guild.members.fetch(member.userId).catch(() => null);
                  if (freshMember) {
                    await freshMember.roles.remove(roleId, "Birthday role expired (24h)");
                  }
                } catch {
                  // Ignore removal errors
                }
              }, 24 * 60 * 60 * 1000);
            } catch {
              // Role may be missing or above bot - ignore
            }
          }
        } catch {
          // Ignore individual member errors
        }
      }
    } catch {
      // Ignore guild-level errors, continue to next guild
    }
  }
}

// Hourly sweep (unref so it doesn't block process exit)
const birthdayTimer = globalThis.setInterval(() => {
  void runBirthdaySweep();
}, 60 * 60 * 1000);
birthdayTimer.unref?.();