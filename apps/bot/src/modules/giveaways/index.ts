import { client } from "../../client.js";
import { Events, EmbedBuilder } from "discord.js";
import { registerCommand } from "../../core/commandRegistry.js";
import { giveawayCommand } from "./commands/giveaway.js";
import { giveawaysRepository } from "./repository.js";
import { checkRequirements, pickWinners } from "./service.js";
import { translate } from "@modest/i18n";

registerCommand(giveawayCommand, import.meta.url);

const t = (key: string): string => translate(`giveaways:${key}`);

client.on(Events.InteractionCreate, async (interaction) => {
  if (!interaction.isButton()) return;
  const id = interaction.customId;
  if (!id || !id.startsWith("giveaway:enter:")) return;
  const giveawayId = id.split(":")[2];
  if (!giveawayId) return;
  const guild = interaction.guild;
  const member = interaction.member as any;
  if (!guild || !member) return;
  await interaction.deferReply({ ephemeral: true });
  const giveaway = await giveawaysRepository.getGiveaway(giveawayId);
  if (!giveaway || giveaway.ended) {
    await interaction.editReply({ content: t("alreadyEnded"), allowedMentions: { parse: [] } });
    return;
  }
  const settings = await giveawaysRepository.getGiveawaySettings(guild.id);
  if (!settings.enabled) {
    await interaction.editReply({ content: t("disabled"), allowedMentions: { parse: [] } });
    return;
  }
  const memberLike = {
    roles: [...member.roles.cache.keys()],
    joinedAt: member.joinedAt ?? new Date(),
    user: { createdAt: interaction.user.createdAt },
    level: 0,
    rep: 0,
  };
  const result = checkRequirements(memberLike, giveaway.requirements, "MEDIUM");
  if (!result.met) {
    await interaction.editReply({ content: t(`requirementFailed:${result.failed}`), allowedMentions: { parse: [] } });
    return;
  }
  const added = await giveawaysRepository.addEntrant(giveaway.id, interaction.user.id);
  if (!added) {
    await interaction.editReply({ content: t("alreadyEntered"), allowedMentions: { parse: [] } });
    return;
  }
  await interaction.editReply({ content: t("entered"), allowedMentions: { parse: [] } });
});

async function processEnd(giveawayId: string): Promise<void> {
  const giveaway = await giveawaysRepository.getGiveaway(giveawayId);
  if (!giveaway || giveaway.ended) return;
  const guild = client.guilds.cache.get(giveaway.guildId);
  if (!guild) return;
  const memberIds = new Set(guild.members.cache.map((m: any) => m.id));
  const winners = pickWinners(giveaway.entrants, giveaway.winnerCount, memberIds);
  await giveawaysRepository.endGiveaway(giveaway.id, winners);
  const channel = await guild.channels.fetch(giveaway.channelId).catch(() => null) as any;
  if (channel && typeof channel.send === "function") {
    const embed = new EmbedBuilder().setTitle(`🎉 Giveaway ended`).setDescription(`Prize: ${giveaway.prize}`).addFields({ name: "Winners", value: winners.length ? winners.map((w: string) => `<@${w}>`).join(", ") : "No valid winners" });
    await channel.send({ embeds: [embed], allowedMentions: { parse: [] } }).catch(() => null);
  }
  for (const w of winners) {
    const m = await guild.members.fetch(w).catch(() => null);
    if (m) await m.send({ content: `You won ${giveaway.prize}!`, allowedMentions: { parse: [] } }).catch(() => null);
  }
}

globalThis.setTimeout(() => {
  void (async () => {
    const list = await giveawaysRepository.getEndedUnprocessedGiveaways().catch(() => []);
    for (const g of list) {
      const delay = Math.max(0, g.endsAt.getTime() - Date.now());
      globalThis.setTimeout(() => { void processEnd(g.id); }, delay);
    }
  })();
}, 5000);

export { processEnd };
export { giveawayCommand } from "./commands/giveaway.js";
