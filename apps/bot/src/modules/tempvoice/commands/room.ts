import { SlashCommandBuilder, PermissionFlagsBits } from "discord.js";
import { localizationsFor } from "@modest/i18n";
import type { BotCommand, CommandContext } from "@modest/shared";
import { tempVoiceRepository } from "../repository.js";
import { authorizeControl, validateRename, validateLimit, validateTarget } from "../service.js";

/**
 * /room — owner controls for the temporary voice room the caller is in (§18.7).
 * The room is resolved from the caller's current voice channel; ownership is
 * always re-checked against the stored owner (never trust the caller).
 */
export const roomCommand: BotCommand = {
  data: (() => {
    const b = new SlashCommandBuilder()
      .setName("room")
      .setDescription("Manage your temporary voice room")
      .setDescriptionLocalizations(localizationsFor("room"))
      .setDefaultMemberPermissions(PermissionFlagsBits.Connect);
    b.addSubcommand((s) =>
      s.setName("rename").setDescription("Rename your room")
        .addStringOption((o) => o.setName("name").setDescription("New room name").setRequired(true)),
    );
    b.addSubcommand((s) =>
      s.setName("limit").setDescription("Set the user limit (0 = unlimited)")
        .addIntegerOption((o) => o.setName("limit").setDescription("User limit").setRequired(true).setMinValue(0).setMaxValue(99)),
    );
    b.addSubcommand((s) => s.setName("lock").setDescription("Lock the room"));
    b.addSubcommand((s) => s.setName("unlock").setDescription("Unlock the room"));
    b.addSubcommand((s) => s.setName("hide").setDescription("Hide the room"));
    b.addSubcommand((s) => s.setName("unhide").setDescription("Unhide the room"));
    b.addSubcommand((s) =>
      s.setName("kick").setDescription("Remove a member from the room")
        .addUserOption((o) => o.setName("member").setDescription("Member to remove").setRequired(true)),
    );
    b.addSubcommand((s) =>
      s.setName("transfer").setDescription("Transfer ownership")
        .addUserOption((o) => o.setName("member").setDescription("New owner").setRequired(true)),
    );
    b.addSubcommand((s) => s.setName("delete").setDescription("Delete the room"));
    return b;
  })(),
  module: "tempvoice" as any,
  staffLevel: "none",
  defaultMemberPermissions: PermissionFlagsBits.Connect,
  defer: "ephemeral",
  async execute(ctx: CommandContext): Promise<void> {
    const interaction = ctx.interaction as any;
    const t = ctx.t as (key: string, params?: Record<string, unknown>) => string;
    await interaction.deferReply({ ephemeral: true });
    const guild = interaction.guild;
    const member = interaction.member;
    if (!guild || !member) {
      await interaction.editReply({ content: t("tempvoice:error:notInServer"), allowedMentions: { parse: [] } });
      return;
    }
    const voice = member.voice;
    const channel = voice?.channel;
    if (!channel) {
      await interaction.editReply({ content: t("tempvoice:error:notInRoom"), allowedMentions: { parse: [] } });
      return;
    }
    const record = await tempVoiceRepository.get(channel.id);
    if (!record) {
      await interaction.editReply({ content: t("tempvoice:error:notInRoom"), allowedMentions: { parse: [] } });
      return;
    }
    const auth = authorizeControl(record.ownerId, interaction.user.id);
    if (!auth.ok) {
      await interaction.editReply({ content: t("tempvoice:error:notOwner"), allowedMentions: { parse: [] } });
      return;
    }

    const sub = interaction.options.getSubcommand();
    const reply = (key: string, params?: Record<string, unknown>): Promise<void> =>
      interaction.editReply({ content: t(`tempvoice:${key}`, params), allowedMentions: { parse: [] } });

    if (sub === "rename") {
      const name = interaction.options.getString("name", true);
      const v = validateRename(name);
      if (!v.ok) { await reply("error:invalidName"); return; }
      await channel.setName(name).catch(() => null);
      await reply("renamed", { name });
      return;
    }
    if (sub === "limit") {
      const limit = interaction.options.getInteger("limit", true);
      const v = validateLimit(limit);
      if (!v.ok) { await reply("error:invalidLimit"); return; }
      await channel.setUserLimit(limit).catch(() => null);
      await reply("limitSet", { limit: String(limit) });
      return;
    }
    if (sub === "lock" || sub === "unlock") {
      const locked = sub === "lock";
      await channel.permissionOverwrites.edit(guild.roles.everyone.id, {
        ViewChannel: locked ? false : null,
        Connect: locked ? false : null,
      } as any).catch(() => null);
      await reply(locked ? "locked" : "unlocked");
      return;
    }
    if (sub === "hide" || sub === "unhide") {
      const hidden = sub === "hide";
      await channel.permissionOverwrites.edit(guild.roles.everyone.id, {
        ViewChannel: hidden ? false : null,
      } as any).catch(() => null);
      await reply(hidden ? "hidden" : "unhidden");
      return;
    }
    if (sub === "kick" || sub === "transfer") {
      const target = interaction.options.getUser("member", true);
      const present = [...channel.members.keys()];
      const v = validateTarget(record.ownerId, target.id, present);
      if (!v.ok) { await reply(`error:${v.reason}`); return; }
      if (sub === "kick") {
        const targetMember = channel.members.get(target.id);
        await targetMember?.voice.disconnect().catch(() => null);
        await reply("kicked");
        return;
      }
      await tempVoiceRepository.setOwner(record.channelId, target.id);
      await reply("transferred", { member: target.id });
      return;
    }
    if (sub === "delete") {
      await channel.delete().catch(() => null);
      await reply("deleted");
      return;
    }
    await reply("error:notInRoom");
  },
};