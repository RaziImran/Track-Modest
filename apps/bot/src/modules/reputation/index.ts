// §20 Reputation — module registration and command wiring.
import { client } from "../../client.js";
import { Events, ActionRowBuilder, ButtonBuilder, ButtonStyle } from "discord.js";
import { registerCommand } from "../../core/commandRegistry.js";
import { thanksCommand } from "./commands/thanks.js";
import { solvedCommand } from "./commands/solved.js";
import { repCommand } from "./commands/rep.js";
import { leaderboardCommand } from "./commands/leaderboard.js";
import { helpchannelCommand } from "./commands/helpchannel.js";
import { ReputationRepository } from "./repository.js";
import { initReputationService, calculateRank, nextRankThreshold } from "./service.js";
import {
  awardHelperRep,
  helpChannelRegistry,
  buildSolvedCustomId,
  parseSolvedCustomId,
  validateSolvedBinding,
  resolveThreadHelper,
  type ThreadMessageLike,
} from "./helpChannels.js";
import { COLORS } from "../../core/reply.js";
import { getGuildConfig } from "../settings/repository.js";

const repo = new ReputationRepository({
  redisUrl: process.env["REDIS_URL"] ?? "",
  getUserCreatedAt: async () => null,
  getMemberJoinedAt: async () => null,
});

const reputationService = initReputationService(
  ReputationRepository.createServiceDeps(repo),
);

registerCommand(thanksCommand, import.meta.url);
registerCommand(solvedCommand, import.meta.url);
registerCommand(repCommand, import.meta.url);
registerCommand(leaderboardCommand, import.meta.url);
registerCommand(helpchannelCommand, import.meta.url);

/** Build the ✅ Solved button row bound to a specific help thread. */
function buildSolvedRow(guildId: string, threadId: string): ActionRowBuilder<ButtonBuilder> {
  return new ActionRowBuilder<ButtonBuilder>().addComponents(
    new ButtonBuilder()
      .setCustomId(buildSolvedCustomId(guildId, threadId))
      .setLabel("✅ Solved")
      .setStyle(ButtonStyle.Success),
  );
}

async function helpChannelsFor(guildId: string): Promise<string[]> {
  const config = await getGuildConfig(guildId);
  const value = config?.overrides["rep.helpChannels"];
  return Array.isArray(value) && value.every((id) => typeof id === "string") ? value : [];
}

// §20.2 When a thread is created under a help channel, post a thread-bound ✅ Solved button.
client.on(Events.ThreadCreate, async (thread) => {
  const guildId = thread.guild.id;
  const parentId = thread.parentId;
  if (!parentId) return;
  const helpChannels = await helpChannelsFor(guildId);
  if (!helpChannels.includes(parentId)) return;

  await thread
    .send({
      content: "Press **✅ Solved** when your question is answered to reward the helper.",
      components: [buildSolvedRow(guildId, thread.id) as any],
      allowedMentions: { parse: [] },
    })
    .catch(() => null);
});

// §20.2 ✅ Solved button in a help thread — awards the helper +10 rep.
// customId format: rep:help:solved:<guildId>:<threadId> (thread-bound)
client.on(Events.InteractionCreate, async (interaction) => {
  if (!interaction.isButton()) return;
  const parsed = parseSolvedCustomId(interaction.customId);
  if (!parsed) return;

  const guildId = parsed.guildId;
  const helpChannels = await helpChannelsFor(guildId);
  const threadParentId = interaction.channel && "parentId" in interaction.channel
    ? (interaction.channel as { parentId: string | null }).parentId
    : null;

  const boundHelpChannel = validateSolvedBinding({
    boundGuildId: guildId,
    boundThreadId: parsed.threadId,
    interactionGuildId: interaction.guildId,
    currentChannelId: interaction.channel?.id,
    threadParentId,
    helpChannelIds: helpChannels,
  });

  if (!boundHelpChannel) {
    await interaction.reply({
      content: "This ✅ Solved button is no longer valid for this thread.",
      ephemeral: true,
      allowedMentions: { parse: [] },
    });
    return;
  }

  await interaction.deferReply({ ephemeral: true });

  const channel = interaction.channel;
  if (!channel || !("messages" in channel)) {
    await interaction.editReply({
      content: "Could not read this thread's messages.",
      allowedMentions: { parse: [] },
    });
    return;
  }

  const askerId = interaction.user.id;
  const messages = await channel.messages.fetch({ limit: 50 }).catch(() => null);
  if (!messages) {
    await interaction.editReply({
      content: "Could not read this thread's messages.",
      allowedMentions: { parse: [] },
    });
    return;
  }

  const messageList: ThreadMessageLike[] = [...messages.values()].map((m) => ({
    authorId: m.author.id,
    bot: m.author.bot,
    createdTimestamp: m.createdTimestamp,
  }));

  const helperId = resolveThreadHelper(messageList, askerId);
  if (!helperId) {
    await interaction.editReply({
      content: "No helper found in this thread yet — you cannot mark your own thread solved.",
      allowedMentions: { parse: [] },
    });
    return;
  }

  const outcome = await awardHelperRep(
    {
      award: (input) => reputationService.award(input),
      isBot: (userId) => interaction.client.users.cache.get(userId)?.bot ?? false,
    },
    { guildId, askerId, helperId },
  );

  if (!outcome.ok) {
    const msg =
      outcome.reason === "self"
        ? "You cannot mark your own thread as solved."
        : outcome.reason === "bot"
          ? "A bot cannot be the helper."
          : "This must be used in a server.";
    await interaction.editReply({ content: msg, allowedMentions: { parse: [] } });
    return;
  }

  if (outcome.result.skipped) {
    await interaction.editReply({
      content: `Helper rep could not be awarded: ${outcome.result.skipReason ?? "caps"}.`,
      allowedMentions: { parse: [] },
    });
    return;
  }

  const embed = {
    title: "Issue solved",
    description: `<@${helperId}> earned +${outcome.result.delta} rep for helping <@${askerId}>.\nNew rep: ${outcome.result.newRep}`,
    color: COLORS.success,
    timestamp: new Date().toISOString(),
  };

  await interaction.editReply({
    embeds: [embed],
    allowedMentions: { parse: [] },
  });
});

export {
  reputationService,
  calculateRank,
  nextRankThreshold,
  awardHelperRep,
  helpChannelRegistry,
};
