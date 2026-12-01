import { checkGuildPermission } from "../../../../lib/permissions.js";
import { prisma } from "@modest/db";
import { NextResponse } from "next/dist/server/web/spec-extension/response.js";
import type { CSSProperties } from "react";

interface NovaPageProps {
  params: Promise<{ guildId: string }>;
}

export default async function NovaPage({ params }: NovaPageProps) {
  const { guildId } = await params;
  const check = await checkGuildPermission(guildId);

  if (!check.permitted) {
    if (check.errorResponse?.status === 401) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
      return NextResponse.json({ error: "Not Found" }, { status: 404 });
    }

  // Fetch CompanionConfig
  const companion = await prisma.companionConfig.findUnique({
    where: { guildId },
  });

  // Fetch AI usage stats (30 days)
  const usageStats = await prisma.aIUsage.groupBy({
    by: ["feature"],
    where: {
      guildId,
      createdAt: { gte: new Date(Date.now() - 30 * 24 * 60 * 60 * 1000) },
    },
    _count: { feature: true },
    _sum: { inputTokens: true, outputTokens: true, audioSeconds: true },
  });

  const usageByFeature = new Map(
    usageStats.map((u) => [u.feature, u]),
  );

  // Available personas (from AI-10)
  const personas = [
    { key: "friendly_guide", name: "Friendly Guide", desc: "Helpful, warm, encouraging" },
    { key: "sarcastic_gamer", name: "Sarcastic Gamer", desc: "Witty, gaming-focused, meme-aware" },
    { key: "wise_mentor", name: "Wise Mentor", desc: "Thoughtful, philosophical, patient" },
    { key: "anime_mascot", name: "Anime Mascot", desc: "Cute, energetic, expressive" },
    { key: "pirate", name: "Pirate Captain", desc: "Swashbuckling, nautical, adventurous" },
  ];

  const currentPersona = companion?.persona || "friendly_guide";

  return (
    <div style={styles["page"]}>
      <div style={styles["header"]}>
        <h1 style={styles["heading"]}>Nova AI Companion</h1>
        <p style={styles["sub"]}>
          Persona, server knowledge, channels, limits, voice, usage graph
        </p>
      </div>

      <div style={styles["grid"]}>
        {/* Enable & Persona */}
        <section style={styles["card"]}>
          <h2 style={styles["cardTitle"]}>Enable & Persona</h2>
          <p style={styles["help"]}>
            Nova responds to mentions and in configured channels. Choose a preset
            persona or write a custom one.
          </p>

          <div style={styles["settingGroup"]}>
            <label style={styles["switchLabel"]}>
              <input type="checkbox" defaultChecked={companion?.enabled || false} />
              <span>Enable Nova in this server</span>
            </label>
          </div>

          <div style={styles["settingGroup"]}>
            <label style={styles["label"]}>Bot Name</label>
            <input
              type="text"
              style={styles["input"]}
              defaultValue={companion?.name || "Nova"}
              maxLength={32}
            />
          </div>

          <div style={styles["settingGroup"]}>
            <label style={styles["label"]}>Persona</label>
            <div style={styles["personaGrid"]}>
              {personas.map((p) => (
                <label
                  key={p.key}
                  style={{
                    ...styles["personaCard"],
                    borderColor:
                      currentPersona === p.key ? "#5865f2" : "#e5e7eb",
                    background:
                      currentPersona === p.key ? "#f0f4ff" : "#ffffff",
                  }}
                >
                  <input
                    type="radio"
                    name="persona"
                    value={p.key}
                    defaultChecked={currentPersona === p.key}
                    style={styles["radioInput"]}
                  />
                  <div>
                    <strong style={styles["personaName"]}>{p.name}</strong>
                    <p style={styles["personaDesc"]}>{p.desc}</p>
                  </div>
                </label>
              ))}
            </div>
          </div>

          <div style={styles["settingGroup"]}>
            <label style={styles["label"]}>Custom Persona (max 1000 chars)</label>
            <textarea
              style={styles["textarea"]}
              placeholder="Describe Nova's personality, tone, quirks..."
              defaultValue={companion?.customPersona || ""}
              rows={4}
            />
            <p style={styles["settingHelp"]}>
              Leave empty to use the selected preset. Overrides preset when filled.
            </p>
          </div>

          <div style={styles["settingGroup"]}>
            <label style={styles["label"]}>Server Knowledge (max 8000 chars)</label>
            <textarea
              style={styles["textarea"]}
              placeholder="Rules summary, FAQ, important channels, customs..."
              defaultValue={companion?.serverKnowledge || ""}
              rows={6}
            />
            <p style={styles["settingHelp"]}>
              Injected into Nova's system prompt. Keep concise and relevant.
            </p>
          </div>
        </section>

        {/* Channels & Limits */}
        <section style={styles["card"]}>
          <h2 style={styles["cardTitle"]}>Channels & Limits</h2>

          <div style={styles["settingGroup"]}>
            <label style={styles["label"]}>Active Channels</label>
            <p style={styles["settingHelp"]}>
              Nova responds without mention in these channels. Add channel IDs.
            </p>
            <textarea
              style={styles["textarea"]}
              placeholder="One channel ID per line"
              defaultValue={companion?.channels?.join("\n") || ""}
              rows={5}
            />
          </div>

          <div style={styles["settingGroup"]}>
            <label style={styles["switchLabel"]}>
              <input
                type="checkbox"
                defaultChecked={companion?.proactive || false}
              />
              <span>Proactive messages (Nova initiates conversations)</span>
            </label>
          </div>

          <div style={styles["settingGroup"]}>
            <label style={styles["label"]}>Max proactive messages/day</label>
            <input
              type="number"
              style={styles["input"]}
              defaultValue={companion?.proactiveMaxPerDay || 3}
              min="1"
              max="50"
            />
          </div>

          <div style={styles["settingGroup"]}>
            <label style={styles["switchLabel"]}>
              <input
                type="checkbox"
                defaultChecked={companion?.memoryEnabled ?? true}
              />
              <span>Long-term memory (remembers facts about users)</span>
            </label>
          </div>

          <div style={styles["settingGroup"]}>
            <label style={styles["switchLabel"]}>
              <input
                type="checkbox"
                defaultChecked={companion?.fileReading ?? true}
              />
              <span>File reading (analyze uploaded images/documents)</span>
            </label>
          </div>

          <div style={styles["settingGroup"]}>
            <label style={styles["label"]}>Daily guild limit</label>
            <input
              type="number"
              style={styles["input"]}
              defaultValue={companion?.dailyGuildLimit || 300}
              min="10"
              max="5000"
            />
          </div>

          <div style={styles["settingGroup"]}>
            <label style={styles["label"]}>Per-user daily limit</label>
            <input
              type="number"
              style={styles["input"]}
              defaultValue={companion?.perUserDailyLimit || 30}
              min="1"
              max="500"
            />
          </div>
        </section>

        {/* Voice Settings */}
        <section style={styles["card"]}>
          <h2 style={styles["cardTitle"]}>Voice Settings</h2>
          <p style={styles["help"]}>Nova can join voice channels and speak via TTS.</p>

          <div style={styles["settingGroup"]}>
            <label style={styles["switchLabel"]}>
              <input
                type="checkbox"
                defaultChecked={companion?.voiceEnabled || false}
              />
              <span>Enable voice mode</span>
            </label>
          </div>

          <div style={styles["settingGroup"]}>
            <label style={styles["label"]}>TTS Voice Preset</label>
            <select style={styles["select"]} defaultValue={companion?.voiceName || "nova"}>
              <option value="alloy">Alloy</option>
              <option value="echo">Echo</option>
              <option value="fable">Fable</option>
              <option value="onyx">Onyx</option>
              <option value="nova">Nova</option>
              <option value="shimmer">Shimmer</option>
            </select>
          </div>

          <div style={styles["settingGroup"]}>
            <label style={styles["label"]}>Voice activation</label>
            <select style={styles["select"]}>
              <option value="mention">@mention in voice</option>
              <option value="push_to_talk">Push-to-talk keybind</option>
              <option value="always">Always listening (opt-in)</option>
            </select>
          </div>
        </section>

        {/* Usage Graph */}
        <section style={styles["cardFull"]}>
          <h2 style={styles["cardTitle"]}>Usage Analytics (30 days)</h2>
          <div style={styles["usageGrid"]}>
            <div style={styles["usageStat"]}>
              <span style={styles["usageValue"]}>
                {Array.from(usageByFeature.values()).reduce(
                  (sum, u) => sum + (u._count.feature || 0),
                  0,
                )}
              </span>
              <span style={styles["usageLabel"]}>Total Requests</span>
            </div>
            <div style={styles["usageStat"]}>
              <span style={styles["usageValue"]}>
                {(Array.from(usageByFeature.values()).reduce(
                  (sum, u) => sum + (u._sum.inputTokens || 0),
                  0,
                ) / 1000).toFixed(1)}k
              </span>
              <span style={styles["usageLabel"]}>Input Tokens</span>
            </div>
            <div style={styles["usageStat"]}>
              <span style={styles["usageValue"]}>
                {(Array.from(usageByFeature.values()).reduce(
                  (sum, u) => sum + (u._sum.outputTokens || 0),
                  0,
                ) / 1000).toFixed(1)}k
              </span>
              <span style={styles["usageLabel"]}>Output Tokens</span>
            </div>
            <div style={styles["usageStat"]}>
              <span style={styles["usageValue"]}>
                {Math.round(
                  Array.from(usageByFeature.values()).reduce(
                    (sum, u) => sum + (u._sum.audioSeconds || 0),
                    0,
                  ) / 60,
                )}m
              </span>
              <span style={styles["usageLabel"]}>Audio Minutes</span>
            </div>
          </div>

          <div style={styles["usageBreakdown"]}>
            <h3 style={styles["subHeading"]}>By Feature</h3>
            <table style={styles["table"]}>
              <thead>
                <tr style={styles["thead"]}>
                  <th style={styles["th"]}>Feature</th>
                  <th style={styles["th"]}>Requests</th>
                  <th style={styles["th"]}>Input Tokens</th>
                  <th style={styles["th"]}>Output Tokens</th>
                  <th style={styles["th"]}>Audio (min)</th>
                </tr>
              </thead>
              <tbody>
                {Array.from(usageByFeature.entries()).map(([feature, data]) => (
                  <tr key={feature} style={styles["tr"]}>
                    <td style={styles["td"]}>
                      <code style={styles["code"]}>{feature}</code>
                    </td>
                    <td style={styles["td"]}>{data._count.feature}</td>
                    <td style={styles["td"]}>
                      {(data._sum.inputTokens || 0).toLocaleString()}
                    </td>
                    <td style={styles["td"]}>
                      {(data._sum.outputTokens || 0).toLocaleString()}
                    </td>
                    <td style={styles["td"]}>
                      {Math.round((data._sum.audioSeconds || 0) / 60)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <p style={{ ...styles["placeholder"], marginTop: 16 }}>
            Chart placeholder — usage over time (line chart)
          </p>
        </section>

        {/* Memory Management */}
        <section style={styles["card"]}>
          <h2 style={styles["cardTitle"]}>Memory Management</h2>
          <p style={styles["help"]}>View and manage Nova's long-term memory for this server.</p>

          <div style={styles["placeholder"]}>
            <p>Memory viewer placeholder — would query CompanionMemory model</p>
            <p style={styles["placeholderSub"]}>
              Show facts per user, allow delete/export
            </p>
          </div>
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
  settingGroup: {
    marginBottom: 20,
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
    maxWidth: 400,
    padding: "8px 12px",
    border: "1px solid #d1d5db",
    borderRadius: 6,
    fontSize: 14,
    boxSizing: "border-box",
  },
  textarea: {
    width: "100%",
    padding: "10px 12px",
    border: "1px solid #d1d5db",
    borderRadius: 6,
    fontSize: 14,
    fontFamily: "inherit",
    resize: "vertical",
    boxSizing: "border-box",
    lineHeight: 1.5,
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
  settingHelp: {
    margin: "6px 0 0 0",
    fontSize: 12,
    color: "#6b7280",
  },
  switchLabel: {
    display: "flex",
    alignItems: "center",
    gap: 10,
    fontSize: 14,
    color: "#374151",
    cursor: "pointer",
  },
  personaGrid: {
    display: "grid",
    gridTemplateColumns: "repeat(auto-fit, minmax(250px, 1fr))",
    gap: 12,
  },
  personaCard: {
    display: "flex",
    alignItems: "flex-start",
    gap: 12,
    padding: 16,
    border: "2px solid",
    borderRadius: 8,
    cursor: "pointer",
    transition: "all 0.15s",
  },
  radioInput: {
    marginTop: 2,
    accentColor: "#5865f2",
  },
  personaName: {
    display: "block",
    fontSize: 14,
    color: "#111827",
  },
  personaDesc: {
    margin: "4px 0 0 0",
    fontSize: 12,
    color: "#6b7280",
  },
  usageGrid: {
    display: "grid",
    gridTemplateColumns: "repeat(4, 1fr)",
    gap: 16,
    marginBottom: 24,
  },
  usageStat: {
    textAlign: "center",
    padding: 16,
    background: "#f9fafb",
    borderRadius: 8,
  },
  usageValue: {
    display: "block",
    fontSize: 28,
    fontWeight: 700,
    color: "#111827",
    lineHeight: 1,
  },
  usageLabel: {
    display: "block",
    fontSize: 12,
    color: "#6b7280",
    marginTop: 4,
  },
  usageBreakdown: {
    marginBottom: 16,
  },
  subHeading: {
    fontSize: 15,
    fontWeight: 600,
    margin: "0 0 12px 0",
    color: "#111827",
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
  placeholder: {
    color: "#9ca3af",
    fontSize: 14,
    textAlign: "center",
    padding: 20,
  },
  placeholderSub: {
    margin: "8px 0 0 0",
    fontSize: 12,
    color: "#9ca3af",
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