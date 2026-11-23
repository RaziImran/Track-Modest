// §16.1 Welcome & goodbye + §16.2 Auto-roles + §16.3 Role menus — module registration and wiring.
import { client } from "../../client.js";
import {
  Events,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  StringSelectMenuBuilder,
  StringSelectMenuOptionBuilder,
} from "discord.js";
import { registerCommand } from "../../core/commandRegistry.js";
import { welcomeCommand } from "./commands/welcome.js";
import { autorolesCommand } from "./commands/autoroles.js";
import { rolemenuCommand } from "./commands/rolemenu.js";
import { rankCommand } from "./xp/commands/rank.js";
import { leaderboardCommand } from "./xp/commands/leaderboard.js";
import { xpadminCommand } from "./xp/commands/xpadmin.js";
import { CommunityRepository } from "./repository.js";
import { decideAutoRoles } from "./autoroles.js";
import {
  validateRoleMenu,
  checkRoleSafety,
  computeRoleTransition,
  checkRequirements,
  encodeCustomId,
  decodeCustomId,
  type RoleMenuOption,
  type RoleMenuType,
  type RoleMenuMode,
} from "./rolemenu.js";

const communityRepository = new CommunityRepository({
  redisUrl: process.env["REDIS_URL"] ?? "",
});

registerCommand(welcomeCommand, import.meta.url);
registerCommand(autorolesCommand, import.meta.url);
registerCommand(rolemenuCommand, import.meta.url);
registerCommand(rankCommand, import.meta.url);
registerCommand(leaderboardCommand, import.meta.url);
registerCommand(xpadminCommand, import.meta.url);

/** True while the verification gate is on for the guild (Unverified role in use). */
function isVerificationGateOn(guild: { roles: { cache: { some: (fn: (r: { name: string }) => boolean) => boolean } } }): boolean {
  try {
    return guild.roles.cache.some((r: { name: string }) => r.name === "Unverified");
  } catch {
    return false;
  }
}

/** Assign a list of role ids to a member, skipping ones they already have. */
async function assignRoles(
  member: { roles: { cache: { has: (id: string) => boolean } }; _roles: { add: (ids: string[], reason: string) => Promise<unknown> } },
  roleIds: string[],
  reason: string,
): Promise<number> {
  let assigned = 0;
  for (const id of roleIds) {
    if (member.roles.cache.has(id)) continue;
    try {
      await member._roles.add([id], reason);
      assigned += 1;
    } catch {
      // Role may be above the bot, missing, or invalid — skip it.
    }
  }
  return assigned;
}

// §16.2 Auto-roles: assign configured roles on join (humans + bots).
// The main guildMemberAdd handler returns early for bots, so auto-roles are handled
// here in a dedicated listener that covers both audiences and the delay/raid/gate rules.
client.on(Events.GuildMemberAdd, async (member) => {
  const guildId = member.guild.id;
  const settings = await communityRepository.getAutoRoleSettings(guildId).catch(() => null);
  if (!settings) return;

  const audience = member.user.bot ? "bot" : "human";
  const raidActive = await communityRepository.isRaidActive(guildId).catch(() => false);
  const gateOn = audience === "human" && isVerificationGateOn(member.guild);

  const decision = decideAutoRoles({
    settings,
    audience,
    verificationGateOn: gateOn,
    raidActive,
    now: new Date(),
    joinedAt: member.joinedAt ?? new Date(),
  });

  if (!decision.assign || decision.roleIds.length === 0) return;

  const reason = audience === "bot" ? "Auto-role (bot)" : "Auto-role (join)";
  await assignRoles(member as never, decision.roleIds, reason);
});

// §16.2 Re-run auto-roles after verification completes: when the Unverified role is
// removed from a member, grant the on-join roles if the gate had deferred them.
client.on(Events.GuildMemberUpdate, async (oldMember, newMember) => {
  const hadUnverified = oldMember.roles.cache.size !== newMember.roles.cache.size;
  if (!hadUnverified) return;
  // Only act when roles were removed (verification passed), not added.
  const lostRoles = [...oldMember.roles.cache.keys()].filter(
    (id) => !newMember.roles.cache.has(id),
  );
  if (lostRoles.length === 0) return;

  const settings = await communityRepository
    .getAutoRoleSettings(newMember.guild.id)
    .catch(() => null);
  if (!settings || settings.onJoin.length === 0) return;

  const raidActive = await communityRepository
    .isRaidActive(newMember.guild.id)
    .catch(() => false);
  if (raidActive) return;

  await assignRoles(
    newMember as never,
    settings.onJoin,
    "Auto-role (verified)",
  );
});

// §16.3 Role menu builder — modal submit handler (create).
client.on(Events.InteractionCreate, async (interaction) => {
  if (!interaction.isModalSubmit()) return;
  if (interaction.customId !== "community:rolemenu:builder") return;

  const guild = interaction.guild;
  if (!guild) {
    await interaction.reply({
      content: "Role menus can only be created in a server.",
      ephemeral: true,
      allowedMentions: { parse: [] },
    });
    return;
  }
  const guildId = guild.id;

  const title = interaction.fields.getTextInputValue("title").trim();
  const typeStr = interaction.fields.getTextInputValue("type").trim().toLowerCase();
  const modeStr = interaction.fields.getTextInputValue("mode").trim().toLowerCase();
  const rolesRaw = interaction.fields.getTextInputValue("roles").trim();

  const type = typeStr as RoleMenuType;
  const mode = modeStr as RoleMenuMode;

  // Parse the roles input: each line is "<@&roleId> Label" or "<roleId> Label".
  const options: RoleMenuOption[] = [];
  for (const line of rolesRaw.split("\n")) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    const match = trimmed.match(/<@&(\d+)>\s*(.*)/) ?? trimmed.match(/^(\d+)\s*(.*)/);
    if (!match) continue;
    const roleId = match[1];
    const label = (match[2] ?? "").trim() || `Role ${roleId}`;
    if (!roleId) continue;
    options.push({ roleId, label });
  }

  // Validate the menu config.
  const validation = validateRoleMenu({ type, mode, title, options });
  if (!validation.valid) {
    await interaction.reply({
      content: `Invalid role menu: ${validation.error}`,
      ephemeral: true,
      allowedMentions: { parse: [] },
    });
    return;
  }

  // Safety: refuse options whose roles carry dangerous permissions.
  for (const opt of options) {
    const role = guild.roles.cache.get(opt.roleId);
    if (!role) {
      await interaction.reply({
        content: `Role ${opt.roleId} not found.`,
        ephemeral: true,
        allowedMentions: { parse: [] },
      });
      return;
    }
    const safety = checkRoleSafety(role.permissions.bitfield);
    if (!safety.safe) {
      await interaction.reply({
        content: `Role "${role.name}" has dangerous permissions (${safety.dangerous.join(", ")}) and cannot be added to a role menu.`,
        ephemeral: true,
        allowedMentions: { parse: [] },
      });
      return;
    }
  }

  // Persist the menu.
  const menu = await communityRepository.createRoleMenu({
    guildId,
    channelId: interaction.channel?.id ?? "",
    type,
    mode,
    title,
    options,
  });

  // Build and send the menu message in the current channel.
  const sent = await buildAndSendMenu(interaction.channel, menu);
  if (sent) {
    await communityRepository.updateRoleMenuMessageId(menu.id, sent.id);
  }

  await interaction.reply({
    content: `Role menu **#${menu.id}** created with ${options.length} option(s).`,
    ephemeral: true,
    allowedMentions: { parse: [] },
  });
});

// §16.3 Role menu interaction — button / select handlers (rm:<menuId>:<roleId>).
client.on(Events.InteractionCreate, async (interaction) => {
  if (!interaction.isButton() && !interaction.isStringSelectMenu()) return;
  const customId = interaction.customId;
  if (!customId || !customId.startsWith("rm:")) return;

  const decoded = decodeCustomId(customId) ??
    // Select menus use rm:select:<menuId>; the value carries the roleId.
    (customId.startsWith("rm:select:") ? decodeSelectId(customId) : null);
  if (!decoded) return;

  const menu = await communityRepository.getRoleMenu(decoded.menuId);
  if (!menu) {
    await interaction.reply({
      content: "This role menu no longer exists.",
      ephemeral: true,
      allowedMentions: { parse: [] },
    });
    return;
  }

  // Determine the target roleId (from select value or button customId).
  let targetRoleId = decoded.roleId;
  if (interaction.isStringSelectMenu()) {
    const value = interaction.values[0];
    if (!value) return;
    targetRoleId = value;
  }

  const option = menu.options.find((o) => o.roleId === targetRoleId);
  if (!option) {
    await interaction.reply({
      content: "This option is not part of the menu.",
      ephemeral: true,
      allowedMentions: { parse: [] },
    });
    return;
  }

  const member = interaction.member as any;
  if (!member) return;

  // Enforce requirements (min level / min rep / required role) if present.
  if (option.requirements) {
    const level = 0; // Level lookup would come from the XP module; default 0.
    const rep = 0; // Rep lookup would come from the rep module; default 0.
    const memberRoleIds = [...member.roles.cache.keys()] as string[];
    const req = checkRequirements({
      memberLevel: level,
      memberRep: rep,
      memberRoleIds,
      requirements: option.requirements,
    });
    if (!req.met) {
      await interaction.reply({
        content: `You do not meet the requirements for this option: ${req.missing.join(", ")}.`,
        ephemeral: true,
        allowedMentions: { parse: [] },
      });
      return;
    }
  }

  // Compute the role transition per the menu mode.
  const currentRoleIds = [...member.roles.cache.keys()] as string[];
  const menuRoleIds = menu.options.map((o) => o.roleId);
  const transition = computeRoleTransition({
    mode: menu.mode,
    currentRoleIds,
    targetRoleId,
    menuRoleIds,
  });

  // Apply the transition.
  try {
    if (transition.toAdd.length > 0) {
      await member.roles.add(transition.toAdd, `Role menu #${menu.id}`);
    }
    if (transition.toRemove.length > 0) {
      await member.roles.remove(transition.toRemove, `Role menu #${menu.id}`);
    }
  } catch {
    await interaction.reply({
      content: "Failed to update your roles. They may be managed by an admin.",
      ephemeral: true,
      allowedMentions: { parse: [] },
    });
    return;
  }

  // Ephemeral confirmation (spec §16.3).
  const roleLabel = option.label;
  let msg: string;
  if (transition.action === "add") {
    msg = `Added **${roleLabel}**.`;
  } else if (transition.action === "remove") {
    msg = `Removed **${roleLabel}**.`;
  } else {
    msg = `You already have **${roleLabel}**.`;
  }

  await interaction.reply({ content: msg, ephemeral: true, allowedMentions: { parse: [] } });
});

/** Decode a select-menu customId: rm:select:<menuId> (roleId comes from the value). */
function decodeSelectId(customId: string): { menuId: number; roleId: string } | null {
  const parts = customId.split(":");
  if (parts.length !== 3 || parts[0] !== "rm" || parts[1] !== "select") return null;
  const menuIdStr = parts[2];
  if (!menuIdStr) return null;
  const menuId = parseInt(menuIdStr, 10);
  if (Number.isNaN(menuId)) return null;
  // roleId is supplied by the select value at runtime; use a placeholder.
  return { menuId, roleId: "" };
}

/** Build and send a role menu message (buttons or select) to a channel. */
async function buildAndSendMenu(
  channel: any,
  menu: { id: number; type: string; title: string; options: RoleMenuOption[] },
): Promise<{ id: string } | null> {
  if (!channel || typeof channel.send !== "function") return null;

  try {
    if (menu.type === "select") {
      const select = new StringSelectMenuBuilder()
        .setCustomId(`rm:select:${menu.id}`)
        .setPlaceholder("Select a role...")
        .addOptions(
          menu.options.slice(0, 25).map((opt) => {
            const o = new StringSelectMenuOptionBuilder()
              .setLabel(opt.label.slice(0, 100))
              .setValue(opt.roleId);
            if (opt.description) o.setDescription(opt.description.slice(0, 100));
            if (opt.emoji) o.setEmoji(opt.emoji);
            return o;
          }),
        );
      const row = new ActionRowBuilder().addComponents(select as any);
      return await channel.send({
        content: `**${menu.title}**`,
        components: [row as any],
        allowedMentions: { parse: [] },
      });
    }

    // Default: buttons (up to 25, 5 per row).
    const rows: ActionRowBuilder[] = [];
    const opts = menu.options.slice(0, 25);
    for (let i = 0; i < opts.length; i += 5) {
      const row = new ActionRowBuilder();
      for (const opt of opts.slice(i, i + 5)) {
        row.addComponents(
          new ButtonBuilder()
            .setCustomId(encodeCustomId(menu.id, opt.roleId))
            .setLabel(opt.label.slice(0, 80))
            .setStyle(ButtonStyle.Secondary),
        );
      }
      rows.push(row);
    }
    return await channel.send({
      content: `**${menu.title}**`,
      components: rows.map((r) => r as any),
      allowedMentions: { parse: [] },
    });
  } catch {
    return null;
  }
}

export { communityRepository };
export { decideAutoRoles, parseRoleIds, parseDelayMinutes } from "./autoroles.js";
export type { AutoRoleSettings, AutoRoleDecision } from "./autoroles.js";
export {
  applyTemplateVars,
  formatAccountAge,
  formatMemberCount,
  formatMemberCountOrdinal,
  isUnverified,
  renderGoodbyeData,
  renderWelcomeData,
  shouldSuppressWelcome,
  getCachedBackground,
  setCachedBackground,
  clearBackgroundCache,
  type WelcomeSettings,
  type GoodbyeSettings,
  type TemplateVars,
  type SuppressReason,
  type WelcomeRenderInput,
  type WelcomeRenderResult,
  type GoodbyeRenderInput,
  type GoodbyeRenderResult,
} from "./service.js";
