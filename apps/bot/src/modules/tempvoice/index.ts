import { client } from "../../client.js";
import { Events, ChannelType } from "discord.js";
import { registerCommand } from "../../core/commandRegistry.js";
import { translate } from "@modest/i18n";
import { roomCommand } from "./commands/room.js";
import { tempVoiceRepository } from "./repository.js";
import { buildRoomControlPanel } from "./components/panel.js";
import {
  buildRoomName,
  computeNextOwner,
  shouldDeleteEmptyRoom,
  authorizeControl,
  validateRename,
  validateLimit,
  EMPTY_CHANNEL_GRACE_MS,
  type RoomMemberPresence,
} from "./service.js";

registerCommand(roomCommand, import.meta.url);

const t = (key: string, params?: Record<string, unknown>): string =>
  translate(`tempvoice:${key}`, params);

// In-memory presence + empty timers (the DB row only stores owner/channel).
// joinedAt is the session join time used for longest-present ownership transfer.
const presence = new Map<string, Map<string, RoomMemberPresence>>();
const emptySince = new Map<string, number>();
const panelMessage = new Map<string, string>();

function trackPresence(channelId: string, userId: string): void {
  let set = presence.get(channelId);
  if (!set) { set = new Map(); presence.set(channelId, set); }
  if (!set.has(userId)) set.set(userId, { userId, joinedAt: Date.now() });
}

function untrackPresence(channelId: string, userId: string): void {
  presence.get(channelId)?.delete(userId);
}

function membersOf(channelId: string): RoomMemberPresence[] {
  return [...(presence.get(channelId)?.values() ?? [])];
}

async function sendPanel(channelId: string, ownerId: string): Promise<void> {
  const guild = client.guilds.cache.get((await tempVoiceRepository.get(channelId))?.guildId ?? "");
  if (!guild) return;
  const channel = await guild.channels.fetch(channelId).catch(() => null) as any;
  if (!channel || typeof channel.send !== "function") return;
  const state = {
    name: channel.name ?? "",
    ownerId,
    limit: typeof channel.userLimit === "number" ? channel.userLimit : 0,
    locked: false,
    hidden: false,
    memberCount: channel.members?.size ?? 0,
  };
  const { embed, rows } = buildRoomControlPanel(state, t);
  const msg = await channel.send({ embeds: [embed], components: rows, allowedMentions: { parse: [] } }).catch(() => null);
  if (msg) panelMessage.set(channelId, msg.id);
}

async function scheduleDelete(channelId: string): Promise<void> {
  globalThis.setTimeout(() => {
    void (async () => {
      const record = await tempVoiceRepository.get(channelId).catch(() => null);
      if (!record) return;
      const members = membersOf(channelId);
      if (!shouldDeleteEmptyRoom(members.length, emptySince.get(channelId) ?? null, Date.now())) return;
      const guild = client.guilds.cache.get(record.guildId);
      const channel = guild ? (await guild.channels.fetch(channelId).catch(() => null) as any) : null;
      if (channel && typeof channel.delete === "function") await channel.delete().catch(() => null);
      await tempVoiceRepository.delete(channelId).catch(() => null);
      presence.delete(channelId);
      emptySince.delete(channelId);
      panelMessage.delete(channelId);
    })();
  }, EMPTY_CHANNEL_GRACE_MS + 500);
}

client.on(Events.VoiceStateUpdate, async (oldState, newState) => {
  const settings = await tempVoiceRepository.getSettings(newState.guild.id).catch(() => null);
  if (!settings || !settings.enabled || !settings.createChannelId) return;

  // Joined the join-to-create channel → create a room.
  if (newState.channelId === settings.createChannelId && newState.channel) {
    const guild = newState.guild;
    const member = newState.member;
    if (!member) return;
    const category = newState.channel.parentId;
    const created = await guild.channels.create({
      name: buildRoomName(member.user.username),
      type: ChannelType.GuildVoice,
      parent: category ?? undefined,
      userLimit: settings.defaultLimit,
      reason: "Temporary voice room (join-to-create)",
    } as any).catch(() => null);
    if (!created) return;
    await tempVoiceRepository.create({ channelId: created.id, guildId: guild.id, ownerId: member.id }).catch(() => null);
    trackPresence(created.id, member.id);
    await member.voice.setChannel(created as any).catch(() => null);
    trackPresence(created.id, member.id);
    await sendPanel(created.id, member.id);
    return;
  }

  // Left a temporary room.
  if (oldState.channelId && oldState.channelId !== settings.createChannelId) {
    const record = await tempVoiceRepository.get(oldState.channelId).catch(() => null);
    if (!record) return;
    if (oldState.member) untrackPresence(oldState.channelId, oldState.member.id);
    const remaining = membersOf(oldState.channelId);

    // Owner left but others remain → transfer to longest-present member.
    if (oldState.member?.id === record.ownerId && remaining.length > 0) {
      const nextOwner = computeNextOwner(remaining, record.ownerId);
      if (nextOwner) {
        await tempVoiceRepository.setOwner(oldState.channelId, nextOwner).catch(() => null);
        await sendPanel(oldState.channelId, nextOwner);
      }
    }

    if (remaining.length === 0) {
      emptySince.set(oldState.channelId, Date.now());
      await scheduleDelete(oldState.channelId);
    } else {
      emptySince.delete(oldState.channelId);
    }
  }
});

client.on(Events.InteractionCreate, async (interaction) => {
  if (!interaction.isButton()) return;
  const id = interaction.customId;
  if (!id || !id.startsWith("tempvoice:")) return;
  const parts = id.split(":");
  const action = parts[1];
  const channelId = parts[2];
  if (!action || !channelId) return;
  if (action === "help") {
    await interaction.reply({ content: t("panel:help"), ephemeral: true, allowedMentions: { parse: [] } }).catch(() => null);
    return;
  }
  const guild = interaction.guild;
  if (!guild) return;
  const record = await tempVoiceRepository.get(channelId).catch(() => null);
  if (!record) {
    await interaction.reply({ content: t("error:notInRoom"), ephemeral: true, allowedMentions: { parse: [] } }).catch(() => null);
    return;
  }
  const auth = authorizeControl(record.ownerId, interaction.user.id);
  if (!auth.ok) {
    await interaction.reply({ content: t("error:notOwner"), ephemeral: true, allowedMentions: { parse: [] } }).catch(() => null);
    return;
  }
  const channel = await guild.channels.fetch(channelId).catch(() => null) as any;
  if (!channel) {
    await interaction.reply({ content: t("error:notInRoom"), ephemeral: true, allowedMentions: { parse: [] } }).catch(() => null);
    return;
  }

  if (action === "rename") {
    await interaction.showModal({
      custom_id: `tempvoice:modal:rename:${channelId}`,
      title: "Rename room",
      components: [{
        type: 1,
        components: [{ type: 4, custom_id: "name", label: "Room name", style: 1, max_length: 100, required: true }],
      }],
    } as any).catch(() => null);
    return;
  }
  if (action === "limit") {
    await interaction.showModal({
      custom_id: `tempvoice:modal:limit:${channelId}`,
      title: "Set user limit",
      components: [{
        type: 1,
        components: [{ type: 4, custom_id: "limit", label: "Limit (0 = unlimited)", style: 1, max_length: 2, required: true }],
      }],
    } as any).catch(() => null);
    return;
  }
  if (action === "lock" || action === "unlock") {
    const locked = action === "lock";
    await channel.permissionOverwrites.edit(guild.roles.everyone.id, {
      ViewChannel: locked ? false : null,
      Connect: locked ? false : null,
    } as any).catch(() => null);
    await interaction.reply({ content: t(locked ? "locked" : "unlocked"), ephemeral: true, allowedMentions: { parse: [] } }).catch(() => null);
    return;
  }
  if (action === "hide" || action === "unhide") {
    const hidden = action === "hide";
    await channel.permissionOverwrites.edit(guild.roles.everyone.id, {
      ViewChannel: hidden ? false : null,
    } as any).catch(() => null);
    await interaction.reply({ content: t(hidden ? "hidden" : "unhidden"), ephemeral: true, allowedMentions: { parse: [] } }).catch(() => null);
    return;
  }
  if (action === "delete") {
    await channel.delete().catch(() => null);
    await tempVoiceRepository.delete(channelId).catch(() => null);
    presence.delete(channelId);
    emptySince.delete(channelId);
    await interaction.reply({ content: t("deleted"), ephemeral: true, allowedMentions: { parse: [] } }).catch(() => null);
    return;
  }
  await interaction.reply({ content: t("error:notInRoom"), ephemeral: true, allowedMentions: { parse: [] } }).catch(() => null);
});

// Modal submissions for rename/limit from the control panel.
client.on(Events.InteractionCreate, async (interaction) => {
  if (!interaction.isModalSubmit()) return;
  const id = interaction.customId;
  if (!id || !id.startsWith("tempvoice:modal:")) return;
  const parts = id.split(":");
  const kind = parts[2];
  const channelId = parts[3];
  if (!kind || !channelId) return;
  const guild = interaction.guild;
  if (!guild) return;
  const record = await tempVoiceRepository.get(channelId).catch(() => null);
  if (!record || record.ownerId !== interaction.user.id) {
    await interaction.reply({ content: t("error:notOwner"), ephemeral: true, allowedMentions: { parse: [] } }).catch(() => null);
    return;
  }
  const channel = await guild.channels.fetch(channelId).catch(() => null) as any;
  if (!channel) {
    await interaction.reply({ content: t("error:notInRoom"), ephemeral: true, allowedMentions: { parse: [] } }).catch(() => null);
    return;
  }
  if (kind === "rename") {
    const name = interaction.fields.getTextInputValue("name");
    const v = validateRename(name);
    if (!v.ok) { await interaction.reply({ content: t("error:invalidName"), ephemeral: true, allowedMentions: { parse: [] } }).catch(() => null); return; }
    await channel.setName(name).catch(() => null);
    await interaction.reply({ content: t("renamed", { name }), ephemeral: true, allowedMentions: { parse: [] } }).catch(() => null);
    return;
  }
  if (kind === "limit") {
    const raw = interaction.fields.getTextInputValue("limit");
    const limit = Number(raw);
    const v = validateLimit(limit);
    if (!v.ok) { await interaction.reply({ content: t("error:invalidLimit"), ephemeral: true, allowedMentions: { parse: [] } }).catch(() => null); return; }
    await channel.setUserLimit(limit).catch(() => null);
    await interaction.reply({ content: t("limitSet", { limit: String(limit) }), ephemeral: true, allowedMentions: { parse: [] } }).catch(() => null);
    return;
  }
  await interaction.reply({ content: t("error:notInRoom"), ephemeral: true, allowedMentions: { parse: [] } }).catch(() => null);
});

export { roomCommand };
export { buildRoomName } from "./service.js";