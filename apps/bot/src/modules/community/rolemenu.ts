// §16.3 Role menus — pure assignment logic (no discord.js imports).
// Roles are assigned via buttons/select/reactions in a guild.
// Modes: toggle (click to add/remove), unique (pick one removes others in menu), add-only.
// Safety: refuse roles with dangerous permissions (Administrator, Manage *, Ban, Kick).

export type RoleMenuType = "buttons" | "select" | "reactions";
export type RoleMenuMode = "toggle" | "unique" | "add-only";

export interface RoleMenuOption {
  /** Role id assigned when this option is selected. */
  roleId: string;
  /** Display label (shown in button/select). */
  label: string;
  /** Optional emoji (shown before label). */
  emoji?: string;
  /** Optional description (shown in select menu). */
  description?: string;
  /** Requirements to use this option (all must be met). */
  requirements?: {
    minLevel?: number;
    minRep?: number;
    requiredRole?: string;
  };
}

export interface RoleMenu {
  id: number;
  guildId: string;
  channelId: string;
  messageId: string | null;
  type: RoleMenuType;
  mode: RoleMenuMode;
  title: string;
  options: RoleMenuOption[];
  createdAt: Date;
}

export type DangerousPermission =
  | "Administrator"
  | "ManageGuild"
  | "ManageRoles"
  | "ManageChannels"
  | "ManageWebhooks"
  | "ManageMessages"
  | "ManageNicknames"
  | "ManageEmojisAndStickers"
  | "BanMembers"
  | "KickMembers"
  | "ModerateMembers"
  | "MentionEveryone"
  | "ViewAuditLog";

/** Permissions that are considered dangerous for role menus (spec §16.3). */
export const DANGEROUS_PERMISSIONS: readonly DangerousPermission[] = [
  "Administrator",
  "ManageGuild",
  "ManageRoles",
  "ManageChannels",
  "ManageWebhooks",
  "ManageMessages",
  "ManageNicknames",
  "ManageEmojisAndStickers",
  "BanMembers",
  "KickMembers",
  "ModerateMembers",
  "MentionEveryone",
  "ViewAuditLog",
] as const;

/** Bitfield values for dangerous permissions (discord.js PermissionFlagsBits). */
const DANGEROUS_PERMISSION_BITS: Record<DangerousPermission, bigint> = {
  Administrator: 1n << 3n,
  ManageGuild: 1n << 5n,
  ManageRoles: 1n << 28n,
  ManageChannels: 1n << 4n,
  ManageWebhooks: 1n << 29n,
  ManageMessages: 1n << 13n,
  ManageNicknames: 1n << 26n,
  ManageEmojisAndStickers: 1n << 30n,
  BanMembers: 1n << 2n,
  KickMembers: 1n << 1n,
  ModerateMembers: 1n << 40n,
  MentionEveryone: 1n << 17n,
  ViewAuditLog: 1n << 7n,
};

export interface SafetyCheckResult {
  safe: boolean;
  dangerous: DangerousPermission[];
}

/**
 * Check whether a role's permissions include any dangerous permissions.
 * Returns which dangerous permissions are present (spec §16.3 safety rule).
 */
export function checkRoleSafety(rolePermissions: bigint): SafetyCheckResult {
  const dangerous: DangerousPermission[] = [];
  for (const perm of DANGEROUS_PERMISSIONS) {
    const bit = DANGEROUS_PERMISSION_BITS[perm];
    if ((rolePermissions & bit) === bit) {
      dangerous.push(perm);
    }
  }
  return { safe: dangerous.length === 0, dangerous };
}

export interface RoleMenuValidationInput {
  type: RoleMenuType;
  mode: RoleMenuMode;
  title: string;
  options: RoleMenuOption[];
}

export interface RoleMenuValidationResult {
  valid: boolean;
  error?: string;
}

/**
 * Validate a role menu configuration (spec §16.3 constraints).
 * - type: buttons (≤ 25 roles, 5 rows × 5), select (≤ 25 options), reactions (legacy)
 * - mode: toggle, unique, add-only
 * - options: must have at least 1, at most 25
 */
export function validateRoleMenu(input: RoleMenuValidationInput): RoleMenuValidationResult {
  const { type, mode, title, options } = input;

  if (!title || title.trim().length === 0) {
    return { valid: false, error: "Title is required" };
  }
  if (title.length > 100) {
    return { valid: false, error: "Title must be 100 characters or less" };
  }

  const validTypes: RoleMenuType[] = ["buttons", "select", "reactions"];
  if (!validTypes.includes(type)) {
    return { valid: false, error: `Invalid type: ${type}` };
  }

  const validModes: RoleMenuMode[] = ["toggle", "unique", "add-only"];
  if (!validModes.includes(mode)) {
    return { valid: false, error: `Invalid mode: ${mode}` };
  }

  if (!Array.isArray(options) || options.length === 0) {
    return { valid: false, error: "At least one option is required" };
  }
  if (options.length > 25) {
    return { valid: false, error: "At most 25 options are allowed" };
  }

  // Validate each option
  for (let i = 0; i < options.length; i++) {
    const opt = options[i];
    if (!opt || typeof opt !== "object") {
      return { valid: false, error: `Option ${i + 1} is invalid` };
    }
    if (!opt.roleId || typeof opt.roleId !== "string") {
      return { valid: false, error: `Option ${i + 1} must have a roleId` };
    }
    if (!opt.label || typeof opt.label !== "string" || opt.label.trim().length === 0) {
      return { valid: false, error: `Option ${i + 1} must have a label` };
    }
    if (opt.label.length > 80) {
      return { valid: false, error: `Option ${i + 1} label must be 80 characters or less` };
    }
    if (opt.description && opt.description.length > 100) {
      return { valid: false, error: `Option ${i + 1} description must be 100 characters or less` };
    }
  }

  return { valid: true };
}

export type RoleAction = "add" | "remove" | "none";

export interface RoleTransitionInput {
  mode: RoleMenuMode;
  currentRoleIds: string[];
  targetRoleId: string;
  menuRoleIds: string[];
}

export interface RoleTransitionResult {
  /** Roles to add. */
  toAdd: string[];
  /** Roles to remove. */
  toRemove: string[];
  /** Primary action taken (for logging/reply). */
  action: RoleAction;
}

/**
 * Compute role transitions for a menu interaction (spec §16.3 modes).
 * - toggle: if member has the role, remove it; otherwise add it.
 * - unique: remove all other menu roles, add the target (pick one).
 * - add-only: always add the target (never remove).
 */
export function computeRoleTransition(input: RoleTransitionInput): RoleTransitionResult {
  const { mode, currentRoleIds, targetRoleId, menuRoleIds } = input;

  const hasRole = currentRoleIds.includes(targetRoleId);
  const otherMenuRoles = menuRoleIds.filter((id) => id !== targetRoleId);

  switch (mode) {
    case "add-only":
      return {
        toAdd: hasRole ? [] : [targetRoleId],
        toRemove: [],
        action: hasRole ? "none" : "add",
      };

    case "unique":
      if (hasRole) {
        return { toAdd: [], toRemove: [], action: "none" };
      }
      return {
        toAdd: [targetRoleId],
        toRemove: otherMenuRoles.filter((id) => currentRoleIds.includes(id)),
        action: "add",
      };

    case "toggle":
      if (hasRole) {
        return { toAdd: [], toRemove: [targetRoleId], action: "remove" };
      }
      return { toAdd: [targetRoleId], toRemove: [], action: "add" };

    default:
      return { toAdd: [], toRemove: [], action: "none" };
  }
}

export interface RequirementCheckInput {
  memberLevel: number;
  memberRep: number;
  memberRoleIds: string[];
  requirements: {
    minLevel?: number;
    minRep?: number;
    requiredRole?: string;
  };
}

export interface RequirementCheckResult {
  met: boolean;
  missing: string[];
}

/**
 * Check whether a member meets the requirements for a menu option (spec §16.3).
 * All specified requirements must be met.
 */
export function checkRequirements(input: RequirementCheckInput): RequirementCheckResult {
  const { memberLevel, memberRep, memberRoleIds, requirements } = input;
  const missing: string[] = [];

  if (requirements.minLevel !== undefined && memberLevel < requirements.minLevel) {
    missing.push(`Level ${requirements.minLevel}`);
  }
  if (requirements.minRep !== undefined && memberRep < requirements.minRep) {
    missing.push(`Rep ${requirements.minRep}`);
  }
  if (requirements.requiredRole !== undefined && !memberRoleIds.includes(requirements.requiredRole)) {
    missing.push("Required role");
  }

  return { met: missing.length === 0, missing };
}

/** Encode a customId for a role menu interaction (spec §16.3). */
export function encodeCustomId(menuId: number, roleId: string): string {
  return `rm:${menuId}:${roleId}`;
}

export interface DecodedCustomId {
  menuId: number;
  roleId: string;
}

/** Decode a customId for a role menu interaction (spec §16.3). */
export function decodeCustomId(customId: string): DecodedCustomId | null {
  const parts = customId.split(":");
  if (parts.length !== 3) {
    return null;
  }
  const prefix = parts[0];
  const menuIdStr = parts[1];
  const roleId = parts[2];
  if (prefix !== "rm" || !menuIdStr || !roleId) {
    return null;
  }
  const menuId = parseInt(menuIdStr, 10);
  if (Number.isNaN(menuId)) {
    return null;
  }
  return { menuId, roleId };
}

/** Max options per menu type (spec §16.3). */
export const MAX_OPTIONS = 25;