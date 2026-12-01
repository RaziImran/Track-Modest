import { SlashCommandBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle, ComponentType, ButtonInteraction } from "discord.js";
import { localizationsFor } from "@modest/i18n";
import type { BotCommand, CommandContext } from "@modest/shared";
import { buildPanel } from "@modest/shared";
import { prisma } from "@modest/db";
import { generate, type AIRequest } from "@modest/ai";
import { novaRepository, aiDeps } from "../deps.js";
import { gamificationRepository } from "../gamificationRepository.js";
import {
  formatQuestProgress,
  getBondUnlocks,
  QUEST_TEMPLATES,
} from "../gamification.js";
import { type MemoryFact } from "../service.js";
import {
  buildNovaHubData,
  type Mood,
  canGiveGift,
  processGift,
  getOutfitOptions,
  buildRiddlePrompt,
  buildFortunePrompt,
  buildRatePrompt,
  buildStoryPrompt,
  buildWouldYouRatherPrompt,
  buildTwentyQuestionsPrompt,
  buildRoastPrompt,
  capReply,
} from "../service.js";

export const novaCommand: BotCommand = {
  data: (() => {
    const b = new SlashCommandBuilder()
      .setName("nova")
      .setDescription("Configure Nova.")
      .setDescriptionLocalizations(localizationsFor("nova.nova"))
      .addSubcommand((s: any) => s.setName("persona").setDescription("Set Nova persona").addStringOption((o: any) => o.setName("persona").setDescription("Persona").setRequired(true).addChoices(
        { name: "Friendly guide", value: "friendly_guide" },
        { name: "Sarcastic gamer", value: "sarcastic_gamer" },
        { name: "Wise mentor", value: "wise_mentor" },
        { name: "Anime mascot", value: "anime_mascot" },
        { name: "Pirate", value: "pirate" },
        { name: "Custom", value: "custom" },
      )))
      .addSubcommand((s: any) => s.setName("channels").setDescription("Set Nova channels").addStringOption((o: any) => o.setName("channels").setDescription("Channel IDs, comma-separated").setRequired(true)))
      .addSubcommand((s: any) => s.setName("memory").setDescription("View and manage your Nova memories"))
      .addSubcommand((s: any) => s.setName("forget").setDescription("Clear all your Nova memories"))
      .addSubcommand((s: any) => s.setName("bond").setDescription("View your Nova bond level, XP, and streak"))
      .addSubcommand((s: any) => s.setName("quests").setDescription("View your daily Nova quests and progress"))
      .addSubcommand((s: any) => s.setName("hub").setDescription("View your Nova hub panel"))
      .addSubcommand((s: any) => s.setName("riddle").setDescription("Ask Nova for a riddle"))
      .addSubcommand((s: any) => s.setName("fortune").setDescription("Ask Nova for a fortune"))
      .addSubcommand((s: any) => s.setName("rate").setDescription("Have Nova rate something").addStringOption((o: any) => o.setName("thing").setDescription("Thing to rate").setRequired(true)))
      .addSubcommand((s: any) => s.setName("story").setDescription("Ask Nova for a story").addStringOption((o: any) => o.setName("prompt").setDescription("Story prompt").setRequired(true)))
      .addSubcommand((s: any) => s.setName("would-you-rather").setDescription("Nova's would-you-rather question").addStringOption((o: any) => o.setName("a").setDescription("Option A").setRequired(true)).addStringOption((o: any) => o.setName("b").setDescription("Option B").setRequired(true)))
      .addSubcommand((s: any) => s.setName("20q").setDescription("Play 20 questions with Nova"))
      .addSubcommand((s: any) => s.setName("roast").setDescription("Ask Nova for a gentle roast of yourself"))
      .addSubcommand((s: any) => s.setName("gift").setDescription("Give Nova a gift").addStringOption((o: any) => o.setName("item").setDescription("Gift item").setRequired(true).addChoices(
        { name: "Fish", value: "fish" },
        { name: "Cake", value: "cake" },
        { name: "Gems", value: "gems" },
        { name: "Flowers", value: "flowers" },
        { name: "Book", value: "book" },
      )))
      .addSubcommand((s: any) => s.setName("outfits").setDescription("View Nova's outfits"));
    return b;
  })(),
  module: "nova",
  staffLevel: "admin",
  defer: "ephemeral",
  async execute(ctx: CommandContext): Promise<void> {
    const interaction = ctx.interaction as any;
    const t = ctx.t as (key: string, params?: Record<string, unknown>) => string;
    const guild = interaction.guild;
    if (!guild) {
      await interaction.editReply({ content: t("nova:error.notInServer") });
      return;
    }
    const subcommand = interaction.options.getSubcommand();

    if (subcommand === "persona") {
      const persona = interaction.options.getString("persona", true);
      let custom: string | null = null;
      if (persona === "custom") {
        custom = interaction.options.getString("custom") ?? null;
      }
      await prisma.companionConfig.upsert({
        where: { guildId: guild.id },
        create: { guildId: guild.id, persona, customPersona: custom },
        update: { persona, customPersona: custom },
      });
      await interaction.editReply({ content: t("nova:persona.set", { persona }) });
      return;
    }

    if (subcommand === "channels") {
      const raw = interaction.options.getString("channels", true);
      const channels = raw.split(",").map((s: string) => s.trim()).filter((s: string) => s.length > 0);
      await prisma.companionConfig.upsert({
        where: { guildId: guild.id },
        create: { guildId: guild.id, channels },
        update: { channels },
      });
      await interaction.editReply({ content: t("nova:channels.set", { count: channels.length }) });
      return;
    }

    // Memory and forget subcommands use staffLevel "none" — handled by checking subcommand
    const userId = interaction.user.id;

    if (subcommand === "memory") {
      const memories = await novaRepository.getMemories(guild.id, userId);
      if (memories.length === 0) {
        await interaction.editReply({ content: t("nova:memory.empty") });
        return;
      }

      // Build embed with facts and delete buttons
      const lines = memories.map((m: MemoryFact, i: number) => `${i + 1}. ${m.fact} (ID: ${m.id})`);

      const rows: ActionRowBuilder<ButtonBuilder>[] = [];
      for (let i = 0; i < memories.length; i += 5) {
        const row = new ActionRowBuilder<ButtonBuilder>();
        const chunk = memories.slice(i, i + 5);
        for (const mem of chunk) {
          row.addComponents(
            new ButtonBuilder()
              .setCustomId(`nova:memory:delete:${mem.id}`)
              .setLabel(t("nova:memory.deleteBtn", { fact: mem.fact.slice(0, 80) }))
              .setStyle(ButtonStyle.Danger),
          );
        }
        rows.push(row);
      }

      const msg = await interaction.editReply({
        content: t("nova:memory.list", { memoryText: lines.join("\n") }),
        components: rows,
      });

      // Wait for button interactions
      const collector = msg.createMessageComponentCollector({
        componentType: ComponentType.Button,
        filter: (i: ButtonInteraction) => i.user.id === userId && i.customId.startsWith("nova:memory:delete:"),
        time: 60_000,
      });

      collector.on("collect", async (i: ButtonInteraction) => {
        const parts = i.customId.split(":");
        const memoryId = parts[3] ? parseInt(parts[3], 10) : NaN;
        if (Number.isNaN(memoryId)) {
          await i.update({ content: t("nova:memory.notFound"), components: [] });
          collector.stop();
          return;
        }
        const deleted = await novaRepository.deleteMemory(guild.id, userId, memoryId);
        if (deleted) {
          await i.update({ content: t("nova:memory.deleted", { factId: memoryId }), components: [] });
        } else {
          await i.update({ content: t("nova:memory.notFound"), components: [] });
        }
        collector.stop();
      });

      collector.on("end", async (_collected: unknown, reason: string) => {
        if (reason === "time") {
          try {
            await msg.edit({ components: [] });
          } catch {
            // Message may have been deleted
          }
        }
      });
      return;
    }

    if (subcommand === "forget") {
      const count = await novaRepository.clearMemories(guild.id, userId);
      await interaction.editReply({ content: t("nova:forget.cleared", { count }) });
      return;
    }

    if (subcommand === "bond") {
      const bond = await gamificationRepository.getBond(guild.id, userId);
      const level = bond?.bondLevel ?? 0;
      const xp = bond?.bondXp ?? 0;
      const streak = bond?.streakDays ?? 0;
      const unlocks = getBondUnlocks(level);
      await interaction.editReply({
        content: t("nova:bond.view", {
          level,
          xp,
          streak,
          unlocks: unlocks.length > 0 ? unlocks.join(", ") : t("nova:bond.noUnlocks"),
        }),
      });
      return;
    }

    if (subcommand === "quests") {
      const today = new Date().toISOString().slice(0, 10);
      const quests = await gamificationRepository.getQuests(guild.id, userId, today);
      if (quests.length === 0) {
        await interaction.editReply({ content: t("nova:quest.none") });
        return;
      }
      const lines = quests.map((q) => {
        const template = QUEST_TEMPLATES.find((tpl) => tpl.key === q.key);
        const description = template?.description ?? q.key;
        const bar = formatQuestProgress(q.progress, q.target);
        const status = q.completed ? t("nova:quest.done") : "";
        const parts = [`${description} — ${bar}`];
        if (template) {
          const rewards: string[] = [];
          if (template.rewardRep > 0) rewards.push(t("nova:quest.rewardRep", { rep: template.rewardRep }));
          if (template.rewardCoins > 0n) rewards.push(t("nova:quest.rewardCoins", { coins: template.rewardCoins.toString() }));
          if (rewards.length > 0) parts.push(`(${rewards.join(", ")})`);
        }
        return `${parts.join(" ")} ${status}`.trimEnd();
      });
      await interaction.editReply({ content: `${t("nova:quest.title")}\n${lines.join("\n")}` });
      return;
    }

    if (subcommand === "hub") {
      const userId = interaction.user.id;
      const bond = await gamificationRepository.getBond(guild.id, userId);
      const bondLevel = bond?.bondLevel ?? 0;
      const bondXp = bond?.bondXp ?? 0;
      const streakDays = bond?.streakDays ?? 0;

      // Pick a mood — default to happy; could be server-activity based in future
      const mood: Mood = "happy";
      const hub = buildNovaHubData(mood, bondLevel, bondXp, streakDays);
      const { embed, rows } = buildPanel(
        {
          color: "brand",
          title: t("nova:hub.title", { level: bondLevel, streak: streakDays }),
          description: hub.greeting,
          thumbnailUrl: hub.portraitUrl,
          actions: [
            { label: t("nova:hub.buttons.chat"), customId: "nova:hub:chat", emoji: "💬" },
            { label: t("nova:hub.buttons.play"), customId: "nova:hub:play", emoji: "🎲" },
            { label: t("nova:hub.buttons.quests"), customId: "nova:hub:quests", emoji: "📋" },
            { label: t("nova:hub.buttons.gift"), customId: "nova:hub:gift", emoji: "🎁" },
            { label: t("nova:hub.buttons.memories"), customId: "nova:hub:memories", emoji: "🧠" },
            { label: t("nova:hub.buttons.outfits"), customId: "nova:hub:outfits", emoji: "👗" },
            { label: t("nova:hub.buttons.diary"), customId: "nova:hub:diary", emoji: "📔" },
          ],
        },
        ctx.t,
      );
      await interaction.editReply({ embeds: [embed], components: rows });
      return;
    }

    // ───────────────────────────── Fun commands (§41.6) ─────────────────────────────
    async function runFun(systemPrompt: string, userContent: string): Promise<string> {
      const request: AIRequest = {
        feature: "chat",
        guildId: guild.id,
        userId: interaction.user.id,
        model: "chat",
        system: systemPrompt,
        contents: [{ type: "text", text: userContent }],
      };
      const result = await generate(aiDeps, request);
      if (result.ok) {
        return capReply(result.text ?? "")[0] ?? result.text ?? t("nova:error.unknownSubcommand");
      }
      return t("nova:error.unknownSubcommand");
    }

    if (subcommand === "riddle") {
      const reply = await runFun("You are Nova.", buildRiddlePrompt());
      await interaction.editReply({ content: t("nova:fun.riddle", { riddle: reply }) });
      return;
    }

    if (subcommand === "fortune") {
      const reply = await runFun("You are Nova.", buildFortunePrompt());
      await interaction.editReply({ content: t("nova:fun.fortune", { fortune: reply }) });
      return;
    }

    if (subcommand === "rate") {
      const thing = interaction.options.getString("thing", true);
      const reply = await runFun("You are Nova.", buildRatePrompt(thing));
      await interaction.editReply({ content: t("nova:fun.rate", { thing, rating: reply }) });
      return;
    }

    if (subcommand === "story") {
      const prompt = interaction.options.getString("prompt", true);
      const reply = await runFun("You are Nova.", buildStoryPrompt(prompt));
      await interaction.editReply({ content: t("nova:fun.story", { story: reply }) });
      return;
    }

    if (subcommand === "would-you-rather") {
      const a = interaction.options.getString("a", true);
      const b = interaction.options.getString("b", true);
      const reply = await runFun("You are Nova.", buildWouldYouRatherPrompt(a, b));
      await interaction.editReply({ content: t("nova:fun.wouldYouRather", { question: reply }) });
      return;
    }

    if (subcommand === "20q") {
      const reply = await runFun("You are Nova.", buildTwentyQuestionsPrompt());
      await interaction.editReply({ content: t("nova:fun.twentyQuestions", { hint: reply }) });
      return;
    }

    if (subcommand === "roast") {
      const userName = interaction.user.displayName ?? interaction.user.username;
      const reply = await runFun("You are Nova.", buildRoastPrompt(userName));
      await interaction.editReply({ content: t("nova:fun.roast", { roast: reply }) });
      return;
    }

    // ───────────────────────────── Gift (§41.6) ─────────────────────────────
    if (subcommand === "gift") {
      const item = interaction.options.getString("item", true);
      const userId = interaction.user.id;
      const today = new Date().toISOString().slice(0, 10);
      const giftKey = `nova:gifts:${guild.id}:${userId}:${today}`;
      const giftsToday = Number(await aiDeps.redisGet(giftKey)) || 0;
      if (!canGiveGift(giftsToday)) {
        await interaction.editReply({ content: t("nova:gift.limitReached") });
        return;
      }
      const { bondXp, reaction } = processGift(item);
      await gamificationRepository.addBondXp(guild.id, userId, bondXp);
      await aiDeps.redisIncr(giftKey, 86_400);
      await interaction.editReply({ content: t("nova:gift.given", { item, reaction, xp: bondXp }) });
      return;
    }

    // ───────────────────────────── Outfits (§41.6) ─────────────────────────────
    if (subcommand === "outfits") {
      const outfits = getOutfitOptions();
      const lines = outfits.map((o) => `- ${o.name}: ${o.description}`).join("\n");
      await interaction.editReply({ content: t("nova:outfit.list", { outfits: lines }) });
      return;
    }

    await interaction.editReply({ content: t("nova:error.unknownSubcommand") });
  },
};
