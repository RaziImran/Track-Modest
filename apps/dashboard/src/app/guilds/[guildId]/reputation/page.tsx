import { checkGuildPermission } from "../../../../lib/permissions.js";
import { prisma } from "@modest/db";
import { NextResponse } from "next/dist/server/web/spec-extension/response.js";
import type { CSSProperties } from "react";

interface ReputationPageProps {
  params: Promise<{ guildId: string }>;
}

export default async function ReputationPage({ params }: ReputationPageProps) {
  const { guildId } = await params;
  const check = await checkGuildPermission(guildId);

  if (!check.permitted) {
    if (check.errorResponse?.status === 401) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
      return NextResponse.json({ error: "Not Found" }, { status: 404 });
    }

  // Fetch config
  const config = await prisma.guildConfig.findUnique({
    where: { guildId },
    select: { overrides: true },
  });

  // Fetch level roles
  const levelRoles = await prisma.levelRole.findMany({
    where: { guildId },
    orderBy: { level: "asc" },
  });

  // Fetch rep rules and thresholds from overrides
  const repConfig = (config?.overrides as any)?.reputation || {
    rules: {
      message: { baseXp: 5, cooldownSec: 60, minLength: 10 },
      voice: { xpPerMinute: 10, minMembers: 2 },
      thanks: { repPerThanks: 5, dailyLimit: 10, cooldownSec: 3600 },
      streak: { dailyRep: 10, weeklyBonus: 50 },
      quest: { enabled: true },
      penalty: { warnRep: -10, timeoutRep: -25, banRep: -100 },
    },
    rankThresholds: [
      { name: "Newcomer", minRep: 0, roleId: null },
      { name: "Regular", minRep: 100, roleId: null },
      { name: "Trusted", minRep: 500, roleId: null },
      { name: "Veteran", minRep: 1000, roleId: null },
      { name: "Legend", minRep: 5000, roleId: null },
    ],
    levelRoles: levelRoles.map((lr) => ({ level: lr.level, roleId: lr.roleId })),
    multipliers: {
      booster: 1.5,
      vip: 2.0,
      staff: 1.2,
    },
  };

  // Leaderboard preview (top 10)
  const topMembers = await prisma.member.findMany({
    where: { guildId },
    orderBy: { rep: "desc" },
    take: 10,
    select: { userId: true, rep: true, xp: true, level: true },
  });

  return (
    <div style={styles["page"]}>
      <div style={styles["header"]}>
        <h1 style={styles["heading"]}>Reputation & XP</h1>
        <p style={styles["sub"]}>
          Rules values, rank thresholds, level roles, multipliers, leaderboards
        </p>
      </div>

      <div style={styles["grid"]}>
        {/* Rep Rules */}
        <section style={styles["cardFull"]}>
          <h2 style={styles["cardTitle"]}>Reputation & XP Rules</h2>
          <p style={styles["help"]}>
            Configure how members earn reputation and XP. Values are per-action.
          </p>

          <div style={styles["rulesGrid"]}>
            <div style={styles["ruleCard"]}>
              <h3 style={styles["ruleTitle"]}>💬 Messages</h3>
              <div style={styles["ruleField"]}>
                <label style={styles["label"]}>Base XP per message</label>
                <input
                  type="number"
                  style={styles["input"]}
                  defaultValue={repConfig.rules.message.baseXp}
                  min="1"
                  max="100"
                />
              </div>
              <div style={styles["ruleField"]}>
                <label style={styles["label"]}>Cooldown (seconds)</label>
                <input
                  type="number"
                  style={styles["input"]}
                  defaultValue={repConfig.rules.message.cooldownSec}
                  min="1"
                  max="3600"
                />
              </div>
              <div style={styles["ruleField"]}>
                <label style={styles["label"]}>Minimum length</label>
                <input
                  type="number"
                  style={styles["input"]}
                  defaultValue={repConfig.rules.message.minLength}
                  min="1"
                  max="500"
                />
              </div>
            </div>

            <div style={styles["ruleCard"]}>
              <h3 style={styles["ruleTitle"]}>🔊 Voice</h3>
              <div style={styles["ruleField"]}>
                <label style={styles["label"]}>XP per minute</label>
                <input
                  type="number"
                  style={styles["input"]}
                  defaultValue={repConfig.rules.voice.xpPerMinute}
                  min="1"
                  max="100"
                />
              </div>
              <div style={styles["ruleField"]}>
                <label style={styles["label"]}>Minimum members in VC</label>
                <input
                  type="number"
                  style={styles["input"]}
                  defaultValue={repConfig.rules.voice.minMembers}
                  min="1"
                  max="50"
                />
              </div>
            </div>

            <div style={styles["ruleCard"]}>
              <h3 style={styles["ruleTitle"]}>🙏 Thanks / Rep</h3>
              <div style={styles["ruleField"]}>
                <label style={styles["label"]}>Rep per thanks</label>
                <input
                  type="number"
                  style={styles["input"]}
                  defaultValue={repConfig.rules.thanks.repPerThanks}
                  min="1"
                  max="50"
                />
              </div>
              <div style={styles["ruleField"]}>
                <label style={styles["label"]}>Daily limit per user</label>
                <input
                  type="number"
                  style={styles["input"]}
                  defaultValue={repConfig.rules.thanks.dailyLimit}
                  min="1"
                  max="100"
                />
              </div>
              <div style={styles["ruleField"]}>
                <label style={styles["label"]}>Cooldown (seconds)</label>
                <input
                  type="number"
                  style={styles["input"]}
                  defaultValue={repConfig.rules.thanks.cooldownSec}
                  min="1"
                  max="86400"
                />
              </div>
            </div>

            <div style={styles["ruleCard"]}>
              <h3 style={styles["ruleTitle"]}>🔥 Streaks</h3>
              <div style={styles["ruleField"]}>
                <label style={styles["label"]}>Daily streak rep</label>
                <input
                  type="number"
                  style={styles["input"]}
                  defaultValue={repConfig.rules.streak.dailyRep}
                  min="1"
                  max="100"
                />
              </div>
              <div style={styles["ruleField"]}>
                <label style={styles["label"]}>Weekly bonus</label>
                <input
                  type="number"
                  style={styles["input"]}
                  defaultValue={repConfig.rules.streak.weeklyBonus}
                  min="0"
                  max="500"
                />
              </div>
            </div>

            <div style={styles["ruleCard"]}>
              <h3 style={styles["ruleTitle"]}>🎯 Quests</h3>
              <div style={styles["ruleField"]}>
                <label style={styles["switchLabel"]}>
                  <input
                    type="checkbox"
                    defaultChecked={repConfig.rules.quest.enabled}
                  />
                  <span>Enable daily quests</span>
                </label>
              </div>
            </div>

            <div style={styles["ruleCard"]}>
              <h3 style={styles["ruleTitle"]}>⚠️ Penalties</h3>
              <div style={styles["ruleField"]}>
                <label style={styles["label"]}>Warn rep change</label>
                <input
                  type="number"
                  style={styles["input"]}
                  defaultValue={repConfig.rules.penalty.warnRep}
                  min="-500"
                  max="0"
                />
              </div>
              <div style={styles["ruleField"]}>
                <label style={styles["label"]}>Timeout rep change</label>
                <input
                  type="number"
                  style={styles["input"]}
                  defaultValue={repConfig.rules.penalty.timeoutRep}
                  min="-500"
                  max="0"
                />
              </div>
              <div style={styles["ruleField"]}>
                <label style={styles["label"]}>Ban rep change</label>
                <input
                  type="number"
                  style={styles["input"]}
                  defaultValue={repConfig.rules.penalty.banRep}
                  min="-1000"
                  max="0"
                />
              </div>
            </div>
          </div>
        </section>

        {/* Rank Thresholds */}
        <section style={styles["cardFull"]}>
          <h2 style={styles["cardTitle"]}>Rank Thresholds & Roles</h2>
          <p style={styles["help"]}>
            Define reputation ranks. Members automatically gain roles when reaching
            thresholds (if roleId is set).
          </p>

          <div style={styles["ranksTable"]}>
            <table style={styles["table"]}>
              <thead>
                <tr style={styles["thead"]}>
                  <th style={styles["th"]}>Rank</th>
                  <th style={styles["th"]}>Min Rep</th>
                  <th style={styles["th"]}>Role</th>
                  <th style={styles["th"]}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {repConfig.rankThresholds.map((rank: any, i: number) => (
                  <tr key={i} style={styles["tr"]}>
                    <td style={styles["td"]}>
                      <input
                        type="text"
                        style={styles["rankInput"]}
                        defaultValue={rank.name}
                      />
                    </td>
                    <td style={styles["td"]}>
                      <input
                        type="number"
                        style={styles["rankInput"]}
                        defaultValue={rank.minRep}
                        min="0"
                      />
                    </td>
                    <td style={styles["td"]}>
                      <input
                        type="text"
                        style={styles["rankInput"]}
                        placeholder="Role ID (optional)"
                        defaultValue={rank.roleId || ""}
                      />
                    </td>
                    <td style={styles["td"]}>
                      <button style={styles["btnGhost"]}>Move Up</button>
                      <button style={styles["btnGhost"]}>Move Down</button>
                      <button
                        style={{ ...styles["btnGhost"], color: "#ED4245" }}
                      >
                        Delete
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <button style={styles["btnSecondary"]}>+ Add Rank</button>
        </section>

        {/* Level Roles */}
        <section style={styles["card"]}>
          <h2 style={styles["cardTitle"]}>Level Roles</h2>
          <p style={styles["help"]}>
            Grant roles when members reach specific XP levels. Managed separately
            from reputation ranks.
          </p>

          {levelRoles.length > 0 ? (
            <div style={styles["levelRolesList"]}>
              {levelRoles.map((lr) => (
                <div key={lr.level} style={styles["levelRoleItem"]}>
                  <div style={styles["levelBadge"]}>Lv {lr.level}</div>
                  <div>
                    <code style={styles["code"]}>{lr.roleId}</code>
                  </div>
                  <button style={styles["btnRemove"]}>Remove</button>
                </div>
              ))}
            </div>
          ) : (
            <p style={styles["empty"]}>No level roles configured</p>
          )}

          <div style={styles["addLevelRole"]}>
            <input
              type="number"
              style={styles["levelInput"]}
              placeholder="Level"
              min="1"
              max="100"
            />
            <input
              type="text"
              style={styles["levelInput"]}
              placeholder="Role ID"
            />
            <button style={styles["btnSecondary"]}>Add Level Role</button>
          </div>
        </section>

        {/* Multipliers */}
        <section style={styles["card"]}>
          <h2 style={styles["cardTitle"]}>XP/Rep Multipliers</h2>
          <p style={styles["help"]}>
            Multipliers applied on top of base values for specific member groups.
          </p>
          <div style={styles["multipliersGrid"]}>
            {Object.entries(repConfig.multipliers).map(([key, value]) => (
              <div key={key} style={styles["multiplierCard"]}>
                <div style={styles["multiplierHeader"]}>
                  <span style={styles["multiplierName"]}>
                    {key.charAt(0).toUpperCase() + key.slice(1)}
                  </span>
                  <span style={styles["multiplierValue"]}>{String(value)}x</span>
                </div>
                <input
                  type="range"
                  style={styles["multiplierSlider"]}
                  min="1"
                  max="5"
                  step="0.1"
                  defaultValue={value as number}
                />
                <input
                  type="number"
                  style={styles["multiplierInput"]}
                  defaultValue={value as number}
                  min="1"
                  max="5"
                  step="0.1"
                />
              </div>
            ))}
          </div>
          <p style={styles["settingHelp"]}>
            Add custom multiplier groups in the overrides config.
          </p>
        </section>

        {/* Leaderboard Preview */}
        <section style={styles["cardFull"]}>
          <h2 style={styles["cardTitle"]}>Leaderboard Preview (Top 10)</h2>
          <p style={styles["help"]}>Current top members by reputation.</p>

          {topMembers.length > 0 ? (
            <table style={styles["table"]}>
              <thead>
                <tr style={styles["thead"]}>
                  <th style={styles["th"]}>#</th>
                  <th style={styles["th"]}>User</th>
                  <th style={styles["th"]}>Rep</th>
                  <th style={styles["th"]}>XP</th>
                  <th style={styles["th"]}>Level</th>
                </tr>
              </thead>
              <tbody>
                {topMembers.map((m, i) => (
                  <tr key={m.userId} style={styles["tr"]}>
                    <td style={styles["td"]}>
                      <span style={styles["rankBadge"]}>#{i + 1}</span>
                    </td>
                    <td style={styles["td"]}>
                      <code>{m.userId}</code>
                    </td>
                    <td style={styles["td"]}>
                      <strong>{m.rep.toLocaleString()}</strong>
                    </td>
                    <td style={styles["td"]}>{m.xp.toLocaleString()}</td>
                    <td style={styles["td"]}>{m.level}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <p style={styles["empty"]}>No members tracked yet</p>
          )}
        </section>
      </div>
    </div>
  );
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
  rulesGrid: {
    display: "grid",
    gridTemplateColumns: "repeat(auto-fit, minmax(280px, 1fr))",
    gap: 16,
  },
  ruleCard: {
    background: "#f9fafb",
    border: "1px solid #e5e7eb",
    borderRadius: 8,
    padding: 16,
  },
  ruleTitle: {
    fontSize: 14,
    fontWeight: 600,
    margin: "0 0 12px 0",
    color: "#111827",
  },
  ruleField: {
    marginBottom: 12,
  },
  label: {
    display: "block",
    fontSize: 12,
    fontWeight: 600,
    color: "#374151",
    marginBottom: 4,
  },
  input: {
    width: "100%",
    padding: "8px 10px",
    border: "1px solid #d1d5db",
    borderRadius: 6,
    fontSize: 13,
    boxSizing: "border-box",
  },
  ranksTable: {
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
  rankInput: {
    width: "100%",
    padding: "6px 10px",
    border: "1px solid #d1d5db",
    borderRadius: 6,
    fontSize: 13,
    boxSizing: "border-box",
  },
  levelRolesList: {
    display: "flex",
    flexDirection: "column",
    gap: 8,
    marginBottom: 16,
  },
  levelRoleItem: {
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    padding: "10px 12px",
    background: "#f9fafb",
    borderRadius: 6,
    border: "1px solid #e5e7eb",
  },
  levelBadge: {
    background: "#5865f2",
    color: "#fff",
    fontSize: 12,
    fontWeight: 600,
    padding: "4px 10px",
    borderRadius: 9999,
  },
  code: {
    fontFamily: "monospace",
    fontSize: 12,
    background: "#f3f4f6",
    padding: "2px 6px",
    borderRadius: 4,
  },
  levelInput: {
    padding: "8px 12px",
    border: "1px solid #d1d5db",
    borderRadius: 6,
    fontSize: 13,
  },
  addLevelRole: {
    display: "flex",
    gap: 12,
    flexWrap: "wrap",
  },
  multipliersGrid: {
    display: "grid",
    gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))",
    gap: 16,
  },
  multiplierCard: {
    background: "#f9fafb",
    border: "1px solid #e5e7eb",
    borderRadius: 8,
    padding: 16,
  },
  multiplierHeader: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 12,
  },
  multiplierName: {
    fontSize: 14,
    fontWeight: 600,
    color: "#111827",
  },
  multiplierValue: {
    fontSize: 14,
    fontWeight: 700,
    color: "#5865f2",
  },
  multiplierSlider: {
    width: "100%",
    marginBottom: 8,
  },
  multiplierInput: {
    width: "100%",
    padding: "8px 10px",
    border: "1px solid #d1d5db",
    borderRadius: 6,
    fontSize: 13,
    boxSizing: "border-box",
  },
  settingHelp: {
    margin: "12px 0 0 0",
    fontSize: 12,
    color: "#6b7280",
  },
  switchLabel: {
    display: "flex",
    alignItems: "center",
    gap: 10,
    fontSize: 13,
    color: "#374151",
    cursor: "pointer",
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