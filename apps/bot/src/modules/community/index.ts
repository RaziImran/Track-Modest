// §16.1 Welcome & goodbye + §16.2 Auto-roles — module registration and wiring.
import { client } from "../../client.js";
import { Events } from "discord.js";
import { registerCommand } from "../../core/commandRegistry.js";
import { welcomeCommand } from "./commands/welcome.js";
import { autorolesCommand } from "./commands/autoroles.js";
import { CommunityRepository } from "./repository.js";
import { decideAutoRoles } from "./autoroles.js";

const communityRepository = new CommunityRepository({
  redisUrl: process.env["REDIS_URL"] ?? "",
});

registerCommand(welcomeCommand, import.meta.url);
registerCommand(autorolesCommand, import.meta.url);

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
