// §16.3 Role menus — /rolemenu command (create/list/remove).
// The create flow opens a modal builder; the actual menu is posted by the modal submit handler.
import {
  PermissionFlagsBits,
  SlashCommandBuilder,
  EmbedBuilder,
} from "discord.js";
import { localizationsFor } from "@modest/i18n";
import type { BotCommand, CommandContext } from "@modest/shared";
import { COLORS } from "../../../core/reply.js";
import { communityRepository } from "../index.js";

export const rolemenuCommand: BotCommand = {
  data: (() => {
    const b = new SlashCommandBuilder()
      .setName("rolemenu")
      .setDescription("Create and manage self-assignable role menus.")
      .setDescriptionLocalizations(localizationsFor("rolemenu"))
      .setDefaultMemberPermissions(PermissionFlagsBits.ManageRoles);
    return b
      .addSubcommand((sub) =>
        sub.setName("list").setDescription("List all role menus on this server."),
      )
      .addSubcommand((sub) =>
        sub
          .setName("remove")
          .setDescription("Remove a role menu by its ID.")
          .addIntegerOption((opt) =>
            opt
              .setName("id")
              .setDescription("The role menu ID")
              .setRequired(true)
              .setMinValue(1),
          ),
      )
      .addSubcommand((sub) =>
        sub
          .setName("create")
          .setDescription("Open the role menu builder (modal)."),
      );
  })(),
  module: "community",
  staffLevel: "moderator",
  defaultMemberPermissions: PermissionFlagsBits.ManageRoles,
  defer: "ephemeral",
  async execute(ctx: CommandContext): Promise<void> {
    const interaction = ctx.interaction as any;
    const t = ctx.t as (key: string, params?: Record<string, unknown>) => string;
    await interaction.deferReply({ ephemeral: true });

    const guild = interaction.guild;
    if (!guild) {
      await interaction.editReply({
        content: t("community:rolemenu:error:notInServer"),
        allowedMentions: { parse: [] },
      });
      return;
    }
    const guildId = interaction.guildId ?? "";

    const subcommand = interaction.options.getSubcommand();

    switch (subcommand) {
      case "list":
        await handleList(interaction, guildId, t);
        return;
      case "remove":
        await handleRemove(interaction, guildId, t);
        return;
      case "create":
        await handleCreate(interaction, t);
        return;
      default:
        await interaction.editReply({
          content: t("community:rolemenu:error:failed"),
          allowedMentions: { parse: [] },
        });
    }
  },
};

async function handleList(
  interaction: any,
  guildId: string,
  t: (key: string, params?: Record<string, unknown>) => string,
): Promise<void> {
  const menus = await communityRepository.getRoleMenusByGuild(guildId);
  if (menus.length === 0) {
    await interaction.editReply({
      content: t("community:rolemenu:list:empty"),
      allowedMentions: { parse: [] },
    });
    return;
  }

  const embed = new EmbedBuilder()
    .setTitle(t("community:rolemenu:list:title"))
    .setColor(COLORS.info)
    .setDescription(
      menus
        .map(
          (m) =>
            `**#${m.id}** — ${m.title} (${m.type}, ${m.mode}, ${m.options.length} option(s))`,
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
  const menuId = interaction.options.getInteger("id", true);
  const menu = await communityRepository.getRoleMenu(menuId);

  if (!menu || menu.guildId !== guildId) {
    await interaction.editReply({
      content: t("community:rolemenu:error:notFound"),
      allowedMentions: { parse: [] },
    });
    return;
  }

  // Try to delete the Discord message if we have its id.
  if (menu.messageId && menu.channelId) {
    try {
      const channel = await interaction.guild?.channels.fetch(menu.channelId);
      if (channel && "messages" in channel) {
        const msg = await (channel as any).messages.fetch(menu.messageId);
        await msg.delete();
      }
    } catch {
      // Message may already be deleted; continue.
    }
  }

  await communityRepository.deleteRoleMenu(menuId);
  await interaction.editReply({
    content: t("community:rolemenu:removed", { id: menuId }),
    allowedMentions: { parse: [] },
  });
}

async function handleCreate(
  interaction: any,
  t: (key: string, params?: Record<string, unknown>) => string,
): Promise<void> {
  const { ModalBuilder, TextInputBuilder, TextInputStyle, ActionRowBuilder } =
    await import("discord.js");

  const modal = new ModalBuilder()
    .setCustomId("community:rolemenu:builder")
    .setTitle(t("community:rolemenu:builder:title"));

  const titleInput = new TextInputBuilder()
    .setCustomId("title")
    .setLabel(t("community:rolemenu:builder:titleLabel"))
    .setStyle(TextInputStyle.Short)
    .setRequired(true)
    .setMaxLength(100);

  const typeInput = new TextInputBuilder()
    .setCustomId("type")
    .setLabel(t("community:rolemenu:builder:typeLabel"))
    .setStyle(TextInputStyle.Short)
    .setRequired(true)
    .setPlaceholder("buttons | select | reactions");

  const modeInput = new TextInputBuilder()
    .setCustomId("mode")
    .setLabel(t("community:rolemenu:builder:modeLabel"))
    .setStyle(TextInputStyle.Short)
    .setRequired(true)
    .setPlaceholder("toggle | unique | add-only");

  const rolesInput = new TextInputBuilder()
    .setCustomId("roles")
    .setLabel(t("community:rolemenu:builder:rolesLabel"))
    .setStyle(TextInputStyle.Paragraph)
    .setRequired(true)
    .setMaxLength(4000)
    .setPlaceholder(
      t("community:rolemenu:builder:rolesPlaceholder"),
    );

  modal.addComponents(
    new ActionRowBuilder().addComponents(titleInput) as any,
    new ActionRowBuilder().addComponents(typeInput) as any,
    new ActionRowBuilder().addComponents(modeInput) as any,
    new ActionRowBuilder().addComponents(rolesInput) as any,
  );

  await interaction.showModal(modal);
}