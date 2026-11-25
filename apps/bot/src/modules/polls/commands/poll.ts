import { SlashCommandBuilder, PermissionFlagsBits, EmbedBuilder, ActionRowBuilder, ModalBuilder, TextInputBuilder, TextInputStyle } from "discord.js";
import { localizationsFor } from "@modest/i18n";
import type { BotCommand, CommandContext } from "@modest/shared";
import { pollsRepository } from "../repository.js";
import type { PollOption } from "../schemas.js";

export const pollCommand: BotCommand = {
  data: (() => {
    const b = new SlashCommandBuilder()
      .setName("poll")
      .setDescription("Create and manage polls")
      .setDescriptionLocalizations(localizationsFor("poll"))
      .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild);
    b.addSubcommand((s) =>
      s.setName("create").setDescription("Create a new poll").addStringOption((o) =>
        o.setName("options").setDescription("Options (one per line, max 5)").setRequired(true),
      ),
    );
    b.addSubcommand((s) =>
      s.setName("end").setDescription("End a poll early").addStringOption((o) => o.setName("id").setDescription("Poll ID").setRequired(true)),
    );
    b.addSubcommand((s) =>
      s.setName("results").setDescription("View poll results").addStringOption((o) => o.setName("id").setDescription("Poll ID").setRequired(true)),
    );
    return b;
  })(),
  module: "polls",
  staffLevel: "moderator",
  defaultMemberPermissions: PermissionFlagsBits.ManageGuild,
  defer: "ephemeral",
  async execute(ctx: CommandContext): Promise<void> {
    const interaction = ctx.interaction as any;
    const t = ctx.t as (key: string, params?: Record<string, unknown>) => string;
    await interaction.deferReply({ ephemeral: true });
    const guild = interaction.guild;
    if (!guild) {
      await interaction.editReply({ content: t("error:notInServer"), allowedMentions: { parse: [] } });
      return;
    }
    const sub = interaction.options.getSubcommand();
    if (sub === "create") {
      const optionsInput = interaction.options.getString("options", true);
      // Open modal for question, duration, anonymous, multi
      const modal = new ModalBuilder()
        .setCustomId(`poll:create:modal:${optionsInput}`)
        .setTitle(t("create:modal:title"));
      modal.addComponents(
        new ActionRowBuilder<TextInputBuilder>().addComponents(
          new TextInputBuilder()
            .setCustomId("question")
            .setLabel(t("create:modal:question"))
            .setStyle(TextInputStyle.Short)
            .setRequired(true)
            .setMaxLength(300),
        ),
        new ActionRowBuilder<TextInputBuilder>().addComponents(
          new TextInputBuilder()
            .setCustomId("duration")
            .setLabel(t("create:modal:duration"))
            .setStyle(TextInputStyle.Short)
            .setRequired(false)
            .setPlaceholder("24h (default)"),
        ),
        new ActionRowBuilder<TextInputBuilder>().addComponents(
          new TextInputBuilder()
            .setCustomId("anonymous")
            .setLabel(t("create:modal:anonymous"))
            .setStyle(TextInputStyle.Short)
            .setRequired(false)
            .setPlaceholder("true/false"),
        ),
        new ActionRowBuilder<TextInputBuilder>().addComponents(
          new TextInputBuilder()
            .setCustomId("multi")
            .setLabel(t("create:modal:multi"))
            .setStyle(TextInputStyle.Short)
            .setRequired(false)
            .setPlaceholder("true/false"),
        ),
      );
      await interaction.showModal(modal);
      return;
    }
    if (sub === "end") {
      const id = interaction.options.getString("id", true);
      const { processPollEnd } = await import("../index.js");
      await processPollEnd(id);
      await interaction.editReply({ content: t("ended"), allowedMentions: { parse: [] } });
      return;
    }
    if (sub === "results") {
      const id = interaction.options.getString("id", true);
      const poll = await pollsRepository.getPoll(id);
      if (!poll) {
        await interaction.editReply({ content: t("error:notFound"), allowedMentions: { parse: [] } });
        return;
      }
      const { buildProgressBar } = await import("../service.js");
      const totalVotes = Object.values(poll.votes).flat().length;
      const fields = poll.options.map((opt: PollOption, i: number) => {
        const count = Object.values(poll.votes).filter((v: number[]) => v.includes(i)).length;
        const bar = buildProgressBar(count, totalVotes);
        const label = opt.emoji ? `${opt.emoji} ${opt.label}` : opt.label;
        return { name: label, value: `${bar} ${count} vote${count !== 1 ? "s" : ""}`, inline: false };
      });
      const embed = new EmbedBuilder()
        .setTitle(`📊 ${poll.question}`)
        .setColor(0x5865f2)
        .addFields(fields)
        .setFooter({ text: `Total: ${totalVotes} | ${poll.ended ? "Ended" : "Active"} | ${poll.anonymous ? "Anonymous" : "Public"}` })
        .setTimestamp();
      await interaction.editReply({ embeds: [embed.toJSON() as any], allowedMentions: { parse: [] } });
      return;
    }
  },
};