// §16.3 Role menus — pure assignment logic tests.
import { describe, it, expect } from "vitest";
import {
  type RoleMenuType,
  type RoleMenuMode,
  type RoleMenuOption,
  checkRoleSafety,
  validateRoleMenu,
  computeRoleTransition,
  checkRequirements,
  encodeCustomId,
  decodeCustomId,
  DANGEROUS_PERMISSIONS,
  MAX_OPTIONS,
} from "./rolemenu.js";

// Permission bit helpers (mirror discord.js PermissionFlagsBits).
const ADMIN = 1n << 3n;
const MANAGE_ROLES = 1n << 28n;
const BAN_MEMBERS = 1n << 2n;
const KICK_MEMBERS = 1n << 1n;
const MODERATE_MEMBERS = 1n << 40n;
const MENTION_EVERYONE = 1n << 17n;
const VIEW_AUDIT_LOG = 1n << 7n;
const MANAGE_GUILD = 1n << 5n;
const SEND_MESSAGES = 1n << 11n;
const ADD_REACTIONS = 1n << 6n;

describe("checkRoleSafety (§16.3)", () => {
  it("passes a role with only benign permissions", () => {
    const perms = SEND_MESSAGES | ADD_REACTIONS;
    expect(checkRoleSafety(perms)).toEqual({ safe: true, dangerous: [] });
  });

  it("flags Administrator", () => {
    expect(checkRoleSafety(ADMIN).safe).toBe(false);
    expect(checkRoleSafety(ADMIN).dangerous).toContain("Administrator");
  });

  it("flags each Manage* permission", () => {
    expect(checkRoleSafety(MANAGE_ROLES).dangerous).toContain("ManageRoles");
    expect(checkRoleSafety(MANAGE_GUILD).dangerous).toContain("ManageGuild");
  });

  it("flags BanMembers", () => {
    expect(checkRoleSafety(BAN_MEMBERS).dangerous).toContain("BanMembers");
  });

  it("flags KickMembers", () => {
    expect(checkRoleSafety(KICK_MEMBERS).dangerous).toContain("KickMembers");
  });

  it("flags ModerateMembers (timeout)", () => {
    expect(checkRoleSafety(MODERATE_MEMBERS).dangerous).toContain("ModerateMembers");
  });

  it("flags MentionEveryone", () => {
    expect(checkRoleSafety(MENTION_EVERYONE).dangerous).toContain("MentionEveryone");
  });

  it("flags ViewAuditLog", () => {
    expect(checkRoleSafety(VIEW_AUDIT_LOG).dangerous).toContain("ViewAuditLog");
  });

  it("flags multiple dangerous permissions at once", () => {
    const perms = ADMIN | BAN_MEMBERS | KICK_MEMBERS;
    const result = checkRoleSafety(perms);
    expect(result.safe).toBe(false);
    expect(result.dangerous).toHaveLength(3);
  });

  it("flags zero-permission role as safe", () => {
    expect(checkRoleSafety(0n)).toEqual({ safe: true, dangerous: [] });
  });
});

describe("validateRoleMenu (§16.3)", () => {
  const baseOption: RoleMenuOption = {
    roleId: "r1",
    label: "Gamer",
  };

  const validInput = {
    type: "buttons" as RoleMenuType,
    mode: "toggle" as RoleMenuMode,
    title: "Pick your roles",
    options: [baseOption],
  };

  it("accepts a minimal valid menu", () => {
    expect(validateRoleMenu(validInput)).toEqual({ valid: true });
  });

  it("rejects an empty title", () => {
    const result = validateRoleMenu({ ...validInput, title: "" });
    expect(result.valid).toBe(false);
    expect(result.error).toContain("Title");
  });

  it("rejects a title over 100 characters", () => {
    const result = validateRoleMenu({ ...validInput, title: "x".repeat(101) });
    expect(result.valid).toBe(false);
  });

  it("rejects an invalid type", () => {
    const result = validateRoleMenu({ ...validInput, type: "invalid" as RoleMenuType });
    expect(result.valid).toBe(false);
    expect(result.error).toContain("Invalid type");
  });

  it("rejects an invalid mode", () => {
    const result = validateRoleMenu({ ...validInput, mode: "invalid" as RoleMenuMode });
    expect(result.valid).toBe(false);
  });

  it("rejects zero options", () => {
    const result = validateRoleMenu({ ...validInput, options: [] });
    expect(result.valid).toBe(false);
  });

  it("rejects more than 25 options", () => {
    const options: RoleMenuOption[] = Array.from({ length: MAX_OPTIONS + 1 }, (_, i) => ({
      roleId: `r${i}`,
      label: `Role ${i}`,
    }));
    const result = validateRoleMenu({ ...validInput, options });
    expect(result.valid).toBe(false);
  });

  it("accepts exactly 25 options", () => {
    const options: RoleMenuOption[] = Array.from({ length: MAX_OPTIONS }, (_, i) => ({
      roleId: `r${i}`,
      label: `Role ${i}`,
    }));
    const result = validateRoleMenu({ ...validInput, options });
    expect(result.valid).toBe(true);
  });

  it("rejects an option with no roleId", () => {
    const result = validateRoleMenu({
      ...validInput,
      options: [{ label: "No role" } as RoleMenuOption],
    });
    expect(result.valid).toBe(false);
  });

  it("rejects an option with an empty label", () => {
    const result = validateRoleMenu({
      ...validInput,
      options: [{ roleId: "r1", label: "" }],
    });
    expect(result.valid).toBe(false);
  });

  it("rejects an option label over 80 characters", () => {
    const result = validateRoleMenu({
      ...validInput,
      options: [{ roleId: "r1", label: "x".repeat(81) }],
    });
    expect(result.valid).toBe(false);
  });

  it("rejects an option description over 100 characters", () => {
    const result = validateRoleMenu({
      ...validInput,
      options: [
        { roleId: "r1", label: "Role", description: "x".repeat(101) },
      ],
    });
    expect(result.valid).toBe(false);
  });

  it("rejects an option that is not an object", () => {
    const result = validateRoleMenu({
      ...validInput,
      options: [null as unknown as RoleMenuOption],
    });
    expect(result.valid).toBe(false);
  });
});

describe("computeRoleTransition (§16.3 modes)", () => {
  it("toggle: adds when member lacks the role", () => {
    const result = computeRoleTransition({
      mode: "toggle",
      currentRoleIds: [],
      targetRoleId: "r1",
      menuRoleIds: ["r1", "r2"],
    });
    expect(result).toEqual({ toAdd: ["r1"], toRemove: [], action: "add" });
  });

  it("toggle: removes when member has the role", () => {
    const result = computeRoleTransition({
      mode: "toggle",
      currentRoleIds: ["r1"],
      targetRoleId: "r1",
      menuRoleIds: ["r1", "r2"],
    });
    expect(result).toEqual({ toAdd: [], toRemove: ["r1"], action: "remove" });
  });

  it("unique: removes other menu roles and adds the target", () => {
    const result = computeRoleTransition({
      mode: "unique",
      currentRoleIds: ["r2"],
      targetRoleId: "r1",
      menuRoleIds: ["r1", "r2", "r3"],
    });
    expect(result).toEqual({ toAdd: ["r1"], toRemove: ["r2"], action: "add" });
  });

  it("unique: does nothing when member already has the target", () => {
    const result = computeRoleTransition({
      mode: "unique",
      currentRoleIds: ["r1"],
      targetRoleId: "r1",
      menuRoleIds: ["r1", "r2"],
    });
    expect(result).toEqual({ toAdd: [], toRemove: [], action: "none" });
  });

  it("unique: removes multiple other menu roles", () => {
    const result = computeRoleTransition({
      mode: "unique",
      currentRoleIds: ["r2", "r3", "other"],
      targetRoleId: "r1",
      menuRoleIds: ["r1", "r2", "r3"],
    });
    expect(result.toAdd).toEqual(["r1"]);
    expect(result.toRemove).toEqual(["r2", "r3"]);
  });

  it("add-only: adds the role when missing", () => {
    const result = computeRoleTransition({
      mode: "add-only",
      currentRoleIds: [],
      targetRoleId: "r1",
      menuRoleIds: ["r1"],
    });
    expect(result).toEqual({ toAdd: ["r1"], toRemove: [], action: "add" });
  });

  it("add-only: does nothing when member already has the role", () => {
    const result = computeRoleTransition({
      mode: "add-only",
      currentRoleIds: ["r1"],
      targetRoleId: "r1",
      menuRoleIds: ["r1"],
    });
    expect(result).toEqual({ toAdd: [], toRemove: [], action: "none" });
  });
});

describe("checkRequirements (§16.3)", () => {
  it("passes when no requirements are set", () => {
    const result = checkRequirements({
      memberLevel: 0,
      memberRep: 0,
      memberRoleIds: [],
      requirements: {},
    });
    expect(result).toEqual({ met: true, missing: [] });
  });

  it("passes when all requirements are met", () => {
    const result = checkRequirements({
      memberLevel: 10,
      memberRep: 100,
      memberRoleIds: ["vip"],
      requirements: { minLevel: 5, minRep: 50, requiredRole: "vip" },
    });
    expect(result).toEqual({ met: true, missing: [] });
  });

  it("fails when level is too low", () => {
    const result = checkRequirements({
      memberLevel: 3,
      memberRep: 100,
      memberRoleIds: [],
      requirements: { minLevel: 5 },
    });
    expect(result.met).toBe(false);
    expect(result.missing).toContain("Level 5");
  });

  it("fails when rep is too low", () => {
    const result = checkRequirements({
      memberLevel: 10,
      memberRep: 10,
      memberRoleIds: [],
      requirements: { minRep: 50 },
    });
    expect(result.met).toBe(false);
    expect(result.missing).toContain("Rep 50");
  });

  it("fails when the required role is missing", () => {
    const result = checkRequirements({
      memberLevel: 10,
      memberRep: 100,
      memberRoleIds: ["other"],
      requirements: { requiredRole: "vip" },
    });
    expect(result.met).toBe(false);
    expect(result.missing).toContain("Required role");
  });

  it("collects multiple missing requirements", () => {
    const result = checkRequirements({
      memberLevel: 1,
      memberRep: 1,
      memberRoleIds: [],
      requirements: { minLevel: 5, minRep: 50 },
    });
    expect(result.met).toBe(false);
    expect(result.missing).toHaveLength(2);
  });
});

describe("encodeCustomId / decodeCustomId (§16.3)", () => {
  it("encodes a customId", () => {
    expect(encodeCustomId(42, "r1")).toBe("rm:42:r1");
  });

  it("round-trips a menuId and roleId", () => {
    const id = encodeCustomId(7, "role123");
    expect(decodeCustomId(id)).toEqual({ menuId: 7, roleId: "role123" });
  });

  it("returns null for a malformed customId (wrong prefix)", () => {
    expect(decodeCustomId("mod:1:r1")).toBeNull();
  });

  it("returns null for a customId with too few parts", () => {
    expect(decodeCustomId("rm:42")).toBeNull();
  });

  it("returns null for a customId with a non-numeric menuId", () => {
    expect(decodeCustomId("rm:abc:r1")).toBeNull();
  });

  it("returns null for a customId with an empty roleId", () => {
    expect(decodeCustomId("rm:42:")).toBeNull();
  });

  it("returns null for an empty customId", () => {
    expect(decodeCustomId("")).toBeNull();
  });
});

describe("DANGEROUS_PERMISSIONS coverage", () => {
  it("includes Administrator", () => {
    expect(DANGEROUS_PERMISSIONS).toContain("Administrator");
  });

  it("includes ManageRoles", () => {
    expect(DANGEROUS_PERMISSIONS).toContain("ManageRoles");
  });

  it("includes BanMembers and KickMembers", () => {
    expect(DANGEROUS_PERMISSIONS).toContain("BanMembers");
    expect(DANGEROUS_PERMISSIONS).toContain("KickMembers");
  });
});