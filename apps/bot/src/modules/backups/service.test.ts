// §19.3 Server backups — pure service layer tests.
import { describe, it, expect, vi, beforeEach } from "vitest";
import { BackupServiceImpl } from "./service.js";
import type { BackupServiceDeps, BackupData } from "./schemas.js";

const createMockBackupData = (overrides: Partial<BackupData> = {}): BackupData => ({
  roles: [
    { id: "role1", name: "@everyone", color: 0, permissions: "0", position: 0, hoist: false, mentionable: false, managed: true },
    { id: "role2", name: "Admin", color: 0xff0000, permissions: "8", position: 2, hoist: true, mentionable: true, managed: false },
    { id: "role3", name: "Moderator", color: 0x00ff00, permissions: "0x2000", position: 1, hoist: true, mentionable: true, managed: false },
  ],
  channels: [
    { id: "ch1", name: "general", type: 0, topic: "General chat", position: 0, parentId: null, permissionOverwrites: [], rateLimitPerUser: 0, nsfw: false },
    { id: "ch2", name: "mod-log", type: 0, topic: "Mod logs", position: 1, parentId: null, permissionOverwrites: [], rateLimitPerUser: 0, nsfw: false },
  ],
  settings: {
    name: "Test Server",
    verificationLevel: 2,
    systemChannelId: "ch1",
    systemChannelFlags: 0,
    defaultMessageNotifications: 0,
    explicitContentFilter: 2,
    afkChannelId: null,
    afkTimeout: 300,
    icon: null,
    banner: null,
    description: "A test server",
    features: [],
    preferredLocale: "en-US",
    premiumProgressBarEnabled: false,
  },
  botConfig: { "automod.enabled": true },
  ...overrides,
});

const baseDeps = (overrides: Partial<BackupServiceDeps> = {}): BackupServiceDeps => ({
  createBackup: vi.fn().mockResolvedValue({ id: 1, sizeBytes: 1024 }),
  getBackup: vi.fn().mockResolvedValue(null),
  listBackups: vi.fn().mockResolvedValue([]),
  deleteOldBackups: vi.fn().mockResolvedValue(0),
  ...overrides,
});

describe("BackupService (§19.3)", () => {
  let service: BackupServiceImpl;
  let deps: BackupServiceDeps;

  beforeEach(() => {
    deps = baseDeps();
    service = new BackupServiceImpl(deps);
  });

  describe("create", () => {
    it("creates a backup and returns id and size", async () => {
      const data = createMockBackupData();
      const result = await service.create("guild1", "user1", data);

      expect(result).toEqual({ id: 1, sizeBytes: 1024 });
      expect(deps.createBackup).toHaveBeenCalledWith("guild1", "user1", data);
    });
  });

  describe("get", () => {
    it("retrieves a backup by id", async () => {
      const backupData = createMockBackupData();
      const mockBackup = {
        id: 5,
        data: backupData,
        createdAt: new Date("2024-01-15T10:00:00Z"),
        createdBy: "user1",
        sizeBytes: 2048,
      };
      deps.getBackup = vi.fn().mockResolvedValue(mockBackup);

      const result = await service.get("guild1", 5);

      expect(result).toEqual(mockBackup);
      expect(deps.getBackup).toHaveBeenCalledWith("guild1", 5);
    });

    it("returns null for non-existent backup", async () => {
      deps.getBackup = vi.fn().mockResolvedValue(null);

      const result = await service.get("guild1", 999);

      expect(result).toBeNull();
    });
  });

  describe("list", () => {
    it("lists recent backups", async () => {
      const mockBackups = [
        { id: 3, createdAt: new Date("2024-01-15T10:00:00Z"), createdBy: "user1", sizeBytes: 1024 },
        { id: 2, createdAt: new Date("2024-01-14T10:00:00Z"), createdBy: "user2", sizeBytes: 2048 },
        { id: 1, createdAt: new Date("2024-01-13T10:00:00Z"), createdBy: "user1", sizeBytes: 512 },
      ];
      deps.listBackups = vi.fn().mockResolvedValue(mockBackups);

      const result = await service.list("guild1", 10);

      expect(result).toEqual(mockBackups);
      expect(deps.listBackups).toHaveBeenCalledWith("guild1", 10);
    });
  });

  describe("computeDiff", () => {
    it("detects missing roles", () => {
      const backup = createMockBackupData({
        roles: [
          { id: "r1", name: "@everyone", color: 0, permissions: "0", position: 0, hoist: false, mentionable: false, managed: true },
          { id: "r2", name: "Admin", color: 0xff0000, permissions: "8", position: 2, hoist: true, mentionable: true, managed: false },
          { id: "r3", name: "Moderator", color: 0x00ff00, permissions: "0x2000", position: 1, hoist: true, mentionable: true, managed: false },
          { id: "r4", name: "VIP", color: 0x0000ff, permissions: "0", position: 0, hoist: false, mentionable: false, managed: false },
        ],
      });
      const current = createMockBackupData(); // Missing VIP role

      const diff = service.computeDiff(backup, current);

      expect(diff.rolesToCreate).toHaveLength(1);
      expect(diff.rolesToCreate[0]?.name).toBe("VIP");
      expect(diff.rolesToCreate[0]?.reason).toContain("VIP");
    });

    it("does not report @everyone as missing (managed)", () => {
      const backup = createMockBackupData({
        roles: [
          { id: "r1", name: "@everyone", color: 0, permissions: "0", position: 0, hoist: false, mentionable: false, managed: true },
          { id: "r2", name: "Admin", color: 0xff0000, permissions: "8", position: 2, hoist: true, mentionable: true, managed: false },
        ],
      });
      const current = createMockBackupData({
        roles: [
          { id: "r1", name: "@everyone", color: 0, permissions: "0", position: 0, hoist: false, mentionable: false, managed: true },
        ],
      });

      const diff = service.computeDiff(backup, current);

      expect(diff.rolesToCreate).toHaveLength(1);
      expect(diff.rolesToCreate[0]?.name).toBe("Admin");
    });

    it("detects missing channels (by name + parent)", () => {
      const backup = createMockBackupData({
        channels: [
          { id: "c1", name: "general", type: 0, topic: "General", position: 0, parentId: null, permissionOverwrites: [], rateLimitPerUser: 0, nsfw: false },
          { id: "c2", name: "announcements", type: 0, topic: "Announcements", position: 1, parentId: null, permissionOverwrites: [], rateLimitPerUser: 0, nsfw: false },
        ],
      });
      const current = createMockBackupData(); // Only has general

      const diff = service.computeDiff(backup, current);

      expect(diff.channelsToCreate).toHaveLength(1);
      expect(diff.channelsToCreate[0]?.name).toBe("announcements");
    });

    it("detects setting changes", () => {
      const backup = createMockBackupData({
        settings: {
          ...createMockBackupData().settings,
          name: "Backup Server Name",
          verificationLevel: 3,
          systemChannelId: "ch2",
        },
      });
      const current = createMockBackupData(); // Different name, verificationLevel, systemChannelId

      const diff = service.computeDiff(backup, current);

      expect(diff.settingsToRestore.name).toBe(true);
      expect(diff.settingsToRestore.verificationLevel).toBe(true);
      expect(diff.settingsToRestore.systemChannelId).toBe(true);
      expect(diff.settingsToRestore.reason).toContain("server name");
      expect(diff.settingsToRestore.reason).toContain("verification level");
      expect(diff.settingsToRestore.reason).toContain("system channel");
    });

    it("reports no changes when identical", () => {
      const backup = createMockBackupData();
      const current = createMockBackupData();

      const diff = service.computeDiff(backup, current);

      expect(diff.rolesToCreate).toHaveLength(0);
      expect(diff.channelsToCreate).toHaveLength(0);
      expect(diff.settingsToRestore.name).toBe(false);
      expect(diff.settingsToRestore.verificationLevel).toBe(false);
      expect(diff.settingsToRestore.systemChannelId).toBe(false);
    });
  });

  describe("checkRestoreEligibility", () => {
    it("rejects non-owner", async () => {
      const result = await service.checkRestoreEligibility("guild1", 1, "user1", false);

      expect(result.eligible).toBe(false);
      expect(result.reason).toContain("owner");
    });

    it("rejects non-existent backup", async () => {
      deps.getBackup = vi.fn().mockResolvedValue(null);

      const result = await service.checkRestoreEligibility("guild1", 999, "user1", true);

      expect(result.eligible).toBe(false);
      expect(result.reason).toContain("not found");
    });

    it("accepts valid owner request", async () => {
      const mockBackup = {
        id: 1,
        data: createMockBackupData(),
        createdAt: new Date("2024-01-15T10:00:00Z"),
        createdBy: "user1",
        sizeBytes: 1024,
      };
      deps.getBackup = vi.fn().mockResolvedValue(mockBackup);

      const result = await service.checkRestoreEligibility("guild1", 1, "user1", true);

      expect(result.eligible).toBe(true);
      expect(result.backup).toEqual({
        id: 1,
        createdAt: "2024-01-15T10:00:00.000Z",
        createdBy: "user1",
        sizeBytes: 1024,
      });
    });
  });

  describe("formatDiffPreview", () => {
    it("formats role and channel changes", () => {
      const diff = {
        rolesToCreate: [
          { name: "VIP", color: 0, permissions: "0", position: 0, hoist: false, mentionable: false, reason: "missing" },
          { name: "Helper", color: 0, permissions: "0", position: 0, hoist: false, mentionable: false, reason: "missing" },
        ],
        channelsToCreate: [
          { name: "announcements", type: 0, topic: null, position: 0, parentId: null, permissionOverwrites: [], rateLimitPerUser: 0, nsfw: false, reason: "missing" },
        ],
        settingsToRestore: { name: false, verificationLevel: false, systemChannelId: false, reason: "" },
      };

      const preview = BackupServiceImpl.formatDiffPreview(diff);

      expect(preview).toContain("**Roles to create:** 2");
      expect(preview).toContain("VIP");
      expect(preview).toContain("Helper");
      expect(preview).toContain("**Channels to create:** 1");
      expect(preview).toContain("announcements");
    });

    it("handles truncation for many items", () => {
      const diff = {
        rolesToCreate: Array.from({ length: 10 }, (_, i) => ({
          name: `Role${i}`,
          color: 0,
          permissions: "0",
          position: 0,
          hoist: false,
          mentionable: false,
          reason: "missing",
        })),
        channelsToCreate: [],
        settingsToRestore: { name: false, verificationLevel: false, systemChannelId: false, reason: "" },
      };

      const preview = BackupServiceImpl.formatDiffPreview(diff);

      expect(preview).toContain("**Roles to create:** 10");
      expect(preview).toContain("• …and 5 more");
    });

    it("shows 'no changes' when empty", () => {
      const diff = {
        rolesToCreate: [],
        channelsToCreate: [],
        settingsToRestore: { name: false, verificationLevel: false, systemChannelId: false, reason: "" },
      };

      const preview = BackupServiceImpl.formatDiffPreview(diff);

      expect(preview).toContain("No changes needed");
    });
  });
});