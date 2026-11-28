// §19.3 Server backups repository — Prisma operations.
import type { BackupServiceDeps, BackupRepositoryDeps, BackupData } from "./schemas.js";

export class BackupRepository {
  constructor(private deps: BackupRepositoryDeps) {}

  async createBackup(guildId: string, createdBy: string, data: BackupData): Promise<{ id: number; sizeBytes: number }> {
    const json = JSON.stringify(data);
    const sizeBytes = Buffer.byteLength(json, "utf8");

    const backup = await this.deps.prisma.backup.create({
      data: {
        guildId,
        createdBy,
        data: data as any,
        sizeBytes,
      },
      select: { id: true, sizeBytes: true },
    });

    // Clean up old backups (keep last 4 for free, more for premium)
    const isPremium = await this.deps.isPremiumGuild(guildId);
    const keepCount = isPremium ? 10 : 4;
    await this.deleteOldBackups(guildId, keepCount);

    return { id: backup.id, sizeBytes: backup.sizeBytes };
  }

  async getBackup(guildId: string, backupId: number): Promise<{ id: number; data: BackupData; createdAt: Date; createdBy: string; sizeBytes: number } | null> {
    const backup = await this.deps.prisma.backup.findFirst({
      where: { id: backupId, guildId },
      select: { id: true, data: true, createdAt: true, createdBy: true, sizeBytes: true },
    });
    if (!backup) return null;
    return {
      id: backup.id,
      data: backup.data as BackupData,
      createdAt: backup.createdAt,
      createdBy: backup.createdBy,
      sizeBytes: backup.sizeBytes,
    };
  }

  async listBackups(guildId: string, limit: number): Promise<Array<{ id: number; createdAt: Date; createdBy: string; sizeBytes: number }>> {
    const backups = await this.deps.prisma.backup.findMany({
      where: { guildId },
      orderBy: { createdAt: "desc" },
      take: limit,
      select: { id: true, createdAt: true, createdBy: true, sizeBytes: true },
    });
    return backups;
  }

  async deleteOldBackups(guildId: string, keepCount: number): Promise<number> {
    // Find backups beyond the keep count
    const backupsToDelete = await this.deps.prisma.backup.findMany({
      where: { guildId },
      orderBy: { createdAt: "desc" },
      skip: keepCount,
      select: { id: true },
    });

    if (backupsToDelete.length === 0) return 0;

    const ids = backupsToDelete.map((b: { id: number }) => b.id);
    await this.deps.prisma.backup.deleteMany({
      where: { id: { in: ids } },
    });
    return ids.length;
  }

  /** Create service deps from repository instance. */
  static createServiceDeps(repo: BackupRepository): BackupServiceDeps {
    return {
      createBackup: (guildId, createdBy, data) => repo.createBackup(guildId, createdBy, data),
      getBackup: (guildId, backupId) => repo.getBackup(guildId, backupId),
      listBackups: (guildId, limit) => repo.listBackups(guildId, limit),
      deleteOldBackups: (guildId, keepCount, _isPremium) => repo.deleteOldBackups(guildId, keepCount),
    };
  }
}