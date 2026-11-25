import { SlashCommandBuilder, PermissionFlagsBits, EmbedBuilder, ButtonBuilder, ButtonStyle, ActionRowBuilder } from "discord.js";
import { localizationsFor } from "@modest/i18n";
import type { BotCommand, CommandContext } from "@modest/shared";
import { giveawaysRepository } from "../repository.js";
import { parseDuration, buildGiveawayEmbed } from "../service.js";

export const giveawayCommand: BotCommand = {
  data: (() => {
    const b = new SlashCommandBuilder()
      .setName("giveaway")
      .setDescription("Manage giveaways")
      .setDescriptionLocalizations(localizationsFor("giveaway"))
      .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild);
    b.addSubcommand((s) =>
      s.setName("start").setDescription("Start a giveaway")
        .addStringOption((o) => o.setName("prize").setDescription("Prize").setRequired(true))
        .addStringOption((o) => o.setName("duration").setDescription("Duration e.g. 1h30m").setRequired(true))
        .addIntegerOption((o) => o.setName("winners").setDescription("Number of winners").setRequired(true).setMinValue(1))
        .addRoleOption((o) => o.setName("required_role").setDescription("Required role").setRequired(false))
        .addIntegerOption((o) => o.setName("min_level").setDescription("Min level").setRequired(false))
        .addIntegerOption((o) => o.setName("min_rep").setDescription("Min rep").setRequired(false))
        .addIntegerOption((o) => o.setName("min_account_age_days").setDescription("Min account age days").setRequired(false)),
    );
    b.addSubcommand((s) =>
      s.setName("end").setDescription("End early")
        .addStringOption((o) => o.setName("id").setDescription("Giveaway id").setRequired(true)),
    );
    b.addSubcommand((s) =>
      s.setName("reroll").setDescription("Reroll winners")
        .addStringOption((o) => o.setName("id").setDescription("Giveaway id").setRequired(true))
        .addIntegerOption((o) => o.setName("count").setDescription("Count").setRequired(false)),
    );
    b.addSubcommand((s) =>
      s.setName("cancel").setDescription("Cancel giveaway")
        .addStringOption((o) => o.setName("id").setDescription("Giveaway id").setRequired(true)),
    );
    return b;
  })(),
  module: "giveaways",
  staffLevel: "moderator",
  defaultMemberPermissions: PermissionFlagsBits.ManageGuild,
  defer: "ephemeral",
  async execute(ctx: CommandContext): Promise<void> {
    const interaction = ctx.interaction as any;
    const t = ctx.t as (key: string, params?: Record<string, unknown>) => string;
    await interaction.deferReply({ ephemeral: true });
    const guild = interaction.guild;
    if (!guild) { await interaction.editReply({ content: t("giveaways:error:notInServer"), allowedMentions: { parse: [] } }); return; }
    const sub = interaction.options.getSubcommand();
    if (sub === "start") {
      const prize = interaction.options.getString("prize", true);
      const duration = interaction.options.getString("duration", true);
      const winners = interaction.options.getInteger("winners", true);
      const requiredRole = interaction.options.getRole("required_role")?.id ?? undefined;
      const minLevel = interaction.options.getInteger("min_level");
      const minRep = interaction.options.getInteger("min_rep");
      const minAccountAgeDays = interaction.options.getInteger("min_account_age_days");
      const ms = parseDuration(duration);
      if (ms <= 0) { await interaction.editReply({ content: t("giveaways:error:badDuration"), allowedMentions: { parse: [] } }); return; }
      const requirements = { requiredRole, minLevel: minLevel ?? undefined, minRep: minRep ?? undefined, minAccountAgeDays: minAccountAgeDays ?? undefined };
      const endsAt = new Date(Date.now() + ms);
      const channel = interaction.channel;
      const embedData = buildGiveawayEmbed(prize, endsAt, winners, requirements, 0);
      const embed = new EmbedBuilder().setTitle(embedData.title ?? null).setDescription(embedData.description).addFields(embedData.fields as any);
      const btn = new ButtonBuilder().setCustomId("giveaway:enter:PLACEHOLDER").setLabel("🎉 Enter").setStyle(ButtonStyle.Primary);
      const row = new ActionRowBuilder<ButtonBuilder>().addComponents(btn);
      const msg = await channel.send({ embeds: [embed], components: [row], allowedMentions: { parse: [] } });
      const giveaway = await giveawaysRepository.createGiveaway({
        guildId: guild.id, channelId: channel.id, messageId: msg.id, hostId: interaction.user.id, prize, winnerCount: winners, requirements, endsAt,
      });
      const btn2 = new ButtonBuilder().setCustomId(`giveaway:enter:${giveaway.id}`).setLabel("🎉 Enter").setStyle(ButtonStyle.Primary);
      const row2 = new ActionRowBuilder<ButtonBuilder>().addComponents(btn2);
      await msg.edit({ components: [row2] }).catch(() => null);
      globalThis.setTimeout(() => { void (async () => {
        const g = await giveawaysRepository.getGiveaway(giveaway.id);
        if (g && !g.ended) {
          const { processEnd } = await import("../index.js");
          await processEnd(g.id);
        }
      })(); }, ms);
      await interaction.editReply({ content: t("giveaways:started", { id: giveaway.id }), allowedMentions: { parse: [] } });
      return;
    }
    if (sub === "end") {
      const id = interaction.options.getString("id", true);
      const { processEnd } = await import("../index.js");
      await processEnd(id);
      await interaction.editReply({ content: t("giveaways:ended"), allowedMentions: { parse: [] } });
      return;
    }
    if (sub === "cancel") {
      const id = interaction.options.getString("id", true);
      await giveawaysRepository.cancelGiveaway(id);
      await interaction.editReply({ content: t("giveaways:cancelled"), allowedMentions: { parse: [] } });
      return;
    }
    if (sub === "reroll") {
      const id = interaction.options.getString("id", true);
      const count = interaction.options.getInteger("count") ?? 1;
      const g = await giveawaysRepository.getGiveaway(id);
      if (!g) { await interaction.editReply({ content: t("giveaways:error:notFound"), allowedMentions: { parse: [] } }); return; }
      const guildMembers = new Set<string>(guild.members.cache.map((m: any) => m.id));
      const { pickWinners } = await import("../service.js");
      const winners = pickWinners(g.entrants, count, guildMembers);
      await giveawaysRepository.endGiveaway(g.id, [...g.winners, ...winners]);
      await interaction.editReply({ content: t("giveaways:rerolled", { winners: winners.map((w: string) => `<@${w}>`).join(", ") }), allowedMentions: { parse: [] } });
      return;
    }
  },
};
