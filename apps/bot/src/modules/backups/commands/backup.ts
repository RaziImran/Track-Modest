// §19.3 Server backups — /backup create|restore|list slash commands.
/* global console */
import { SlashCommandBuilder, EmbedBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle, PermissionFlagsBits } from "discord.js";
import { localizationsFor } from "@modest/i18n";
import type { BotCommand, CommandContext, ModuleName } from "@modest/shared";
import { encodeId, decodeId } from "../../../core/componentIds.js";
import { COLORS } from "../../../core/reply.js";
import { backupService, initBackupService, BackupServiceImpl } from "../service.js";
import type { BackupData } from "../schemas.js";

/** Build a BackupData snapshot from a Discord guild (roles, channels, settings, no messages/member list). */
export async function buildBackupData(guild: any): Promise<BackupData> {
  const roles = await guild.roles.fetch();
  const channels = await guild.channels.fetch();

  const backupRoles = roles.map((r: any) => ({
    id: r.id,
    name: r.name,
    color: r.color,
    permissions: r.permissions.bitfield?.toString() ?? "0",
    position: r.position,
    hoist: r.hoist,
    mentionable: r.mentionable,
    managed: r.managed,
  }));

  const backupChannels = channels.map((c: any) => ({
    id: c.id,
    name: c.name,
    type: c.type,
    topic: c.topic ?? null,
    position: c.position,
    parentId: c.parentId ?? null,
    permissionOverwrites: c.permissionOverwrites?.map((ow: any) => ({
      id: ow.id,
      type: ow.type,
      allow: ow.allow.bitfield?.toString() ?? "0",
      deny: ow.deny.bitfield?.toString() ?? "0",
    })) ?? [],
    rateLimitPerUser: c.rateLimitPerUser ?? null,
    nsfw: c.nsfw ?? false,
  }));

  return {
    roles: backupRoles,
    channels: backupChannels,
    settings: {
      name: guild.name,
      verificationLevel: guild.verificationLevel,
      systemChannelId: guild.systemChannelId ?? null,
      systemChannelFlags: guild.systemChannelFlags,
      defaultMessageNotifications: guild.defaultMessageNotifications,
      explicitContentFilter: guild.explicitContentFilter,
      afkChannelId: guild.afkChannelId ?? null,
      afkTimeout: guild.afkTimeout,
      icon: guild.icon ?? null,
      banner: guild.banner ?? null,
      description: guild.description ?? null,
      features: guild.features,
      preferredLocale: guild.preferredLocale,
      premiumProgressBarEnabled: guild.premiumProgressBarEnabled,
    },
    botConfig: {}, // guild config overrides snapshot (filled by caller if needed)
  };
}

export const backupCommand: BotCommand = {
  data: (() => {
    const b = new SlashCommandBuilder()
      .setName("backup")
      .setDescription("Manage server backups (create, restore, list)")
      .setDescriptionLocalizations(localizationsFor("backups:command"))
      .setDefaultMemberPermissions(PermissionFlagsBits.Administrator)
      .addSubcommand((sub) =>
        sub.setName("create").setDescription("Create a new server backup (owner/admin)"),
      )
      .addSubcommand((sub) =>
        sub
          .setName("restore")
          .setDescription("Restore from a backup (owner only)")
          .addIntegerOption((opt) =>
            opt.setName("id").setDescription("Backup ID to restore").setRequired(true),
          ),
      )
      .addSubcommand((sub) =>
        sub.setName("list").setDescription("List available backups"),
      );
    return b;
  })(),
  module: "backups" as ModuleName,
  staffLevel: "admin",
  defer: "ephemeral",
  async execute(ctx: CommandContext): Promise<void> {
    const interaction = ctx.interaction as any;
    const guildId = interaction.guildId ?? "";
    const t = ctx.t as (key: string, params?: Record<string, unknown>) => string;

    if (!guildId) {
      await ctx.error(t("backups:error:notInServer"));
      return;
    }

    // Initialize service if needed (for testing)
    if (!backupService) {
      const { BackupRepository } = await import("../repository.js");
      const { prisma } = await import("@modest/db");
      const repo = new BackupRepository({
        prisma,
        isPremiumGuild: async () => false,
      });
      initBackupService(BackupRepository.createServiceDeps(repo));
    }

    const subcommand = interaction.options.getSubcommand();

    switch (subcommand) {
      case "create": {
        await handleCreate(interaction, guildId, t);
        return;
      }
      case "restore": {
        await handleRestore(interaction, guildId, t);
        return;
      }
      case "list": {
        await handleList(interaction, guildId, t);
        return;
      }
    }
  },
};

/** Handle /backup create */
async function handleCreate(interaction: any, guildId: string, t: (key: string, params?: Record<string, unknown>) => string): Promise<void> {
  const guild = interaction.guild;
  if (!guild) {
    await interaction.editReply({ content: t("backups:error:notInServer"), allowedMentions: { parse: [] } });
    return;
  }

  // Check permissions: owner or admin
  const member = await guild.members.fetch(interaction.user.id).catch(() => null);
  if (!member || (!member.permissions.has(PermissionFlagsBits.Administrator) && guild.ownerId !== interaction.user.id)) {
    await interaction.editReply({ content: t("backups:error:noPermission"), allowedMentions: { parse: [] } });
    return;
  }

  await interaction.editReply({
    content: t("backups:create:started"),
    allowedMentions: { parse: [] },
  });

  try {
    // Build backup data
    const backupData = await buildBackupData(guild);
    const result = await backupService!.create(guildId, interaction.user.id, backupData);

    const embed = new EmbedBuilder()
      .setTitle(t("backups:create:success:title"))
      .setDescription(
        t("backups:create:success:body", {
          id: result.id,
          size: formatBytes(result.sizeBytes),
          roles: backupData.roles.length,
          channels: backupData.channels.length,
        }),
      )
      .setColor(COLORS.success)
      .setTimestamp();

    await interaction.editReply({ embeds: [embed], allowedMentions: { parse: [] } });
  } catch (error) {
    console.error("[backups] create failed:", error);
    await interaction.editReply({
      content: t("backups:create:error", { error: error instanceof Error ? error.message : "Unknown error" }),
      allowedMentions: { parse: [] },
    });
  }
}

/** Handle /backup restore */
async function handleRestore(interaction: any, guildId: string, t: (key: string, params?: Record<string, unknown>) => string): Promise<void> {
  const guild = interaction.guild;
  if (!guild) {
    await interaction.editReply({ content: t("backups:error:notInServer"), allowedMentions: { parse: [] } });
    return;
  }

  // Only server owner can restore
  if (guild.ownerId !== interaction.user.id) {
    await interaction.editReply({ content: t("backups:restore:error:notOwner"), allowedMentions: { parse: [] } });
    return;
  }

  const backupId = interaction.options.getInteger("id", true);

  // Check eligibility
  const eligibility = await backupService!.checkRestoreEligibility(guildId, backupId, interaction.user.id, true);
  if (!eligibility.eligible) {
    await interaction.editReply({ content: t("backups:restore:error:ineligible", { reason: eligibility.reason }), allowedMentions: { parse: [] } });
    return;
  }

  const backup = await backupService!.get(guildId, backupId);
  if (!backup) {
    await interaction.editReply({ content: t("backups:restore:error:notFound"), allowedMentions: { parse: [] } });
    return;
  }

  // Build current server state for diff
  const currentData = await buildBackupData(guild);
  const diff = backupService!.computeDiff(backup.data, currentData);

  // Show diff preview with confirmation buttons
  const preview = BackupServiceImpl.formatDiffPreview(diff);
  const totalChanges = diff.rolesToCreate.length + diff.channelsToCreate.length;
  const hasSettingsChanges = diff.settingsToRestore.name || diff.settingsToRestore.verificationLevel || diff.settingsToRestore.systemChannelId;

  if (totalChanges === 0 && !hasSettingsChanges) {
    await interaction.editReply({ content: t("backups:restore:noChanges"), allowedMentions: { parse: [] } });
    return;
  }

  const embed = new EmbedBuilder()
    .setTitle(t("backups:restore:preview:title", { id: backupId }))
    .setDescription(t("backups:restore:preview:body", { preview }))
    .setColor(COLORS.warning)
    .setTimestamp();

  const confirmId = encodeId("backups", "confirmRestore", String(backupId));
  const cancelId = encodeId("backups", "cancelRestore", String(backupId));

  const row = new ActionRowBuilder<ButtonBuilder>().addComponents(
    new ButtonBuilder().setCustomId(confirmId).setLabel(t("backups:button:confirm")).setStyle(ButtonStyle.Danger),
    new ButtonBuilder().setCustomId(cancelId).setLabel(t("backups:button:cancel")).setStyle(ButtonStyle.Secondary),
  );

  await interaction.editReply({ embeds: [embed], components: [row.toJSON()], allowedMentions: { parse: [] } });
}

/** Handle /backup list */
async function handleList(interaction: any, guildId: string, t: (key: string, params?: Record<string, unknown>) => string): Promise<void> {
  const backups = await backupService!.list(guildId, 10);

  if (backups.length === 0) {
    await interaction.editReply({ content: t("backups:list:empty"), allowedMentions: { parse: [] } });
    return;
  }

  const embed = new EmbedBuilder()
    .setTitle(t("backups:list:title"))
    .setColor(COLORS.info)
    .setTimestamp();

  const lines = backups.map((b) =>
    `**#${b.id}** — <t:${Math.floor(b.createdAt.getTime() / 1000)}:R> by <@${b.createdBy}> (${formatBytes(b.sizeBytes)})`,
  );

  embed.setDescription(lines.join("\n"));

  await interaction.editReply({ embeds: [embed], allowedMentions: { parse: [] } });
}

/** Format bytes as human-readable string */
function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

/** Button interaction handler for restore confirmation — exported for index.ts wiring */
export async function handleRestoreButton(interaction: any, t: (key: string, params?: Record<string, unknown>) => string): Promise<void> {
  const parsed = decodeId(interaction.customId);
  if (!parsed || parsed.module !== "backups" || (parsed.action !== "confirmRestore" && parsed.action !== "cancelRestore")) {
    return;
  }

  const backupId = parseInt(parsed.args[0] ?? "0", 10);
  const guildId = interaction.guildId ?? "";

  if (parsed.action === "cancelRestore") {
    await interaction.update({
      content: t("backups:restore:cancelled"),
      embeds: [],
      components: [],
      allowedMentions: { parse: [] },
    });
    return;
  }

  // Confirm restore — owner check again
  const guild = interaction.guild;
  if (!guild || guild.ownerId !== interaction.user.id) {
    await interaction.update({
      content: t("backups:restore:error:notOwner"),
      embeds: [],
      components: [],
      allowedMentions: { parse: [] },
    });
    return;
  }

  await interaction.deferUpdate();

  try {
    const backup = await backupService!.get(guildId, backupId);
    if (!backup) {
      await interaction.editReply({
        content: t("backups:restore:error:notFound"),
        allowedMentions: { parse: [] },
      });
      return;
    }

    // Build current state and compute diff again
    const currentData = await buildBackupData(guild);
    const diff = backupService!.computeDiff(backup.data, currentData);

    // Apply restore (missing items only)
    const results = await applyRestore(guild, backup.data, diff, currentData);

    const embed = new EmbedBuilder()
      .setTitle(t("backups:restore:complete:title"))
      .setDescription(
        t("backups:restore:complete:body", {
          rolesCreated: results.rolesCreated,
          channelsCreated: results.channelsCreated,
          settingsRestored: results.settingsRestored,
        }),
      )
      .setColor(COLORS.success)
      .setTimestamp();

    await interaction.editReply({ embeds: [embed], components: [], allowedMentions: { parse: [] } });
  } catch (error) {
    console.error("[backups] restore failed:", error);
    await interaction.editReply({
      content: t("backups:restore:error:failed", { error: error instanceof Error ? error.message : "Unknown error" }),
      components: [],
      allowedMentions: { parse: [] },
    });
  }
}

/** Apply the restore — create missing roles, channels, and restore settings */
async function applyRestore(
  guild: any,
  backupData: any,
  diff: any,
  currentData: any,
): Promise<{ rolesCreated: number; channelsCreated: number; settingsRestored: number }> {
  let rolesCreated = 0;
  let channelsCreated = 0;
  let settingsRestored = 0;

  // Build role name -> ID map for current roles
  const currentRoleNameToId = new Map(currentData.roles.map((r: any) => [r.name.toLowerCase(), r.id]));

  // Create missing roles
  for (const roleDiff of diff.rolesToCreate) {
    try {
      const newRole = await guild.roles.create({
        name: roleDiff.name,
        color: roleDiff.color,
        permissions: roleDiff.permissions,
        hoist: roleDiff.hoist,
        mentionable: roleDiff.mentionable,
        reason: `Backup restore: ${roleDiff.reason}`,
      });
      currentRoleNameToId.set(roleDiff.name.toLowerCase(), newRole.id);
      rolesCreated++;
    } catch (error) {
      console.error(`[backups] Failed to create role ${roleDiff.name}:`, error);
    }
  }

  // Create missing channels
  // We need to create categories first, then channels under them
  const channelsByParent = new Map<string | null, typeof diff.channelsToCreate>();
  for (const channelDiff of diff.channelsToCreate) {
    const list = channelsByParent.get(channelDiff.parentId) ?? [];
    list.push(channelDiff);
    channelsByParent.set(channelDiff.parentId, list);
  }

  const currentChannelNameToId = new Map(currentData.channels.map((c: any) => [`${c.name.toLowerCase()}|${c.parentId ?? "none"}`, c.id]));
  const currentCategoryNameToId = new Map(
    currentData.channels.filter((c: any) => c.type === 4).map((c: any) => [c.name.toLowerCase(), c.id]),
  );

  // Process categories first (type 4 = GUILD_CATEGORY)
  for (const [_parentId, list] of channelsByParent.entries()) {
    for (const channelDiff of list) {
      if (channelDiff.type !== 4) continue; // skip non-categories in first pass

      let resolvedParentId: string | null = null;
      if (channelDiff.parentId) {
        // Find backup parent channel name
        const backupParent = backupData.channels.find((c: any) => c.id === channelDiff.parentId);
        if (backupParent) {
          resolvedParentId = (currentCategoryNameToId.get(backupParent.name.toLowerCase()) as string | null) ?? null;
        }
      }

      try {
        const createdChannel = await guild.channels.create({
          name: channelDiff.name,
          type: channelDiff.type,
          parent: resolvedParentId,
          topic: channelDiff.topic ?? undefined,
          position: channelDiff.position,
          rateLimitPerUser: channelDiff.rateLimitPerUser ?? undefined,
          nsfw: channelDiff.nsfw,
          permissionOverwrites: [], // Will apply after creation
          reason: `Backup restore: ${channelDiff.reason}`,
        });
        currentChannelNameToId.set(`${channelDiff.name.toLowerCase()}|${resolvedParentId ?? "none"}`, createdChannel.id);
        if (channelDiff.type === 4) {
          currentCategoryNameToId.set(channelDiff.name.toLowerCase(), createdChannel.id);
        }
        channelsCreated++;
      } catch (error) {
        console.error(`[backups] Failed to create channel ${channelDiff.name}:`, error);
      }
    }
  }

  // Process non-category channels
  for (const [_parentId, list] of channelsByParent.entries()) {
    for (const channelDiff of list) {
      if (channelDiff.type === 4) continue; // already created

      let resolvedParentId: string | null = null;
      if (channelDiff.parentId) {
        const backupParent = backupData.channels.find((c: any) => c.id === channelDiff.parentId);
        if (backupParent) {
          resolvedParentId = (currentCategoryNameToId.get(backupParent.name.toLowerCase()) as string | null) ?? null;
        }
      }

      try {
        await guild.channels.create({
          name: channelDiff.name,
          type: channelDiff.type,
          parent: resolvedParentId,
          topic: channelDiff.topic ?? undefined,
          position: channelDiff.position,
          rateLimitPerUser: channelDiff.rateLimitPerUser ?? undefined,
          nsfw: channelDiff.nsfw,
          permissionOverwrites: [],
          reason: `Backup restore: ${channelDiff.reason}`,
        });

        channelsCreated++;
      } catch (error) {
        console.error(`[backups] Failed to create channel ${channelDiff.name}:`, error);
      }
    }
  }

  // Restore settings (name, verification level, system channel)
  const settingsChanges: any = {};
  if (diff.settingsToRestore.name) {
    settingsChanges.name = backupData.settings.name;
  }
  if (diff.settingsToRestore.verificationLevel) {
    settingsChanges.verification_level = backupData.settings.verificationLevel;
  }
  if (diff.settingsToRestore.systemChannelId) {
    // Map system channel by name
    const backupSystemChannel = backupData.channels.find((c: any) => c.id === backupData.settings.systemChannelId);
    if (backupSystemChannel) {
      const currentSystemChannelId = currentChannelNameToId.get(`${backupSystemChannel.name.toLowerCase()}|${backupSystemChannel.parentId ?? "none"}`);
      if (currentSystemChannelId) {
        settingsChanges.system_channel_id = currentSystemChannelId;
      }
    }
  }

  if (Object.keys(settingsChanges).length > 0) {
    try {
      await guild.edit(settingsChanges, { reason: "Backup restore: server settings" });
      settingsRestored = Object.keys(settingsChanges).length;
    } catch (error) {
      console.error("[backups] Failed to restore settings:", error);
    }
  }

  return { rolesCreated, channelsCreated, settingsRestored };
}