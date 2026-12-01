import { checkGuildPermission } from "../../../../lib/permissions.js";
import { prisma } from "@modest/db";
import { NextResponse } from "next/dist/server/web/spec-extension/response.js";
import type { CSSProperties } from "react";

interface ProtectionPageProps {
  params: Promise<{ guildId: string }>;
}

export default async function ProtectionPage({ params }: ProtectionPageProps) {
  const { guildId } = await params;
  const check = await checkGuildPermission(guildId);

  if (!check.permitted) {
    if (check.errorResponse?.status === 401) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
      return NextResponse.json({ error: "Not Found" }, { status: 404 });
    }

  const config = await prisma.guildConfig.findUnique({
    where: { guildId },
    select: {
      sizeTier: true,
      sizeTierLocked: true,
      strictness: true,
      overrides: true,
      channelOverrides: true,
    },
  });

  // Fetch active temporary boost
  const activeBoost = await prisma.temporaryBoost.findFirst({
    where: {
      guildId,
      endsAt: { gt: new Date() },
    },
    orderBy: { endsAt: "desc" },
  });

  const sizeTiers = ["TINY", "SMALL", "MEDIUM", "LARGE", "MASSIVE"] as const;
  const strictnessLevels = ["RELAXED", "BALANCED", "STRICT", "LOCKDOWN"] as const;

  // Resolved values preview (would come from config engine in real implementation)
  const resolvedValues = {
    spam: { maxMessages: 5, intervalSec: 10, action: "timeout" },
    links: { action: "delete", whitelist: [] },
    invites: { action: "delete", allowVanity: true },
    mentions: { max: 5, action: "timeout" },
    caps: { minLength: 10, maxPercent: 70, action: "delete" },
    newlines: { max: 10, action: "delete" },
    zalgo: { action: "delete" },
    emojis: { max: 15, action: "delete" },
    repeated: { max: 3, action: "delete" },
  };

  return (
    <div style={styles["page"]}>
      <div style={styles["header"]}>
        <h1 style={styles["heading"]}>Protection</h1>
        <p style={styles["sub"]}>Size tier, strictness, temporary boost, and channel overrides</p>
      </div>

      <div style={styles["grid"]}>
        {/* Size & Strictness Pickers */}
        <section style={styles["card"]}>
          <h2 style={styles["cardTitle"]}>Size Tier & Strictness</h2>
          <p style={styles["help"]}>
            Size tier sets baseline thresholds. Strictness adjusts sensitivity multipliers.
            Changes take effect immediately.
          </p>

          <div style={styles["pickerRow"]}>
            <div style={styles["picker"]}>
              <label style={styles["label"]}>Size Tier</label>
              <select style={styles["select"]} defaultValue={config?.sizeTier}>
                {sizeTiers.map((tier) => (
                  <option key={tier} value={tier}>
                    {tier}
                  </option>
                ))}
              </select>
              {config?.sizeTierLocked && (
                <p style={styles["lockedNote"]}>🔒 Locked by owner (auto-suggest disabled)</p>
              )}
            </div>

            <div style={styles["picker"]}>
              <label style={styles["label"]}>Strictness</label>
              <select style={styles["select"]} defaultValue={config?.strictness}>
                {strictnessLevels.map((level) => (
                  <option key={level} value={level}>
                    {level}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div style={styles["buttonRow"]}>
            <button style={styles["btnPrimary"]}>Save Configuration</button>
            <button style={styles["btnSecondary"]}>Reset to Defaults</button>
          </div>
        </section>

        {/* Live Preview of Resolved Values */}
        <section style={styles["card"]}>
          <h2 style={styles["cardTitle"]}>Live Preview — Resolved Values</h2>
          <p style={styles["help"]}>
            These are the effective thresholds after size tier and strictness multipliers.
            Channel overrides and temporary boosts are applied on top.
          </p>
          <div style={styles["previewTable"]}>
            <table style={styles["table"]}>
              <thead>
                <tr style={styles["thead"]}>
                  <th style={styles["th"]}>Rule</th>
                  <th style={styles["th"]}>Base Value</th>
                  <th style={styles["th"]}>Effective Value</th>
                  <th style={styles["th"]}>Action</th>
                </tr>
              </thead>
              <tbody>
                {Object.entries(resolvedValues).map(([rule, vals]) => (
                  <tr key={rule} style={styles["tr"]}>
                    <td style={styles["td"]}>
                      <code style={styles["code"]}>{rule}</code>
                    </td>
                    <td style={styles["td"]}>
                      <span style={styles["valueChip"]}>
                        {JSON.stringify(vals).replace(/"/g, "")}
                      </span>
                    </td>
                    <td style={styles["td"]}>
                      <span style={styles["valueChip"]}>
                        {JSON.stringify(vals).replace(/"/g, "")}
                      </span>
                    </td>
                    <td style={styles["td"]}>
                      <span
                        style={{
                          ...styles["badge"],
                          background: actionColor(vals.action as string),
                        }}
                      >
                        {vals.action}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        {/* Temporary Boost */}
        <section style={styles["card"]}>
          <h2 style={styles["cardTitle"]}>Temporary Strictness Boost</h2>
          <p style={styles["help"]}>
            Temporarily increase strictness for a period (e.g., during a raid).
            Auto-expires. Only one active boost at a time.
          </p>

          {activeBoost ? (
            <div style={styles["activeBoost"]}>
              <div style={styles["boostInfo"]}>
                <div style={styles["boostMain"]}>
                  <span style={styles["boostBadge"]}>ACTIVE</span>
                  <strong>Boosted to {activeBoost.strictness}</strong>
                  <span style={styles["boostReason"]}>Reason: {activeBoost.reason}</span>
                  <span style={styles["boostMeta"]}>
                    Started by {activeBoost.startedBy} • Ends{" "}
                    {new Date(activeBoost.endsAt).toLocaleString()}
                  </span>
                </div>
                <button style={styles["btnDanger"]}>End Boost Early</button>
              </div>
            </div>
          ) : (
            <div style={styles["boostForm"]}>
              <div style={styles["formRow"]}>
                <div style={styles["picker"]}>
                  <label style={styles["label"]}>Boost To</label>
                  <select style={styles["select"]}>
                    {strictnessLevels
                      .filter(
                        (l) =>
                          strictnessLevels.indexOf(l) >
                          strictnessLevels.indexOf(config?.strictness as any),
                      )
                      .map((level) => (
                        <option key={level} value={level}>
                          {level}
                        </option>
                      ))}
                  </select>
                </div>
                <div style={styles["picker"]}>
                  <label style={styles["label"]}>Duration</label>
                  <select style={styles["select"]}>
                    <option value="3600">1 hour</option>
                    <option value="7200">2 hours</option>
                    <option value="21600">6 hours</option>
                    <option value="43200">12 hours</option>
                    <option value="86400">24 hours</option>
                  </select>
                </div>
              </div>
              <div style={styles["formRow"]}>
                <div style={styles["pickerFull"]}>
                  <label style={styles["label"]}>Reason</label>
                  <input
                    type="text"
                    style={styles["input"]}
                    placeholder="e.g., Ongoing raid, spam wave"
                  />
                </div>
              </div>
              <button style={styles["btnPrimary"]}>Activate Boost</button>
            </div>
          )}
        </section>

        {/* Channel Overrides */}
        <section style={styles["cardFull"]}>
          <h2 style={styles["cardTitle"]}>Channel Overrides</h2>
          <p style={styles["help"]}>
            Per-channel exemptions or stricter settings. Overrides apply on top of
            global resolved values. Empty = inherit global.
          </p>

          <div style={styles["overridesHeader"]}>
            <button style={styles["btnSecondary"]}>+ Add Channel Override</button>
          </div>

          {config?.channelOverrides &&
          Object.keys(config.channelOverrides as object).length > 0 ? (
            <div style={styles["overridesList"]}>
              {Object.entries(config.channelOverrides as object).map(
                ([channelId, override]) => (
                  <div key={channelId} style={styles["overrideItem"]}>
                    <div style={styles["overrideChannel"]}>
                      <code style={styles["code"]}>#{channelId}</code>
                    </div>
                    <div style={styles["overrideSettings"]}>
                      {override && typeof override === "object" && "strictness" in override && (
                        <span style={styles["chip"]}>
                          Strictness: {(override as any).strictness}
                        </span>
                      )}
                      {override && typeof override === "object" && "exempt" in override && (
                        <span style={styles["chip"]}>
                          Exempt: {(override as any).exempt?.join(", ") || "none"}
                        </span>
                      )}
                    </div>
                    <button style={styles["btnGhost"]}>Edit</button>
                  </div>
                ),
              )}
            </div>
          ) : (
            <p style={styles["empty"]}>No channel overrides configured</p>
          )}
        </section>
      </div>
    </div>
  );
}

function actionColor(action: string): string {
  switch (action) {
    case "delete":
      return "#ED4245";
    case "timeout":
      return "#5865f2";
    case "warn":
      return "#F6A824";
    default:
      return "#6b7280";
  }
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
  pickerRow: {
    display: "flex",
    gap: 16,
    flexWrap: "wrap",
    marginBottom: 16,
  },
  picker: {
    flex: 1,
    minWidth: 200,
  },
  pickerFull: {
    width: "100%",
  },
  label: {
    display: "block",
    fontSize: 13,
    fontWeight: 600,
    color: "#374151",
    marginBottom: 6,
  },
  select: {
    width: "100%",
    padding: "8px 12px",
    border: "1px solid #d1d5db",
    borderRadius: 6,
    fontSize: 14,
    background: "#ffffff",
    color: "#111827",
  },
  lockedNote: {
    margin: "8px 0 0 0",
    fontSize: 12,
    color: "#FAA61A",
  },
  buttonRow: {
    display: "flex",
    gap: 12,
    flexWrap: "wrap",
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
  btnDanger: {
    background: "#ED4245",
    color: "#ffffff",
    border: "none",
    padding: "8px 16px",
    borderRadius: 6,
    fontSize: 13,
    fontWeight: 600,
    cursor: "pointer",
  },
  previewTable: {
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
  code: {
    fontFamily: "monospace",
    fontSize: 12,
    background: "#f3f4f6",
    padding: "2px 6px",
    borderRadius: 4,
  },
  valueChip: {
    fontSize: 11,
    fontFamily: "monospace",
    background: "#f3f4f6",
    padding: "2px 8px",
    borderRadius: 4,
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
  activeBoost: {
    background: "#fef3c7",
    border: "1px solid #fcd34d",
    borderRadius: 8,
    padding: 16,
  },
  boostInfo: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "flex-start",
    gap: 16,
    flexWrap: "wrap",
  },
  boostMain: {
    display: "flex",
    flexDirection: "column",
    gap: 4,
  },
  boostBadge: {
    display: "inline-block",
    background: "#f59e0b",
    color: "#fff",
    fontSize: 11,
    fontWeight: 700,
    padding: "2px 8px",
    borderRadius: 9999,
    width: "fit-content",
  },
  boostReason: {
    fontSize: 13,
    color: "#92400e",
  },
  boostMeta: {
    fontSize: 12,
    color: "#b45309",
  },
  boostForm: {
    display: "flex",
    flexDirection: "column",
    gap: 16,
  },
  formRow: {
    display: "flex",
    gap: 16,
    flexWrap: "wrap",
  },
  input: {
    width: "100%",
    padding: "8px 12px",
    border: "1px solid #d1d5db",
    borderRadius: 6,
    fontSize: 14,
  },
  overridesHeader: {
    display: "flex",
    justifyContent: "flex-end",
    marginBottom: 16,
  },
  overridesList: {
    display: "flex",
    flexDirection: "column",
    gap: 12,
  },
  overrideItem: {
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    padding: 16,
    background: "#f9fafb",
    borderRadius: 8,
    border: "1px solid #e5e7eb",
  },
  overrideChannel: {
    minWidth: 150,
  },
  overrideSettings: {
    display: "flex",
    gap: 8,
    flex: 1,
    flexWrap: "wrap",
  },
  chip: {
    fontSize: 12,
    background: "#e5e7eb",
    color: "#374151",
    padding: "4px 10px",
    borderRadius: 9999,
  },
  empty: {
    color: "#9ca3af",
    fontSize: 14,
    textAlign: "center",
    padding: 20,
  },
};