import { checkGuildPermission } from "../../../../lib/permissions.js";
import { prisma } from "@modest/db";
import { NextResponse } from "next/dist/server/web/spec-extension/response.js";
import type { CSSProperties } from "react";

interface EconomyPageProps {
  params: Promise<{ guildId: string }>;
}

export default async function EconomyPage({ params }: EconomyPageProps) {
  const { guildId } = await params;
  const check = await checkGuildPermission(guildId);

  if (!check.permitted) {
    if (check.errorResponse?.status === 401) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
      return NextResponse.json({ error: "Not Found" }, { status: 404 });
    }

  // Fetch shop items (from overrides or separate model - using overrides for now)
  const config = await prisma.guildConfig.findUnique({
    where: { guildId },
    select: { overrides: true },
  });

  const shopItems = (config?.overrides as any)?.economy?.shop || [
    { id: "role_vip", name: "VIP Role", price: 5000, type: "role", roleId: "123456", description: "Special VIP role with perks" },
    { id: "color_role", name: "Custom Color Role", price: 10000, type: "role", roleId: "789012", description: "Pick your own role color" },
    { id: "nickname", name: "Custom Nickname", price: 2000, type: "nickname", duration: 86400, description: "Change nickname for 24h" },
    { id: "timeout_immune", name: "Timeout Immunity", price: 15000, type: "immunity", duration: 604800, description: "Immune to timeouts for 7 days" },
  ];

  // Fetch game channels
  const gameChannels = (config?.overrides as any)?.economy?.gameChannels || [];

  // Fetch economy totals
  const walletStats = await prisma.wallet.aggregate({
    where: { guildId },
    _sum: { coins: true, bank: true },
    _count: { userId: true },
  });

  const topWallets = await prisma.wallet.findMany({
    where: { guildId },
    orderBy: { coins: "desc" },
    take: 10,
    select: { userId: true, coins: true, bank: true },
  });

  // Game stats
  const gameStats = await prisma.gameStat.groupBy({
    by: ["game"],
    where: { guildId },
    _sum: { wins: true, losses: true, draws: true },
    _count: { userId: true },
  });

  return (
    <div style={styles["page"]}>
      <div style={styles["header"]}>
        <h1 style={styles["heading"]}>Economy & Games</h1>
        <p style={styles["sub"]}>Shop items, game channels, economy totals, leaderboards</p>
      </div>

      <div style={styles["grid"]}>
        {/* Economy Overview */}
        <section style={styles["card"]}>
          <h2 style={styles["cardTitle"]}>Economy Overview</h2>
          <div style={styles["statsGrid"]}>
            <div style={styles["stat"]}>
              <span style={styles["statValue"]}>
                {walletStats._sum.coins ? (Number(walletStats._sum.coins) / 100).toFixed(2) : "0.00"}
              </span>
              <span style={styles["statLabel"]}>Total Coins in Circulation</span>
            </div>
            <div style={styles["stat"]}>
              <span style={styles["statValue"]}>
                {walletStats._sum.bank ? (Number(walletStats._sum.bank) / 100).toFixed(2) : "0.00"}
              </span>
              <span style={styles["statLabel"]}>Total Bank Balance</span>
            </div>
            <div style={styles["stat"]}>
              <span style={styles["statValue"]}>{walletStats._count.userId}</span>
              <span style={styles["statLabel"]}>Active Wallets</span>
            </div>
            <div style={styles["stat"]}>
              <span style={styles["statValue"]}>{shopItems.length}</span>
              <span style={styles["statLabel"]}>Shop Items</span>
            </div>
          </div>
        </section>

        {/* Shop Items */}
        <section style={styles["cardFull"]}>
          <div style={styles["sectionHeader"]}>
            <h2 style={styles["cardTitle"]}>Shop Items</h2>
            <button style={styles["btnPrimary"]}>+ Add Item</button>
          </div>

          {shopItems.length > 0 ? (
            <div style={styles["shopList"]}>
              {shopItems.map((item: any, i: number) => (
                <div key={i} style={styles["shopItem"]}>
                  <div style={styles["shopItemInfo"]}>
                    <div style={styles["shopItemHeader"]}>
                      <strong>{item.name}</strong>
                      <span style={styles["shopPrice"]}>
                        {typeof item.price === "number"
                          ? (item.price / 100).toFixed(2)
                          : item.price} coins
                      </span>
                    </div>
                    <div style={styles["shopItemMeta"]}>
                      <span style={{ ...styles["badge"], background: itemTypeColor(item.type) }}>
                        {item.type}
                      </span>
                      <span style={styles["shopDesc"]}>{item.description}</span>
                      {item.roleId && (
                        <span style={styles["shopRole"]}>Role: <code>{item.roleId}</code></span>
                      )}
                      {item.duration && (
                        <span style={styles["shopDuration"]}>
                          Duration: {formatDuration(item.duration)}
                        </span>
                      )}
                    </div>
                  </div>
                  <div style={styles["shopItemActions"]}>
                    <button style={styles["btnGhost"]}>Edit</button>
                    <button style={{ ...styles["btnGhost"], color: "#ED4245" }}>
                      Delete
                    </button>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <p style={styles["empty"]}>No shop items configured</p>
          )}
        </section>

        {/* Game Channels */}
        <section style={styles["card"]}>
          <h2 style={styles["cardTitle"]}>Game Channels</h2>
          <p style={styles["help"]}>
            Restrict economy games (slots, blackjack, etc.) to specific channels.
          </p>

          {gameChannels.length > 0 ? (
            <ul style={styles["channelList"]}>
              {gameChannels.map((ch: any) => (
                <li key={ch.id} style={styles["channelItem"]}>
                  <code>{`<#${ch.channelId}>`}</code>
                  <span style={styles["channelGames"]}>
                    {ch.games?.join(", ") || "All games"}
                  </span>
                  <button style={styles["btnRemove"]}>Remove</button>
                </li>
              ))}
            </ul>
          ) : (
            <p style={styles["empty"]}>No game channel restrictions — games allowed everywhere</p>
          )}

          <div style={styles["addChannel"]}>
            <input
              type="text"
              style={styles["channelInput"]}
              placeholder="Channel ID"
            />
            <input
              type="text"
              style={styles["channelInput"]}
              placeholder="Games (comma-separated, empty = all)"
            />
            <button style={styles["btnSecondary"]}>Add Channel</button>
          </div>
        </section>

        {/* Economy Totals / Leaderboard */}
        <section style={styles["cardFull"]}>
          <h2 style={styles["cardTitle"]}>Richest Members (Coins)</h2>
          <div style={styles["leaderboardTable"]}>
            <table style={styles["table"]}>
              <thead>
                <tr style={styles["thead"]}>
                  <th style={styles["th"]}>#</th>
                  <th style={styles["th"]}>User</th>
                  <th style={styles["th"]}>Wallet</th>
                  <th style={styles["th"]}>Bank</th>
                  <th style={styles["th"]}>Total</th>
                </tr>
              </thead>
              <tbody>
                {topWallets.map((w, i) => (
                  <tr key={w.userId} style={styles["tr"]}>
                    <td style={styles["td"]}>
                      <span style={styles["rankBadge"]}>#{i + 1}</span>
                    </td>
                    <td style={styles["td"]}>
                      <code>{w.userId}</code>
                    </td>
                    <td style={styles["td"]}>
                      {(Number(w.coins) / 100).toFixed(2)}
                    </td>
                    <td style={styles["td"]}>
                      {(Number(w.bank) / 100).toFixed(2)}
                    </td>
                    <td style={styles["td"]}>
                      <strong>
                        {((Number(w.coins) + Number(w.bank)) / 100).toFixed(2)}
                      </strong>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        {/* Game Statistics */}
        <section style={styles["cardFull"]}>
          <h2 style={styles["cardTitle"]}>Game Statistics</h2>
          <p style={styles["help"]}>Aggregate stats across all members.</p>

          {gameStats.length > 0 ? (
            <div style={styles["gameStatsGrid"]}>
              {gameStats.map((gs) => (
                <div key={gs.game} style={styles["gameStatCard"]}>
                  <h3 style={styles["gameStatTitle"]}>{gs.game}</h3>
                  <div style={styles["gameStatRow"]}>
                    <span>Players: {gs._count.userId}</span>
                    <span>Wins: {gs._sum.wins || 0}</span>
                    <span>Losses: {gs._sum.losses || 0}</span>
                    <span>Draws: {gs._sum.draws || 0}</span>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <p style={styles["empty"]}>No game stats recorded yet</p>
          )}
        </section>

        {/* Idle Tycoon (Shopkeeper) */}
        <section style={styles["card"]}>
          <h2 style={styles["cardTitle"]}>Idle Tycoon (Shopkeeper)</h2>
          <p style={styles["help"]}>Global settings for the shopkeeper idle game.</p>

          <div style={styles["settingGroup"]}>
            <label style={styles["label"]}>Default Theme</label>
            <select style={styles["select"]}>
              <option value="bakery">Bakery</option>
              <option value="cafe">Cafe</option>
              <option value="forge">Forge</option>
              <option value="potion">Potion Shop</option>
            </select>
          </div>

          <div style={styles["settingGroup"]}>
            <label style={styles["switchLabel"]}>
              <input type="checkbox" defaultChecked />
              <span>Enable prestige system</span>
            </label>
          </div>

          <div style={styles["settingGroup"]}>
            <label style={styles["label"]}>Prestige multiplier</label>
            <input type="number" style={styles["input"]} defaultValue="1.5" step="0.1" min="1" max="10" />
          </div>
        </section>
      </div>
    </div>
  );
}

function itemTypeColor(type: string): string {
  switch (type) {
    case "role": return "#5865f2";
    case "nickname": return "#3BA55D";
    case "immunity": return "#ED4245";
    case "consumable": return "#FAA61A";
    default: return "#6b7280";
  }
}

function formatDuration(sec: number): string {
  if (sec >= 86400) return `${sec / 86400}d`;
  if (sec >= 3600) return `${sec / 3600}h`;
  if (sec >= 60) return `${sec / 60}m`;
  return `${sec}s`;
}

const styles: Record<string, CSSProperties> = {
  page: {
    fontFamily:
      "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif",
  },
  header: {
    marginBottom: 24,
  },
  heading: {
    fontSize: 28,
    fontWeight: 600,
    margin: "0 0 4px 0",
    color: "#111827",
  },
  sub: {
    fontSize: 14,
    color: "#6b7280",
    margin: 0,
  },
  grid: {
    display: "flex",
    flexDirection: "column",
    gap: 20,
  },
  card: {
    background: "#ffffff",
    padding: 24,
    borderRadius: 12,
    boxShadow: "0 1px 3px rgba(0,0,0,0.1)",
  },
  cardFull: {
    background: "#ffffff",
    padding: 24,
    borderRadius: 12,
    boxShadow: "0 1px 3px rgba(0,0,0,0.1)",
  },
  cardTitle: {
    fontSize: 18,
    fontWeight: 600,
    margin: "0 0 16px 0",
    color: "#111827",
  },
  help: {
    fontSize: 13,
    color: "#6b7280",
    margin: "0 0 16px 0",
    lineHeight: 1.5,
  },
  sectionHeader: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 16,
  },
  statsGrid: {
    display: "grid",
    gridTemplateColumns: "repeat(2, 1fr)",
    gap: 16,
  },
  stat: {
    textAlign: "center",
    padding: 16,
    background: "#f9fafb",
    borderRadius: 8,
  },
  statValue: {
    display: "block",
    fontSize: 28,
    fontWeight: 700,
    color: "#111827",
    lineHeight: 1,
  },
  statLabel: {
    display: "block",
    fontSize: 12,
    color: "#6b7280",
    marginTop: 4,
  },
  shopList: {
    display: "flex",
    flexDirection: "column",
    gap: 12,
  },
  shopItem: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "flex-start",
    padding: 16,
    background: "#f9fafb",
    border: "1px solid #e5e7eb",
    borderRadius: 8,
  },
  shopItemInfo: {
    flex: 1,
  },
  shopItemHeader: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "baseline",
    marginBottom: 8,
  },
  shopPrice: {
    fontSize: 16,
    fontWeight: 700,
    color: "#5865f2",
  },
  shopItemMeta: {
    display: "flex",
    flexWrap: "wrap",
    gap: 12,
    fontSize: 13,
    color: "#6b7280",
  },
  shopDesc: {
    color: "#374151",
  },
  shopRole: {
    fontFamily: "monospace",
  },
  shopDuration: {},
  shopItemActions: {
    display: "flex",
    gap: 8,
  },
  channelList: {
    listStyle: "none",
    padding: 0,
    margin: "0 0 16px 0",
    display: "flex",
    flexDirection: "column",
    gap: 8,
  },
  channelItem: {
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    padding: "10px 12px",
    background: "#f9fafb",
    border: "1px solid #e5e7eb",
    borderRadius: 6,
  },
  channelGames: {
    fontSize: 13,
    color: "#6b7280",
    margin: "0 16px",
  },
  channelInput: {
    padding: "8px 12px",
    border: "1px solid #d1d5db",
    borderRadius: 6,
    fontSize: 13,
  },
  addChannel: {
    display: "flex",
    gap: 12,
    flexWrap: "wrap",
  },
  leaderboardTable: {
    overflowX: "auto",
  },
  table: {
    width: "100%",
    borderCollapse: "collapse",
    fontSize: 13,
  },
  thead: {
    background: "#f9fafb",
  },
  th: {
    textAlign: "left",
    padding: "8px 12px",
    borderBottom: "1px solid #e5e7eb",
    fontWeight: 600,
    color: "#374151",
    fontSize: 12,
    textTransform: "uppercase",
    letterSpacing: "0.05em",
  },
  tr: {
    borderBottom: "1px solid #f3f4f6",
  },
  td: {
    padding: "10px 12px",
    color: "#374151",
  },
  rankBadge: {
    display: "inline-block",
    width: 28,
    height: 28,
    borderRadius: 9999,
    background: "#f3f4f6",
    color: "#374151",
    fontSize: 12,
    fontWeight: 600,
    textAlign: "center",
    lineHeight: "28px",
  },
  gameStatsGrid: {
    display: "grid",
    gridTemplateColumns: "repeat(auto-fit, minmax(250px, 1fr))",
    gap: 16,
  },
  gameStatCard: {
    background: "#f9fafb",
    border: "1px solid #e5e7eb",
    borderRadius: 8,
    padding: 16,
  },
  gameStatTitle: {
    fontSize: 15,
    fontWeight: 600,
    margin: "0 0 12px 0",
    color: "#111827",
  },
  gameStatRow: {
    display: "flex",
    flexDirection: "column",
    gap: 6,
    fontSize: 13,
    color: "#6b7280",
  },
  settingGroup: {
    marginBottom: 16,
  },
  label: {
    display: "block",
    fontSize: 13,
    fontWeight: 600,
    color: "#374151",
    marginBottom: 6,
  },
  input: {
    width: "100%",
    maxWidth: 300,
    padding: "8px 12px",
    border: "1px solid #d1d5db",
    borderRadius: 6,
    fontSize: 14,
    boxSizing: "border-box",
  },
  select: {
    width: "100%",
    maxWidth: 300,
    padding: "8px 12px",
    border: "1px solid #d1d5db",
    borderRadius: 6,
    fontSize: 14,
    background: "#ffffff",
    color: "#111827",
    boxSizing: "border-box",
  },
  switchLabel: {
    display: "flex",
    alignItems: "center",
    gap: 10,
    fontSize: 14,
    color: "#374151",
    cursor: "pointer",
  },
  badge: {
    display: "inline-block",
    padding: "2px 8px",
    borderRadius: 9999,
    fontSize: 11,
    fontWeight: 600,
    color: "#ffffff",
    textTransform: "uppercase",
  },
  btnPrimary: {
    background: "#5865f2",
    color: "#ffffff",
    border: "none",
    padding: "10px 20px",
    borderRadius: 6,
    fontSize: 14,
    fontWeight: 600,
    cursor: "pointer",
  },
  btnSecondary: {
    background: "#ffffff",
    color: "#374151",
    border: "1px solid #d1d5db",
    padding: "10px 20px",
    borderRadius: 6,
    fontSize: 14,
    fontWeight: 600,
    cursor: "pointer",
  },
  btnGhost: {
    background: "transparent",
    color: "#5865f2",
    border: "none",
    padding: "6px 12px",
    fontSize: 13,
    fontWeight: 500,
    cursor: "pointer",
  },
  btnRemove: {
    background: "transparent",
    color: "#ED4245",
    border: "none",
    padding: "4px 8px",
    fontSize: 12,
    cursor: "pointer",
  },
  empty: {
    color: "#9ca3af",
    fontSize: 14,
    textAlign: "center",
    padding: 20,
  },
};