import { checkGuildPermission } from "../../../../lib/permissions.js";
import { prisma } from "@modest/db";
import { NextResponse } from "next/dist/server/web/spec-extension/response.js";
import type { CSSProperties } from "react";

interface AutomodPageProps {
  params: Promise<{ guildId: string }>;
}

export default async function AutomodPage({ params }: AutomodPageProps) {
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
    select: { modules: true },
  });

  const automodEnabled = !!(config?.modules && (config.modules as any).automod);

  // Fetch custom rules
  const customRules = await prisma.automodRule.findMany({
    where: { guildId },
    orderBy: { createdAt: "desc" },
  });

  // Fetch recent hits for stats
  const recentHits = await prisma.automodHit.groupBy({
    by: ["ruleKey"],
    where: {
      guildId,
      createdAt: { gte: new Date(Date.now() - 7 * 24 * 60 * 60 * 1000) },
    },
    _count: { ruleKey: true },
  });

  const hitsMap = new Map(
    recentHits.map((h) => [h.ruleKey, h._count.ruleKey]),
  );

  // Built-in rule categories (from spec §15)
  const builtInRules = [
    { key: "spam", label: "Spam / Flood", description: "Repeated messages in short time" },
    { key: "links", label: "Links", description: "Block or allow domains" },
    { key: "invites", label: "Discord Invites", description: "Block server invites" },
    { key: "mentions", label: "Mass Mentions", description: "Too many @mentions in one message" },
    { key: "caps", label: "Excessive Caps", description: "Too many capital letters" },
    { key: "newlines", label: "Excessive Newlines", description: "Too many line breaks" },
    { key: "zalgo", label: "Zalgo Text", description: "Glitch/unicode abuse" },
    { key: "emojis", label: "Excessive Emojis", description: "Too many emojis in one message" },
    { key: "repeated", label: "Repeated Content", description: "Same message sent multiple times" },
    { key: "keywords", label: "Keyword Filter", description: "Custom banned words/phrases" },
    { key: "regex", label: "Regex Patterns", description: "Custom regex patterns" },
    { key: "media", label: "Media Analysis", description: "NSFW, gore, etc. (AI-powered)" },
  ];

  return (
    <div style={styles["page"]}>
      <div style={styles["header"]}>
        <h1 style={styles["heading"]}>AutoMod</h1>
        <p style={styles["sub"]}>
          Built-in checks, custom rules, shadow mode, and word lists
        </p>
      </div>

      <div style={styles["grid"]}>
        {/* Master Toggle */}
        <section style={styles["card"]}>
          <div style={styles["toggleRow"]}>
            <div>
              <h2 style={styles["cardTitle"]}>AutoMod Protection</h2>
              <p style={styles["help"]}>
                Enable or disable all AutoMod checks for this server.
              </p>
            </div>
            <label style={styles["switch"]}>
              <input
                type="checkbox"
                defaultChecked={automodEnabled}
                style={styles["switchInput"]}
              />
              <span style={styles["switchSlider"]}></span>
            </label>
          </div>
        </section>

        {/* Built-in Checks */}
        <section style={styles["cardFull"]}>
          <h2 style={styles["cardTitle"]}>Built-in Checks</h2>
          <p style={styles["help"]}>
            Toggle individual rule categories. Each uses the resolved thresholds
            from Protection settings (size tier + strictness).
          </p>
          <div style={styles["rulesList"]}>
            {builtInRules.map((rule) => (
              <div key={rule.key} style={styles["ruleItem"]}>
                <div style={styles["ruleInfo"]}>
                  <code style={styles["ruleKey"]}>{rule.key}</code>
                  <div>
                    <strong>{rule.label}</strong>
                    <p style={styles["ruleDesc"]}>{rule.description}</p>
                  </div>
                </div>
                <label style={styles["switch"]}>
                  <input
                    type="checkbox"
                    defaultChecked={true}
                    style={styles["switchInput"]}
                  />
                  <span style={styles["switchSlider"]}></span>
                </label>
              </div>
            ))}
          </div>
        </section>

        {/* Custom Rules Editor */}
        <section style={styles["cardFull"]}>
          <div style={styles["sectionHeader"]}>
            <h2 style={styles["cardTitle"]}>Custom Rules</h2>
            <button style={styles["btnPrimary"]}>+ Create Rule</button>
          </div>

          {customRules.length === 0 ? (
            <p style={styles["empty"]}>
              No custom rules yet. Create rules for regex patterns, keyword lists,
              link filters, or custom actions.
            </p>
          ) : (
            <div style={styles["customRulesList"]}>
              {customRules.map((rule) => (
                <div key={rule.id} style={styles["customRuleCard"]}>
                  <div style={styles["customRuleHeader"]}>
                    <div>
                      <strong style={styles["customRuleName"]}>{rule.name}</strong>
                      <span
                        style={{
                          ...styles["badge"],
                          background: rule.shadow ? "#FAA61A" : "#3BA55D",
                          marginLeft: 8,
                        }}
                      >
                        {rule.shadow ? "Shadow" : "Active"}
                      </span>
                      {rule.enabled === false && (
                        <span
                          style={{
                            ...styles["badge"],
                            background: "#9ca3af",
                            marginLeft: 8,
                          }}
                        >
                          Disabled
                        </span>
                      )}
                    </div>
                    <div style={styles["customRuleActions"]}>
                      <button style={styles["btnGhost"]}>Edit</button>
                      <button style={{ ...styles["btnGhost"], color: "#ED4245" }}>
                        Delete
                      </button>
                    </div>
                  </div>
                  <div style={styles["customRuleMeta"]}>
                    <span style={styles["metaItem"]}>
                      Trigger: <code>{JSON.stringify(rule.trigger)}</code>
                    </span>
                    <span style={styles["metaItem"]}>
                      Actions: <code>{JSON.stringify(rule.actions)}</code>
                    </span>
                    <span style={styles["metaItem"]}>
                      Hits (7d):{" "}
                      <strong>{hitsMap.get(`custom:${rule.id}`) || 0}</strong>
                    </span>
                    {rule.shadow && (
                      <span style={styles["metaItem"]}>
                        Shadow hits: <strong>{rule.shadowHitCount}</strong>
                        • FP: <strong>{rule.shadowFalsePositive}</strong>
                      </span>
                    )}
                    {rule.exemptRoles?.length && (
                      <span style={styles["metaItem"]}>
                        Exempt roles: {rule.exemptRoles.length}
                      </span>
                    )}
                    {rule.exemptChannels?.length && (
                      <span style={styles["metaItem"]}>
                        Exempt channels: {rule.exemptChannels.length}
                      </span>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* Test Box */}
          <div style={styles["testBox"]}>
            <h3 style={styles["testBoxTitle"]}>Test Custom Rule</h3>
            <p style={styles["help"]}>
              Paste a message to see which rules would trigger (simulation only).
            </p>
            <textarea
              style={styles["testInput"]}
              placeholder="Enter test message content..."
              rows={4}
            />
            <div style={styles["testOptions"]}>
              <label style={styles["testLabel"]}>
                <input type="checkbox" style={styles["testCheckbox"]} /> Include
                shadow rules
              </label>
              <label style={styles["testLabel"]}>
                <input type="checkbox" style={styles["testCheckbox"]} /> Show
                rule details
              </label>
            </div>
            <button style={styles["btnSecondary"]}>Run Test</button>
            <div style={styles["testResults"]}>
              <p style={styles["placeholder"]}>Test results will appear here</p>
            </div>
          </div>
        </section>

        {/* Word Lists */}
        <section style={styles["cardFull"]}>
          <h2 style={styles["cardTitle"]}>Word Lists</h2>
          <p style={styles["help"]}>
            Manage banned/allowed words for the keyword filter. Words are matched
            as whole words (case-insensitive). Use * for wildcards.
          </p>
          <div style={styles["wordListTabs"]}>
            <button style={styles["tabActive"]}>Banned Words</button>
            <button style={styles["tabInactive"]}>Allowed Words</button>
            <button style={styles["tabInactive"]}>Regex Patterns</button>
          </div>
          <div style={styles["wordListEditor"]}>
            <textarea
              style={styles["wordListTextarea"]}
              placeholder="one word per line&#10;badword1&#10;badword2&#10;spam*&#10;scam site"
              rows={10}
            />
            <div style={styles["buttonRow"]}>
              <button style={styles["btnPrimary"]}>Save Word List</button>
              <button style={styles["btnSecondary"]}>Import from File</button>
            </div>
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
  toggleRow: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
  },
  switch: {
    position: "relative",
    width: 52,
    height: 28,
    display: "inline-block",
  },
  switchInput: {
    opacity: 0,
    width: 0,
    height: 0,
  },
  switchSlider: {
    position: "absolute",
    cursor: "pointer",
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: "#d1d5db",
    transition: "0.3s",
    borderRadius: 28,
  },
  rulesList: {
    display: "flex",
    flexDirection: "column",
    gap: 12,
  },
  ruleItem: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "flex-start",
    padding: 16,
    background: "#f9fafb",
    borderRadius: 8,
    border: "1px solid #e5e7eb",
  },
  ruleInfo: {
    display: "flex",
    gap: 12,
    alignItems: "flex-start",
  },
  ruleKey: {
    fontFamily: "monospace",
    fontSize: 12,
    background: "#e5e7eb",
    padding: "4px 8px",
    borderRadius: 4,
    marginTop: 2,
    minWidth: 100,
    display: "inline-block",
    textAlign: "center",
  },
  ruleDesc: {
    margin: "4px 0 0 0",
    fontSize: 12,
    color: "#6b7280",
  },
  sectionHeader: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 16,
  },
  empty: {
    color: "#9ca3af",
    fontSize: 14,
    textAlign: "center",
    padding: 32,
  },
  customRulesList: {
    display: "flex",
    flexDirection: "column",
    gap: 12,
  },
  customRuleCard: {
    background: "#f9fafb",
    border: "1px solid #e5e7eb",
    borderRadius: 8,
    padding: 16,
  },
  customRuleHeader: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 12,
  },
  customRuleName: {
    fontSize: 15,
    color: "#111827",
  },
  customRuleActions: {
    display: "flex",
    gap: 8,
  },
  customRuleMeta: {
    display: "flex",
    flexWrap: "wrap",
    gap: 16,
    fontSize: 12,
    color: "#6b7280",
  },
  metaItem: {
    display: "flex",
    alignItems: "center",
    gap: 6,
  },
  testBox: {
    marginTop: 24,
    padding: 20,
    background: "#f0f9ff",
    border: "1px solid #bae6fd",
    borderRadius: 8,
  },
  testBoxTitle: {
    fontSize: 15,
    fontWeight: 600,
    margin: "0 0 8px 0",
    color: "#111827",
  },
  testInput: {
    width: "100%",
    padding: 12,
    border: "1px solid #bae6fd",
    borderRadius: 6,
    fontSize: 14,
    fontFamily: "monospace",
    resize: "vertical",
    boxSizing: "border-box",
    marginBottom: 12,
  },
  testOptions: {
    display: "flex",
    gap: 16,
    marginBottom: 12,
    flexWrap: "wrap",
  },
  testLabel: {
    display: "flex",
    alignItems: "center",
    gap: 6,
    fontSize: 13,
    color: "#374151",
    cursor: "pointer",
  },
  testCheckbox: {
    width: 16,
    height: 16,
  },
  testResults: {
    marginTop: 12,
    padding: 12,
    background: "#ffffff",
    borderRadius: 6,
    minHeight: 60,
  },
  placeholder: {
    color: "#9ca3af",
    fontSize: 13,
    margin: 0,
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
  wordListTabs: {
    display: "flex",
    gap: 4,
    marginBottom: 12,
    borderBottom: "1px solid #e5e7eb",
    paddingBottom: 4,
  },
  tabActive: {
    background: "transparent",
    border: "none",
    padding: "8px 16px",
    fontSize: 13,
    fontWeight: 600,
    color: "#5865f2",
    borderBottom: "2px solid #5865f2",
    cursor: "pointer",
  },
  tabInactive: {
    background: "transparent",
    border: "none",
    padding: "8px 16px",
    fontSize: 13,
    fontWeight: 500,
    color: "#6b7280",
    borderBottom: "2px solid transparent",
    cursor: "pointer",
  },
  wordListEditor: {
    border: "1px solid #e5e7eb",
    borderRadius: 8,
    padding: 16,
    background: "#fafafa",
  },
  wordListTextarea: {
    width: "100%",
    padding: 12,
    border: "1px solid #d1d5db",
    borderRadius: 6,
    fontSize: 13,
    fontFamily: "monospace",
    resize: "vertical",
    boxSizing: "border-box",
    marginBottom: 12,
    lineHeight: 1.6,
  },
  buttonRow: {
    display: "flex",
    gap: 12,
    flexWrap: "wrap",
  },
};