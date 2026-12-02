// §26 Shopkeeper idle tycoon — module wiring: /shop-game command + owner-gated
// panel buttons. Pure math lives in service.ts; this file is discord.js + DB glue.
//
// All state changes run inside a serializable transaction (repository.transact)
// so concurrent interactions cannot double-spend goods or coins (§26.10).
// customId = shopkeeper:<action>:<args...>; args are NEVER trusted — the owner
// id is re-checked and every key/order is re-validated against game-data / save.
import * as gameData from "@modest/game-data";
import { client } from "../../client.js";
import { Events, EmbedBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle } from "discord.js";
import type { Message } from "discord.js";
import { registerCommand } from "../../core/commandRegistry.js";
import { COLORS } from "../../core/reply.js";
import { translate } from "@modest/i18n";
import { shopkeeperCommand } from "./commands/shopkeeper.js";
import { shopkeeperRepository as repo } from "./repository.js";
import type { ShopkeeperConfig, ShopkeeperSave } from "./schemas.js";
import {
  applyPrestige,
  bulkCost,
  canCompleteOrder,
  clickPower,
  computeProduction,
  computeSale,
  dailyMarket,
  dayKey,
  formatGoods,
  generateOrders,
  isProducerUnlocked,
  maxAffordable,
  orderExpired,
  orderPayout,
  prestigeGain,
  producerCost,
  productionRate,
  sellPrice,
  themeInfo,
  upgradeRequirementMet,
} from "./service.js";

registerCommand(shopkeeperCommand, import.meta.url);

// game-data export is added by the lead; cast keeps this file typechecking meanwhile.
const CONFIG = (gameData as unknown as { shopkeeperData: ShopkeeperConfig }).shopkeeperData;
const PREFIX = "shopkeeper:";
const MAX_PRODUCERS_PER_VIEW = 4;
const MAX_UPGRADES_PER_VIEW = 4;

interface Ctx {
  interaction: any;
  guildId: string;
  userId: string;
  t: (_key: string, _params?: Record<string, unknown>) => string;
}

// ───────────────────────────── helpers ─────────────────────────────

function currentDay(): string {
  return dayKey(new Date());
}

function marketFor(guildId: string): number {
  return dailyMarket(guildId, currentDay());
}

/** Ensure today's orders exist (regenerate on a new UTC day). Pure transform. */
function ensureOrders(save: ShopkeeperSave, guildId: string, now: number): ShopkeeperSave {
  const today = currentDay();
  if (save.orderDay !== today || save.orders.length === 0) {
    return { ...save, orderDay: today, orders: generateOrders(guildId, today, CONFIG) };
  }
  // Mark any past-window active orders as expired (goods already reserved stay
  // reserved until the player interacts; we surface them as expired).
  void now;
  return save;
}

function mainButtons(ownerId: string, save: ShopkeeperSave) {
  const prestige = prestigeGain(save.lifetimeEarned, save.prestigeStars);
  const rows: ActionRowBuilder<ButtonBuilder>[] = [];
  const mk = (action: string, label: string, style = ButtonStyle.Secondary) =>
    new ButtonBuilder().setCustomId(`${PREFIX}${action}:${ownerId}`).setLabel(label).setStyle(style);
  rows.push(
    new ActionRowBuilder<ButtonBuilder>().addComponents(
      mk("bake", "🥐 Bake!", ButtonStyle.Success),
      mk("sell", "💰 Sell all", ButtonStyle.Primary),
      mk("buildings", "🏗️ Buildings"),
    ),
  );
  const second = [mk("upgrades", "⬆️ Upgrades"), mk("orders", "📦 Orders")];
  if (prestige > 0) second.push(mk("prestige", `⭐ Prestige (+${prestige})`, ButtonStyle.Primary));
  rows.push(new ActionRowBuilder<ButtonBuilder>().addComponents(...second));
  return rows;
}

function homeButton(ownerId: string): ActionRowBuilder<ButtonBuilder> {
  return new ActionRowBuilder<ButtonBuilder>().addComponents(
    new ButtonBuilder().setCustomId(`${PREFIX}home:${ownerId}`).setLabel("🏠 Back").setStyle(ButtonStyle.Secondary),
  );
}

// ───────────────────────────── renderers ─────────────────────────────

function renderMain(save: ShopkeeperSave, coins: bigint, now: number, t: Ctx["t"]) {
  const info = themeInfo(save.theme, CONFIG);
  const rate = productionRate(save, CONFIG);
  const market = marketFor(save.guildId);
  const price = sellPrice(save, CONFIG, market);
  const prod = computeProduction(save, now, CONFIG);
  const stars = save.prestigeStars;
  const embed = new EmbedBuilder()
    .setTitle(`${info.goodsEmoji} ${info.name} — ${t("shopkeeper:panel:title", { shop: info.name })}`)
    .setColor(COLORS.info)
    .addFields(
      { name: t("shopkeeper:panel:goods"), value: `${formatGoods(prod.goods)} ${info.goodsEmoji}`, inline: true },
      { name: t("shopkeeper:panel:production"), value: t("shopkeeper:panel:perSecond", { rate: formatGoods(rate) }), inline: true },
      { name: t("shopkeeper:panel:coins"), value: `${formatGoods(Number(coins))} 🪙`, inline: true },
      {
        name: t("shopkeeper:panel:market"),
        value: `${market.toFixed(2)}× · ${price.toFixed(3)}/good`,
        inline: true,
      },
    );
  if (stars > 0) {
    embed.addFields({
      name: t("shopkeeper:panel:prestige", { stars, bonus: (stars * 2).toFixed(0) }),
      value: "",
      inline: false,
    });
  }
  return { embeds: [embed], components: mainButtons(save.userId, save) };
}

function renderBuildings(save: ShopkeeperSave, coins: bigint, t: Ctx["t"]) {
  const unlocked = CONFIG.producers.filter((p) => isProducerUnlocked(p, save));
  const shown = unlocked.slice(0, MAX_PRODUCERS_PER_VIEW);
  const rows: ActionRowBuilder<ButtonBuilder>[] = [];
  for (const p of shown) {
    const owned = save.buildings[p.key] ?? 0;
    const mk = (k: string, label: string) =>
      new ButtonBuilder()
        .setCustomId(`${PREFIX}buy:${save.userId}:${p.key}:${k}`)
        .setLabel(label)
        .setStyle(ButtonStyle.Primary);
    rows.push(
      new ActionRowBuilder<ButtonBuilder>().addComponents(
        new ButtonBuilder()
          .setCustomId(`${PREFIX}noop:${save.userId}`)
          .setLabel(`${p.emoji} ${p.name} (${owned})`)
          .setStyle(ButtonStyle.Secondary)
          .setDisabled(true),
        mk("1", `×1 · ${formatGoods(producerCost(p.baseCost, owned))}`),
        mk("10", `×10 · ${formatGoods(bulkCost(p.baseCost, owned, 10))}`),
        mk("max", `max ${maxAffordable(p.baseCost, owned, coins)}`),
      ),
    );
  }
  rows.push(homeButton(save.userId));
  const embed = new EmbedBuilder()
    .setTitle(t("shopkeeper:panel:buildings"))
    .setColor(COLORS.info)
    .setDescription(
      shown
        .map((p) => {
          const owned = save.buildings[p.key] ?? 0;
          return `${p.emoji} **${p.name}** — ${owned} owned · next ${formatGoods(producerCost(p.baseCost, owned))} coins`;
        })
        .join("\n"),
    );
  return { embeds: [embed], components: rows };
}

function renderUpgrades(save: ShopkeeperSave, t: Ctx["t"]) {
  const owned = new Set(save.upgrades);
  const available = CONFIG.upgrades.filter((u) => !owned.has(u.key)).slice(0, MAX_UPGRADES_PER_VIEW);
  const rows: ActionRowBuilder<ButtonBuilder>[] = [];
  for (const u of available) {
    const met = upgradeRequirementMet(u, save);
    rows.push(
      new ActionRowBuilder<ButtonBuilder>().addComponents(
        new ButtonBuilder()
          .setCustomId(`${PREFIX}noop:${save.userId}`)
          .setLabel(`${u.name} — ${formatGoods(u.cost)} coins`)
          .setStyle(ButtonStyle.Secondary)
          .setDisabled(true),
        new ButtonBuilder()
          .setCustomId(`${PREFIX}buyupgrade:${save.userId}:${u.key}`)
          .setLabel(met ? "Buy" : "🔒")
          .setStyle(met ? ButtonStyle.Primary : ButtonStyle.Secondary)
          .setDisabled(!met),
      ),
    );
  }
  rows.push(homeButton(save.userId));
  const embed = new EmbedBuilder()
    .setTitle(t("shopkeeper:panel:upgrades"))
    .setColor(COLORS.info)
    .setDescription(available.length ? available.map((u) => `**${u.name}** — ${u.description}`).join("\n") : t("shopkeeper:error:maxed"));
  return { embeds: [embed], components: rows };
}

function renderOrders(save: ShopkeeperSave, now: number, t: Ctx["t"]) {
  const info = themeInfo(save.theme, CONFIG);
  const price = sellPrice(save, CONFIG, marketFor(save.guildId));
  const rows: ActionRowBuilder<ButtonBuilder>[] = [];
  const lines: string[] = [];
  for (const o of save.orders) {
    const hours = Math.round(o.timeLimitSeconds / 3600);
    let label: string;
    let button: ButtonBuilder | null = null;
    if (o.status === "available") {
      label = `📦 ${o.templateName}`;
      button = new ButtonBuilder().setCustomId(`${PREFIX}accept:${save.userId}:${o.id}`).setLabel("Accept").setStyle(ButtonStyle.Success);
    } else if (o.status === "active" && !orderExpired(o, now)) {
      label = `⏳ ${o.templateName}`;
      button = new ButtonBuilder().setCustomId(`${PREFIX}complete:${save.userId}:${o.id}`).setLabel("Complete").setStyle(ButtonStyle.Primary);
    } else {
      label = o.status === "completed" ? `✅ ${o.templateName}` : `⌛ ${o.templateName}`;
    }
    lines.push(`${label} — ${t("shopkeeper:orders:deliver", { goods: formatGoods(o.goods), goodsLabel: info.goodsLabel, hours, bonus: o.bonusMultiplier })}`);
    if (button) {
      rows.push(new ActionRowBuilder<ButtonBuilder>().addComponents(button));
    }
  }
  rows.push(homeButton(save.userId));
  const embed = new EmbedBuilder()
    .setTitle(t("shopkeeper:orders:title"))
    .setColor(COLORS.info)
    .setDescription(lines.join("\n") || t("shopkeeper:error:orderNone"))
    .setFooter({ text: `${price.toFixed(3)} coins/good` });
  return { embeds: [embed], components: rows };
}

// ───────────────────────────── open / refresh ─────────────────────────────

async function refresh(ctx: Ctx, payload: { embeds: unknown[]; components: unknown[] }) {
  const message = (await ctx.interaction.editReply({
    embeds: payload.embeds as any,
    components: payload.components as any,
    allowedMentions: { parse: [] },
  })) as Message;
  return message;
}

/** Open (or create) the caller's shop, applying offline production atomically. */
export async function openShop(ctx: Ctx): Promise<void> {
  const now = Date.now();
  const save = await repo.transact(async (tx) => {
    let s = await repo.getSaveTx(tx, ctx.guildId, ctx.userId);
    if (!s) {
      s = {
        guildId: ctx.guildId,
        userId: ctx.userId,
        theme: "bakery",
        goods: 0,
        buildings: {},
        upgrades: [],
        lifetimeEarned: 0,
        prestigeStars: 0,
        lastTickAt: now,
        clicks: 0,
        orders: [],
        orderDay: "",
      };
    }
    s = ensureOrders(s, ctx.guildId, now);
    const prod = computeProduction(s, now, CONFIG);
    s = { ...s, goods: prod.goods, lastTickAt: prod.lastTickAt };
    return repo.upsertSaveTx(tx, s);
  });
  const coins = await repo.getCoins(ctx.guildId, ctx.userId);
  await refresh(ctx, renderMain(save, coins, now, ctx.t));
}

/** Read-only shop card for another player (§26.8 Visit). */
export async function renderReadOnly(ctx: {
  interaction: any;
  guildId: string;
  ownerId: string;
  t: Ctx["t"];
}): Promise<void> {
  const save = await repo.getSave(ctx.guildId, ctx.ownerId);
  if (!save) {
    await ctx.interaction.editReply({ content: ctx.t("shopkeeper:error:noSave"), allowedMentions: { parse: [] } });
    return;
  }
  const coins = await repo.getCoins(ctx.guildId, ctx.ownerId);
  const info = themeInfo(save.theme, CONFIG);
  const prod = computeProduction(save, Date.now(), CONFIG);
  const embed = new EmbedBuilder()
    .setTitle(`${info.goodsEmoji} ${info.name}`)
    .setColor(COLORS.info)
    .addFields(
      { name: ctx.t("shopkeeper:panel:goods"), value: `${formatGoods(prod.goods)} ${info.goodsEmoji}`, inline: true },
      { name: ctx.t("shopkeeper:panel:production"), value: ctx.t("shopkeeper:panel:perSecond", { rate: formatGoods(productionRate(save, CONFIG)) }), inline: true },
      { name: ctx.t("shopkeeper:panel:coins"), value: `${formatGoods(Number(coins))} 🪙`, inline: true },
    );
  await ctx.interaction.editReply({ embeds: [embed], allowedMentions: { parse: [] } });
}

// ───────────────────────────── button router ─────────────────────────────

client.on(Events.InteractionCreate, async (interaction) => {
  if (!interaction.isButton()) return;
  const id = interaction.customId as string;
  if (!id.startsWith(PREFIX)) return;

  const [, action, ...args] = id.split(":");
  const ownerId = args[0];
  // Owner gate: never trust the embedded id.
  if (!ownerId || ownerId !== interaction.user.id) {
    await interaction.reply({ content: "This isn't your shop — only the owner can use these buttons.", ephemeral: true });
    return;
  }

  const guild = interaction.guild;
  if (!guild) return;
  const t = (key: string, params?: Record<string, unknown>) => translate(key, params);
  const ctx: Ctx = { interaction, guildId: guild.id, userId: interaction.user.id, t };

  try {
    await interaction.deferUpdate();
    const now = Date.now();

    switch (action) {
      case "home":
      case "bake":
      case "sell":
      case "buildings":
      case "upgrades":
      case "orders":
      case "prestige": {
        await handleMainAction(ctx, action, now);
        return;
      }
      case "buy": {
        await handleBuy(ctx, args[1], args[2], now);
        return;
      }
      case "buyupgrade": {
        await handleBuyUpgrade(ctx, args[1], now);
        return;
      }
      case "accept": {
        await handleAccept(ctx, args[1], now);
        return;
      }
      case "complete": {
        await handleComplete(ctx, args[1], now);
        return;
      }
      case "noop":
        return;
      default:
        return;
    }
  } catch {
    await interaction
      .editReply({ content: "Something went wrong updating your shop.", allowedMentions: { parse: [] } })
      .catch(() => null);
  }
});

async function handleMainAction(ctx: Ctx, action: string, now: number) {
  if (action === "buildings" || action === "upgrades" || action === "orders") {
    const save = await repo.getSave(ctx.guildId, ctx.userId);
    if (!save) return openShop(ctx);
    const coins = await repo.getCoins(ctx.guildId, ctx.userId);
    if (action === "buildings") return refresh(ctx, renderBuildings(save, coins, ctx.t));
    if (action === "upgrades") return refresh(ctx, renderUpgrades(save, ctx.t));
    return refresh(ctx, renderOrders(save, now, ctx.t));
  }

  if (action === "prestige") {
    const save = await repo.transact(async (tx) => {
      let s = await repo.getSaveTx(tx, ctx.guildId, ctx.userId);
      if (!s) return null;
      s = ensureOrders(s, ctx.guildId, now);
      const prod = computeProduction(s, now, CONFIG);
      s = { ...s, goods: prod.goods, lastTickAt: prod.lastTickAt };
      if (prestigeGain(s.lifetimeEarned, s.prestigeStars) <= 0) return s;
      return repo.upsertSaveTx(tx, applyPrestige(s, now));
    });
    if (!save) return openShop(ctx);
    const coins = await repo.getCoins(ctx.guildId, ctx.userId);
    return refresh(ctx, renderMain(save, coins, now, ctx.t));
  }

  // bake / sell / home all accrue production first, then act, atomically.
  const result = await repo.transact(async (tx) => {
    let s = await repo.getSaveTx(tx, ctx.guildId, ctx.userId);
    if (!s) return { kind: "missing" as const };
    s = ensureOrders(s, ctx.guildId, now);
    const prod = computeProduction(s, now, CONFIG);
    s = { ...s, goods: prod.goods, lastTickAt: prod.lastTickAt };

    if (action === "bake") {
      const gain = clickPower(s, CONFIG);
      s = { ...s, goods: s.goods + gain, clicks: s.clicks + 1 };
      await repo.upsertSaveTx(tx, s);
      return { kind: "bake" as const, gain };
    }
    if (action === "sell") {
      const price = sellPrice(s, CONFIG, marketFor(ctx.guildId));
      const coins = computeSale(s.goods, price);
      if (coins > 0n) {
        await repo.creditCoinsTx(tx, ctx.guildId, ctx.userId, coins, "shop_sale", "shop");
        s = { ...s, goods: 0, lifetimeEarned: s.lifetimeEarned + Number(coins) };
      } else {
        s = { ...s, goods: 0 };
      }
      await repo.upsertSaveTx(tx, s);
      return { kind: "sell" as const, coins, sold: prod.goods };
    }
    await repo.upsertSaveTx(tx, s);
    return { kind: "home" as const };
  });

  if (result.kind === "missing") return openShop(ctx);
  const coins = await repo.getCoins(ctx.guildId, ctx.userId);
  const save = (await repo.getSave(ctx.guildId, ctx.userId))!;
  void result;
  return refresh(ctx, renderMain(save, coins, now, ctx.t));
}

async function handleBuy(ctx: Ctx, producerKey: string | undefined, kRaw: string | undefined, now: number) {
  const producer = CONFIG.producers.find((p) => p.key === producerKey);
  if (!producer) return openShop(ctx);
  const k = kRaw === "max" ? "max" : kRaw === "10" ? 10 : 1;

  const outcome = await repo.transact(async (tx) => {
    let s = await repo.getSaveTx(tx, ctx.guildId, ctx.userId);
    if (!s) return { kind: "missing" as const };
    s = ensureOrders(s, ctx.guildId, now);
    const prod = computeProduction(s, now, CONFIG);
    s = { ...s, goods: prod.goods, lastTickAt: prod.lastTickAt };
    if (!isProducerUnlocked(producer, s)) return { kind: "locked" as const, save: s };

    const owned = s.buildings[producer.key] ?? 0;
    const coins = await repo.getCoins(ctx.guildId, ctx.userId);
    const count = k === "max" ? maxAffordable(producer.baseCost, owned, coins) : k;
    if (count <= 0) return { kind: "poor" as const, save: s };
    const cost = bulkCost(producer.baseCost, owned, count);
    const paid = await repo.debitCoinsTx(tx, ctx.guildId, ctx.userId, BigInt(cost), "shop_buy", producer.key);
    if (!paid) return { kind: "poor" as const, save: s };
    s = { ...s, buildings: { ...s.buildings, [producer.key]: owned + count } };
    await repo.upsertSaveTx(tx, s);
    return { kind: "bought" as const, count, cost, save: s };
  });

  if (outcome.kind === "missing") return openShop(ctx);
  const coins = await repo.getCoins(ctx.guildId, ctx.userId);
  const save = outcome.save ?? (await repo.getSave(ctx.guildId, ctx.userId))!;
  if (outcome.kind === "bought") {
    await refresh(ctx, renderBuildings(save, coins, ctx.t));
  } else if (outcome.kind === "poor") {
    await ctx.interaction.editReply({ content: ctx.t("shopkeeper:error:insufficientCoins"), embeds: [], components: renderBuildings(save, coins, ctx.t).components as any, allowedMentions: { parse: [] } });
  } else {
    await refresh(ctx, renderBuildings(save, coins, ctx.t));
  }
}

async function handleBuyUpgrade(ctx: Ctx, upgradeKey: string | undefined, now: number) {
  const upgrade = CONFIG.upgrades.find((u) => u.key === upgradeKey);
  if (!upgrade) return openShop(ctx);

  const outcome = await repo.transact(async (tx) => {
    let s = await repo.getSaveTx(tx, ctx.guildId, ctx.userId);
    if (!s) return { kind: "missing" as const };
    s = ensureOrders(s, ctx.guildId, now);
    const prod = computeProduction(s, now, CONFIG);
    s = { ...s, goods: prod.goods, lastTickAt: prod.lastTickAt };
    if (s.upgrades.includes(upgrade.key)) return { kind: "maxed" as const, save: s };
    if (!upgradeRequirementMet(upgrade, s)) return { kind: "requirement" as const, save: s };
    const paid = await repo.debitCoinsTx(tx, ctx.guildId, ctx.userId, BigInt(upgrade.cost), "shop_buy", upgrade.key);
    if (!paid) return { kind: "poor" as const, save: s };
    s = { ...s, upgrades: [...s.upgrades, upgrade.key] };
    await repo.upsertSaveTx(tx, s);
    return { kind: "bought" as const, save: s };
  });

  if (outcome.kind === "missing") return openShop(ctx);
  const save = outcome.save ?? (await repo.getSave(ctx.guildId, ctx.userId))!;
  return refresh(ctx, renderUpgrades(save, ctx.t));
}

async function handleAccept(ctx: Ctx, orderId: string | undefined, now: number) {
  const outcome = await repo.transact(async (tx) => {
    let s = await repo.getSaveTx(tx, ctx.guildId, ctx.userId);
    if (!s) return { kind: "missing" as const };
    s = ensureOrders(s, ctx.guildId, now);
    const prod = computeProduction(s, now, CONFIG);
    s = { ...s, goods: prod.goods, lastTickAt: prod.lastTickAt };
    const order = s.orders.find((o) => o.id === orderId);
    if (!order || order.status !== "available") return { kind: "bad" as const, save: s, goods: 0 };
    if (s.goods < order.goods) return { kind: "insufficient" as const, save: s };
    // Reserve the goods up-front; completing pays the bonus.
    const orders = s.orders.map((o) =>
      o.id === order.id ? { ...o, status: "active" as const, acceptedAt: now } : o,
    );
    s = { ...s, goods: s.goods - order.goods, orders };
    await repo.upsertSaveTx(tx, s);
    return { kind: "accepted" as const, save: s, goods: order.goods };
  });

  if (outcome.kind === "missing") return openShop(ctx);
  const save = outcome.save ?? (await repo.getSave(ctx.guildId, ctx.userId))!;
  if (outcome.kind === "accepted") {
    const info = themeInfo(save.theme, CONFIG);
    await ctx.interaction.editReply({
      content: ctx.t("shopkeeper:orders:accepted", { goods: formatGoods(outcome.goods), goodsLabel: info.goodsLabel }),
      embeds: [],
      components: renderOrders(save, now, ctx.t).components as any,
      allowedMentions: { parse: [] },
    });
    return;
  }
  return refresh(ctx, renderOrders(save, now, ctx.t));
}

async function handleComplete(ctx: Ctx, orderId: string | undefined, now: number) {
  const outcome = await repo.transact(async (tx) => {
    let s = await repo.getSaveTx(tx, ctx.guildId, ctx.userId);
    if (!s) return { kind: "missing" as const };
    s = ensureOrders(s, ctx.guildId, now);
    const prod = computeProduction(s, now, CONFIG);
    s = { ...s, goods: prod.goods, lastTickAt: prod.lastTickAt };
    const order = s.orders.find((o) => o.id === orderId);
    if (!order) return { kind: "bad" as const, save: s };
    if (order.status === "active" && orderExpired(order, now)) {
      // Return reserved goods, mark expired.
      const orders = s.orders.map((o) => (o.id === order.id ? { ...o, status: "expired" as const } : o));
      s = { ...s, goods: s.goods + order.goods, orders };
      await repo.upsertSaveTx(tx, s);
      return { kind: "expired" as const, save: s, goods: order.goods };
    }
    const check = canCompleteOrder(order, now);
    if (!check.ok) return { kind: "bad" as const, save: s };
    const price = sellPrice(s, CONFIG, marketFor(ctx.guildId));
    const coins = orderPayout(order, price);
    const orders = s.orders.map((o) => (o.id === order.id ? { ...o, status: "completed" as const } : o));
    s = { ...s, orders, lifetimeEarned: s.lifetimeEarned + Number(coins) };
    if (coins > 0n) {
      await repo.creditCoinsTx(tx, ctx.guildId, ctx.userId, coins, "shop_sale", `order:${order.id}`);
    }
    await repo.upsertSaveTx(tx, s);
    return { kind: "completed" as const, save: s, coins };
  });

  if (outcome.kind === "missing") return openShop(ctx);
  const save = outcome.save ?? (await repo.getSave(ctx.guildId, ctx.userId))!;
  if (outcome.kind === "completed") {
    await ctx.interaction.editReply({
      content: ctx.t("shopkeeper:orders:completed", { coins: formatGoods(Number(outcome.coins)) }),
      embeds: [],
      components: renderOrders(save, now, ctx.t).components as any,
      allowedMentions: { parse: [] },
    });
    return;
  }
  if (outcome.kind === "expired") {
    const info = themeInfo(save.theme, CONFIG);
    await ctx.interaction.editReply({
      content: ctx.t("shopkeeper:orders:returned", { goods: formatGoods(outcome.goods), goodsLabel: info.goodsLabel }),
      embeds: [],
      components: renderOrders(save, now, ctx.t).components as any,
      allowedMentions: { parse: [] },
    });
    return;
  }
  return refresh(ctx, renderOrders(save, now, ctx.t));
}