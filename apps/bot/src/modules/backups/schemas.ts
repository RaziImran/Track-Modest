// §19.3 Server backups — Zod validation schemas and shared types.
import { z } from "zod";

export const BackupDataSchema = z.object({
  roles: z.array(
    z.object({
      id: z.string(), // original role ID for reference
      name: z.string(),
      color: z.number().int().nonnegative(),
      permissions: z.string(), // permission bitfield as string
      position: z.number().int().nonnegative(),
      hoist: z.boolean(),
      mentionable: z.boolean(),
      managed: z.boolean(),
    }),
  ),
  channels: z.array(
    z.object({
      id: z.string(), // original channel ID for reference
      name: z.string(),
      type: z.number().int(), // ChannelType enum value
      topic: z.string().nullable(),
      position: z.number().int().nonnegative(),
      parentId: z.string().nullable(),
      permissionOverwrites: z.array(
        z.object({
          id: z.string(), // role ID (original)
          type: z.number().int(), // 0 = role, 1 = member (we only store role overwrites)
          allow: z.string(),
          deny: z.string(),
        }),
      ),
      rateLimitPerUser: z.number().int().nonnegative().nullable(), // slowmode
      nsfw: z.boolean(),
    }),
  ),
  settings: z.object({
    name: z.string(),
    verificationLevel: z.number().int(),
    systemChannelId: z.string().nullable(),
    systemChannelFlags: z.number().int().nonnegative(),
    defaultMessageNotifications: z.number().int(),
    explicitContentFilter: z.number().int(),
    afkChannelId: z.string().nullable(),
    afkTimeout: z.number().int().nonnegative(),
    icon: z.string().nullable(),
    banner: z.string().nullable(),
    description: z.string().nullable(),
    features: z.array(z.string()),
    preferredLocale: z.string(),
    premiumProgressBarEnabled: z.boolean(),
  }),
  botConfig: z.record(z.unknown()), // guild config overrides snapshot
});

export type BackupData = z.infer<typeof BackupDataSchema>;

export const BackupDiffSchema = z.object({
  rolesToCreate: z.array(
    z.object({
      name: z.string(),
      color: z.number().int().nonnegative(),
      permissions: z.string(),
      position: z.number().int().nonnegative(),
      hoist: z.boolean(),
      mentionable: z.boolean(),
      reason: z.string(), // why this role needs to be created
    }),
  ),
  channelsToCreate: z.array(
    z.object({
      name: z.string(),
      type: z.number().int(),
      topic: z.string().nullable(),
      position: z.number().int().nonnegative(),
      parentId: z.string().nullable(),
      permissionOverwrites: z.array(
        z.object({
          roleName: z.string(), // role name to map to existing role
          allow: z.string(),
          deny: z.string(),
        }),
      ),
      rateLimitPerUser: z.number().int().nonnegative().nullable(),
      nsfw: z.boolean(),
      reason: z.string(),
    }),
  ),
  settingsToRestore: z.object({
    name: z.boolean(),
    verificationLevel: z.boolean(),
    systemChannelId: z.boolean(),
    reason: z.string(),
  }),
});

export type BackupDiff = z.infer<typeof BackupDiffSchema>;

export const RestoreEligibilitySchema = z.object({
  eligible: z.boolean(),
  reason: z.string().optional(),
  backup: z.object({
    id: z.number(),
    createdAt: z.string(),
    createdBy: z.string(),
    sizeBytes: z.number(),
  }).optional(),
});

export type RestoreEligibility = z.infer<typeof RestoreEligibilitySchema>;

export interface BackupServiceDeps {
  createBackup: (guildId: string, createdBy: string, data: BackupData) => Promise<{ id: number; sizeBytes: number }>;
  getBackup: (guildId: string, backupId: number) => Promise<{ id: number; data: BackupData; createdAt: Date; createdBy: string; sizeBytes: number } | null>;
  listBackups: (guildId: string, limit: number) => Promise<Array<{ id: number; createdAt: Date; createdBy: string; sizeBytes: number }>>;
  deleteOldBackups: (guildId: string, keepCount: number, isPremium: boolean) => Promise<number>;
}

export interface BackupRepositoryDeps {
  prisma: any; // PrismaClient
  isPremiumGuild: (guildId: string) => Promise<boolean>;
}

export interface BackupService {
  create(guildId: string, createdBy: string, data: BackupData): Promise<{ id: number; sizeBytes: number }>;
  get(guildId: string, backupId: number): Promise<{ id: number; data: BackupData; createdAt: Date; createdBy: string; sizeBytes: number } | null>;
  list(guildId: string, limit: number): Promise<Array<{ id: number; createdAt: Date; createdBy: string; sizeBytes: number }>>;
  computeDiff(backup: BackupData, current: BackupData): BackupDiff;
  checkRestoreEligibility(guildId: string, backupId: number, requesterId: string, isOwner: boolean): Promise<RestoreEligibility>;
}