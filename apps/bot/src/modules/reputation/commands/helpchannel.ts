// §20.2 /helpchannel mark|unmark|list — manage help channels for the ✅ Solved flow.
// Marking a channel persists it to the guild `rep.helpChannels` override. A thread-bound
// ✅ Solved button is posted automatically when a thread is created under a help channel
// (see ../index.ts ThreadCreate handler).
import {
  SlashCommandBuilder,
  PermissionFlagsBits,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ChannelType,
} from "discord.js";
import { localizationsFor } from "@modest/i18n";
import type { BotCommand, CommandContext } from "@modest/shared";
import { helpChannelRegistry, buildSolvedCustomId } from "../helpChannels.js";
import { getGuildConfig, setOverride } from "../../settings/repository.js";

async function loadChannels(guildId: string): Promise<string[]> {
  const config = await getGuildConfig(guildId);
  const value = config?.overrides["rep.helpChannels"];
  return Array.isArray(value) && value.every((id) => typeof id === "string")
    ? value
    : [];
}

export const helpchannelCommand: BotCommand = {
  data: (() => {
    const b = new SlashCommandBuilder()
      .setName("helpchannel")
      .setDescription("Manage help channels where ✅ Solved awards helpers rep.")
      .setDescriptionLocalizations(localizationsFor("rep:help"))
      .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild);
    return b
      .addSubcommand((sub) =>
        sub
          .setName("mark")
          .setDescription("Mark the current channel as a help channel")
          .addChannelOption((opt) =>
            opt
              .setName("channel")
              .setDescription("Channel to mark as a help channel")
              .addChannelTypes(ChannelType.GuildText)
              .setRequired(false),
          ),
      )
      .addSubcommand((sub) =>
        sub
          .setName("unmark")
          .setDescription("Stop treating a channel as a help channel")
          .addChannelOption((opt) =>
            opt
              .setName("channel")
              .setDescription("Channel to unmark")
              .addChannelTypes(ChannelType.GuildText)
              .setRequired(false),
          ),
      )
      .addSubcommand((sub) =>
        sub.setName("list").setDescription("List help channels on this server"),
      );
  })(),
  module: "rep",
  staffLevel: "moderator",
  defaultMemberPermissions: PermissionFlagsBits.ManageGuild,
  async execute(ctx: CommandContext): Promise<void> {
    const interaction = ctx.interaction as any;
    const guildId = interaction.guildId ?? "";
    const t = ctx.t as (key: string, params?: Record<string, unknown>) => string;

    if (!guildId || !interaction.guild) {
      await ctx.error(t("rep:error:notInServer"));
      return;
    }

    const sub = interaction.options.getSubcommand();
    const channel = interaction.options.getChannel("channel") ?? interaction.channel;
    const channelId = channel?.id;

    if (sub === "mark") {
      if (!channelId || !channel) {
        await ctx.error(t("rep:help:notHelpChannel"));
        return;
      }

      const ids = await loadChannels(guildId);
      if (!ids.includes(channelId)) ids.push(channelId);
      await setOverride(guildId, "rep.helpChannels", ids);
      helpChannelRegistry.register(guildId, channelId);

      // If invoked inside a thread that now lives under a help channel, post the
      // thread-bound ✅ Solved button immediately so the current question can be solved.
      const invoked = interaction.channel;
      if (invoked && "isThread" in invoked && (invoked as { isThread(): boolean }).isThread()) {
        const thread = invoked as unknown as {
          id: string;
          parentId: string | null;
          send: (opts: unknown) => Promise<unknown>;
        };
        if (thread.parentId && ids.includes(thread.parentId)) {
          const row = new ActionRowBuilder<ButtonBuilder>().addComponents(
            new ButtonBuilder()
              .setCustomId(buildSolvedCustomId(guildId, thread.id))
              .setLabel("✅ Solved")
              .setStyle(ButtonStyle.Success),
          );
          await thread
            .send({
              content: "Press **✅ Solved** when your question is answered to reward the helper.",
              components: [row],
              allowedMentions: { parse: [] },
            })
            .catch(() => null);
        }
      }

      await ctx.success(t("rep:help:marked", { channel: `<#${channelId}>` }));
      return;
    }

    if (sub === "unmark") {
      if (!channelId) {
        await ctx.error(t("rep:help:notHelpChannel"));
        return;
      }
      const ids = (await loadChannels(guildId)).filter((id) => id !== channelId);
      await setOverride(guildId, "rep.helpChannels", ids);
      helpChannelRegistry.unregister(guildId, channelId);
      await ctx.success(t("rep:help:unmarked", { channel: `<#${channelId}>` }));
      return;
    }

    // list
    const ids = await loadChannels(guildId);
    if (ids.length === 0) {
      await ctx.success(t("rep:help:listEmpty"));
      return;
    }
    const list = ids.map((id) => `<#${id}>`).join(", ");
    await ctx.success(t("rep:help:list", { channels: list }));
  },
};
