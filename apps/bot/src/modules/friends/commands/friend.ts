// §40.5 Friends & gifting — /friend add|list|remove|gift command.
import { SlashCommandBuilder, EmbedBuilder } from "discord.js";
import { localizationsFor } from "@modest/i18n";
import type { BotCommand, CommandContext } from "@modest/shared";
import { COLORS } from "../../../core/reply.js";
import { friendsService } from "../index.js";

export const friendCommand: BotCommand = {
  data: (() => {
    const b = new SlashCommandBuilder()
      .setName("friend")
      .setDescription("Manage friends and send gifts.")
      .setDescriptionLocalizations(localizationsFor("friend"));
    b.addSubcommand((sub) =>
      sub
        .setName("add")
        .setDescription("Add a friend")
        .addUserOption((opt) =>
          opt.setName("user").setDescription("User to add as a friend").setRequired(true),
        ),
    );
    b.addSubcommand((sub) =>
      sub.setName("list").setDescription("List your friends"),
    );
    b.addSubcommand((sub) =>
      sub
        .setName("remove")
        .setDescription("Remove a friend")
        .addUserOption((opt) =>
          opt.setName("user").setDescription("Friend to remove").setRequired(true),
        ),
    );
    b.addSubcommand((sub) =>
      sub
        .setName("gift")
        .setDescription("Send an item gift to a friend")
        .addUserOption((opt) =>
          opt.setName("user").setDescription("Friend to gift").setRequired(true),
        )
        .addStringOption((opt) =>
          opt.setName("item").setDescription("Item key to send").setRequired(true),
        )
        .addIntegerOption((opt) =>
          opt
            .setName("quantity")
            .setDescription("Quantity (default 1)")
            .setMinValue(1)
            .setMaxValue(999),
        ),
    );
    return b;
  })(),
  module: "friends",
  staffLevel: "none",
  defer: "ephemeral",
  async execute(ctx: CommandContext): Promise<void> {
    const interaction = ctx.interaction as any;
    const guildId = interaction.guildId ?? "";
    const t = ctx.t as (_key: string, _params?: Record<string, unknown>) => string;

    if (!guildId) {
      await ctx.error(t("friend:error:notInServer"));
      return;
    }
    if (!friendsService) {
      await ctx.error(t("friend:error:moduleNotReady"));
      return;
    }

    const subcommand = interaction.options.getSubcommand();

    switch (subcommand) {
      case "add": {
        const target = interaction.options.getUser("user");
        if (!target) {
          await ctx.error(t("friend:error:userRequired"));
          return;
        }
        if (target.id === interaction.user.id) {
          await ctx.error(t("friend:add:cannotAddSelf"));
          return;
        }
        if (target.bot) {
          await ctx.error(t("friend:add:cannotAddBot"));
          return;
        }

        const result = await friendsService.addFriend({
          guildId,
          userId: interaction.user.id,
          friendUserId: target.id,
        });
        if (result.skipped) {
          await ctx.error(t(`friend:add:error:${result.reason ?? "unknown"}`));
          return;
        }
        await interaction.editReply({
          content: t("friend:add:success", { user: `<@${target.id}>` }),
          allowedMentions: { parse: [] },
        });
        return;
      }

      case "list": {
        const friends = await friendsService.listFriends(guildId, interaction.user.id);
        if (friends.length === 0) {
          await interaction.editReply({
            content: t("friend:list:empty"),
            allowedMentions: { parse: [] },
          });
          return;
        }
        const embed = new EmbedBuilder()
          .setTitle(t("friend:list:title"))
          .setDescription(
            friends
              .map((f: { friendUserId: string }) => `• <@${f.friendUserId}>`)
              .join("\n"),
          )
          .setColor(COLORS.info)
          .setTimestamp();
        await interaction.editReply({ embeds: [embed], allowedMentions: { parse: [] } });
        return;
      }

      case "remove": {
        const target = interaction.options.getUser("user");
        if (!target) {
          await ctx.error(t("friend:error:userRequired"));
          return;
        }
        if (target.id === interaction.user.id) {
          await ctx.error(t("friend:remove:cannotRemoveSelf"));
          return;
        }

        const result = await friendsService.removeFriend(
          guildId,
          interaction.user.id,
          target.id,
        );
        if (!result.removed) {
          await ctx.error(t("friend:remove:notFriends"));
          return;
        }
        await interaction.editReply({
          content: t("friend:remove:success", { user: `<@${target.id}>` }),
          allowedMentions: { parse: [] },
        });
        return;
      }

      case "gift": {
        const target = interaction.options.getUser("user");
        const itemKey = interaction.options.getString("item");
        const quantity = interaction.options.getInteger("quantity") ?? 1;

        if (!target) {
          await ctx.error(t("friend:error:userRequired"));
          return;
        }
        if (!itemKey) {
          await ctx.error(t("friend:error:itemRequired"));
          return;
        }
        if (target.id === interaction.user.id) {
          await ctx.error(t("friend:gift:cannotGiftSelf"));
          return;
        }
        if (target.bot) {
          await ctx.error(t("friend:gift:cannotGiftBot"));
          return;
        }

        const result = await friendsService.sendGift({
          guildId,
          giverId: interaction.user.id,
          receiverId: target.id,
          itemKey,
          quantity: Math.max(1, Math.min(quantity, 999)),
        });
        if (result.skipped) {
          await ctx.error(t(`friend:gift:error:${result.reason ?? "unknown"}`));
          return;
        }
        await interaction.editReply({
          content: t("friend:gift:success", {
            user: `<@${target.id}>`,
            item: itemKey,
            quantity: result.gift?.quantity ?? quantity,
          }),
          allowedMentions: { parse: [] },
        });
        return;
      }
    }
  },
};
