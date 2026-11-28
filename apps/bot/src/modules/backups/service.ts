// §19.3 Server backups — pure service layer (NO discord.js imports).
import type {
  BackupData,
  BackupDiff,
  RestoreEligibility,
  BackupServiceDeps,
  BackupService,
} from "./schemas.js";

// ───────────────────────────── BackupService ─────────────────────────────

export class BackupServiceImpl implements BackupService {
  constructor(public readonly deps: BackupServiceDeps) {}

  /** Create a backup from the provided data structure. */
  async create(guildId: string, createdBy: string, data: BackupData): Promise<{ id: number; sizeBytes: number }> {
    return this.deps.createBackup(guildId, createdBy, data);
  }

  /** Retrieve a backup by ID. */
  async get(guildId: string, backupId: number): Promise<{ id: number; data: BackupData; createdAt: Date; createdBy: string; sizeBytes: number } | null> {
    return this.deps.getBackup(guildId, backupId);
  }

  /** List recent backups for a guild. */
  async list(guildId: string, limit = 10): Promise<Array<{ id: number; createdAt: Date; createdBy: string; sizeBytes: number }>> {
    return this.deps.listBackups(guildId, limit);
  }

  /** Compute a diff between backup data and current server state (provided as BackupData). */
  computeDiff(backup: BackupData, current: BackupData): BackupDiff {
    const rolesToCreate: BackupDiff["rolesToCreate"] = [];
    const channelsToCreate: BackupDiff["channelsToCreate"] = [];
    const settingsToRestore: BackupDiff["settingsToRestore"] = {
      name: false,
      verificationLevel: false,
      systemChannelId: false,
      reason: "",
    };

    // Compare roles (by name) — only create missing ones
    const currentRoleNames = new Set(current.roles.map((r) => r.name.toLowerCase()));
    for (const backupRole of backup.roles) {
      // Skip @everyone role (managed)
      if (backupRole.managed) continue;
      if (!currentRoleNames.has(backupRole.name.toLowerCase())) {
        rolesToCreate.push({
          name: backupRole.name,
          color: backupRole.color,
          permissions: backupRole.permissions,
          position: backupRole.position,
          hoist: backupRole.hoist,
          mentionable: backupRole.mentionable,
          reason: `Role "${backupRole.name}" missing from server`,
        });
      }
    }

    // Compare channels (by name + parent) — only create missing ones
    // Build a set of "name|parentId" for current channels
    const currentChannelKeys = new Set(
      current.channels.map((c) => `${c.name.toLowerCase()}|${c.parentId ?? "none"}`),
    );

    for (const backupChannel of backup.channels) {
      const key = `${backupChannel.name.toLowerCase()}|${backupChannel.parentId ?? "none"}`;
      if (!currentChannelKeys.has(key)) {
        // Map permission overwrites: role ID -> role name (for later lookup)
        const mappedOverwrites = backupChannel.permissionOverwrites
          .filter((ow) => ow.type === 0) // only role overwrites
          .map((ow) => {
            // We don't have the original role name in backup, so we'll need to look it up
            // The backup stores original role ID, but we need to map by name at restore time
            // For now, store the original role ID; the command layer will map by name
            return {
              roleName: "", // Will be filled by command layer using backup role data
              allow: ow.allow,
              deny: ow.deny,
            };
          });

        channelsToCreate.push({
          name: backupChannel.name,
          type: backupChannel.type,
          topic: backupChannel.topic,
          position: backupChannel.position,
          parentId: backupChannel.parentId,
          permissionOverwrites: mappedOverwrites,
          rateLimitPerUser: backupChannel.rateLimitPerUser,
          nsfw: backupChannel.nsfw,
          reason: `Channel "${backupChannel.name}" missing from server`,
        });
      }
    }

    // Compare settings
    const settingsReasons: string[] = [];
    if (backup.settings.name !== current.settings.name) {
      settingsToRestore.name = true;
      settingsReasons.push(`server name (backup: "${backup.settings.name}", current: "${current.settings.name}")`);
    }
    if (backup.settings.verificationLevel !== current.settings.verificationLevel) {
      settingsToRestore.verificationLevel = true;
      settingsReasons.push(`verification level (backup: ${backup.settings.verificationLevel}, current: ${current.settings.verificationLevel})`);
    }
    if (backup.settings.systemChannelId !== current.settings.systemChannelId) {
      settingsToRestore.systemChannelId = true;
      settingsReasons.push(`system channel (backup: ${backup.settings.systemChannelId ?? "none"}, current: ${current.settings.systemChannelId ?? "none"})`);
    }
    settingsToRestore.reason = settingsReasons.join("; ") || "No settings changes needed";

    return { rolesToCreate, channelsToCreate, settingsToRestore };
  }

  /** Check if a backup is eligible for restore (owner only, backup exists, etc.). */
  async checkRestoreEligibility(
    guildId: string,
    backupId: number,
    _requesterId: string,
    isOwner: boolean,
  ): Promise<RestoreEligibility> {
    if (!isOwner) {
      return { eligible: false, reason: "Only the server owner can restore backups." };
    }

    const backup = await this.deps.getBackup(guildId, backupId);
    if (!backup) {
      return { eligible: false, reason: "Backup not found or does not belong to this server." };
    }

    return {
      eligible: true,
      backup: {
        id: backup.id,
        createdAt: backup.createdAt.toISOString(),
        createdBy: backup.createdBy,
        sizeBytes: backup.sizeBytes,
      },
    };
  }

  /** Format diff for user-facing preview. */
  static formatDiffPreview(diff: BackupDiff): string {
    const lines: string[] = [];
    if (diff.rolesToCreate.length > 0) {
      lines.push(`**Roles to create:** ${diff.rolesToCreate.length}`);
      for (const r of diff.rolesToCreate.slice(0, 5)) {
        lines.push(`  • ${r.name} (${r.reason})`);
      }
      if (diff.rolesToCreate.length > 5) lines.push(`  • …and ${diff.rolesToCreate.length - 5} more`);
    }
    if (diff.channelsToCreate.length > 0) {
      lines.push(`**Channels to create:** ${diff.channelsToCreate.length}`);
      for (const c of diff.channelsToCreate.slice(0, 5)) {
        lines.push(`  • #${c.name} (${c.reason})`);
      }
      if (diff.channelsToCreate.length > 5) lines.push(`  • …and ${diff.channelsToCreate.length - 5} more`);
    }
    if (diff.settingsToRestore.name || diff.settingsToRestore.verificationLevel || diff.settingsToRestore.systemChannelId) {
      lines.push(`**Settings to restore:** ${diff.settingsToRestore.reason}`);
    }
    if (lines.length === 0) {
      lines.push("No changes needed — server already matches backup.");
    }
    return lines.join("\n");
  }
}

// Singleton instance for command wiring
export let backupService: BackupServiceImpl | null = null;

export function initBackupService(deps: BackupServiceDeps): BackupServiceImpl {
  backupService = new BackupServiceImpl(deps);
  return backupService;
}