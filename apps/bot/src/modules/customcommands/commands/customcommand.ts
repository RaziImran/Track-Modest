// §18.3 Custom commands — /customcommand management (create/list/remove).
// `create` opens a modal (name, response); advanced editing lives in the dashboard.
import {
  PermissionFlagsBits,
  SlashCommandBuilder,
  EmbedBuilder,
} from "discord.js";
import { localizationsFor } from "@modest/i18n";
import type { BotCommand, CommandContext } from "@modest/shared";
import { COLORS } from "../../../core/reply.js";
import { recordConfigChange } from "../../settings/repository.js";
import { customCommandsRepository } from "../index.js";
import { validateCommandName } from "../service.js";

export const customCommandCommand: BotCommand = {
  data: (() => {
    const b = new SlashCommandBuilder()
      .setName("customcommand")
      .setDescription("Create and manage custom commands and auto-responders.")
      .setDescriptionLocalizations(localizationsFor("customcommand"))
      .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild);
    return b
      .addSubcommand((sub) =>
        sub
          .setName("create")
          .setDescription("Open the custom command builder (modal)."),
      )
      .addSubcommand((sub) =>
        sub.setName("list").setDescription("List custom commands and auto-responders."),
      )
      .addSubcommand((sub) =>
        sub
          .setName("remove")
          .setDescription("Remove a custom command or auto-responder by its ID.")
          .addIntegerOption((opt) =>
            opt
              .setName("id")
              .setDescription("The custom command ID")
              .setRequired(true)
              .setMinValue(1),
          ),
      );
  })(),
  module: "customcommands",
  staffLevel: "admin",
  defaultMemberPermissions: PermissionFlagsBits.ManageGuild,
  defer: "ephemeral",
  async execute(ctx: CommandContext): Promise<void> {
    const interaction = ctx.interaction as any;
    const t = ctx.t as (key: string, params?: Record<string, unknown>) => string;
    await interaction.deferReply({ ephemeral: true });

    const guild = interaction.guild;
    if (!guild) {
      await interaction.editReply({
        content: t("customcommands:error:notInServer"),
        allowedMentions: { parse: [] },
      });
      return;
    }
    const guildId = interaction.guildId ?? "";
    const subcommand = interaction.options.getSubcommand();

    switch (subcommand) {
      case "create":
        await handleCreate(interaction, t);
        return;
      case "list":
        await handleList(interaction, guildId, t);
        return;
      case "remove":
        await handleRemove(interaction, guildId, t);
        return;
      default:
        await interaction.editReply({
          content: t("customcommands:error:failed"),
          allowedMentions: { parse: [] },
        });
    }
  },
};

async function handleCreate(
  interaction: any,
  t: (key: string, params?: Record<string, unknown>) => string,
): Promise<void> {
  const { ModalBuilder, TextInputBuilder, TextInputStyle, ActionRowBuilder } =
    await import("discord.js");

  const modal = new ModalBuilder()
    .setCustomId("customcommands:create")
    .setTitle(t("customcommands:builder:title"));

  const nameInput = new TextInputBuilder()
    .setCustomId("name")
    .setLabel(t("customcommands:builder:nameLabel"))
    .setStyle(TextInputStyle.Short)
    .setRequired(true)
    .setMaxLength(32)
    .setPlaceholder("mycommand");

  const responseInput = new TextInputBuilder()
    .setCustomId("response")
    .setLabel(t("customcommands:builder:responseLabel"))
    .setStyle(TextInputStyle.Paragraph)
    .setRequired(true)
    .setMaxLength(2000)
    .setPlaceholder(t("customcommands:builder:responsePlaceholder"));

  modal.addComponents(
    new ActionRowBuilder().addComponents(nameInput) as any,
    new ActionRowBuilder().addComponents(responseInput) as any,
  );

  await interaction.showModal(modal);
}

async function handleList(
  interaction: any,
  guildId: string,
  t: (key: string, params?: Record<string, unknown>) => string,
): Promise<void> {
  const all = await customCommandsRepository.listByGuild(guildId);
  if (all.length === 0) {
    await interaction.editReply({
      content: t("customcommands:list:empty"),
      allowedMentions: { parse: [] },
    });
    return;
  }

  const embed = new EmbedBuilder()
    .setTitle(t("customcommands:list:title"))
    .setColor(COLORS.info)
    .setDescription(
      all
        .map(
          (c) =>
            `**#${c.id}** \`/${c.kind === "command" ? "c " : ""}${c.trigger}\` — ${c.kind}, ${c.matchMode}, ${c.uses} use(s)`,
        )
        .join("\n"),
    );

  await interaction.editReply({ embeds: [embed], allowedMentions: { parse: [] } });
}

async function handleRemove(
  interaction: any,
  guildId: string,
  t: (key: string, params?: Record<string, unknown>) => string,
): Promise<void> {
  const id = interaction.options.getInteger("id", true);
  const existing = await customCommandsRepository.getById(guildId, id);
  if (!existing) {
    await interaction.editReply({
      content: t("customcommands:error:notFound"),
      allowedMentions: { parse: [] },
    });
    return;
  }

  await customCommandsRepository.delete(guildId, id);
  await recordConfigChange(
    guildId,
    interaction.user.id,
    "settings",
    `customcommands.remove.${id}`,
    existing.trigger,
    null,
  );
  await interaction.editReply({
    content: t("customcommands:removed", { id }),
    allowedMentions: { parse: [] },
  });
}

// Keep the validator referenced for potential reuse by the modal submit handler.
export { validateCommandName };