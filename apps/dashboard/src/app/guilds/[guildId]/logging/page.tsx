import { checkGuildPermission } from "../../../../lib/permissions.js";
import { prisma } from "@modest/db";
import { NextResponse } from "next/dist/server/web/spec-extension/response.js";
import type { CSSProperties } from "react";

interface LoggingPageProps {
  params: Promise<{ guildId: string }>;
}

export default async function LoggingPage({ params }: LoggingPageProps) {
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
      logChannels: true,
      modLogChannelId: true,
    },
  });

  // Log categories from spec §13
  const logCategories = [
    { key: "mod", label: "Mod Actions", desc: "Bans, kicks, timeouts, warns, notes" },
    { key: "message", label: "Message Logs", desc: "Edits, deletes, purges" },
    { key: "member", label: "Member Logs", desc: "Joins, leaves, nickname changes, role changes" },
    { key: "voice", label: "Voice Logs", desc: "Connect, disconnect, move, mute, deafen" },
    { key: "invite", label: "Invite Logs", desc: "Create, delete, uses" },
    { key: "server", label: "Server Logs", desc: "Channel/role/emoji changes, settings" },
    { key: "automod", label: "AutoMod Logs", desc: "Triggered rules, actions taken" },
    { key: "report", label: "Reports", desc: "User reports, resolutions" },
    { key: "appeal", label: "Appeals", desc: "Appeal submissions, decisions" },
    { key: "economy", label: "Economy", desc: "Transactions, shop, games" },
    { key: "nova", label: "Nova AI", desc: "AI interactions, tool usage" },
    { key: "verification", label: "Verification", desc: "Captcha/quiz attempts, passes, fails" },
  ];

  const logChannels = (config?.logChannels as Record<string, string>) || {};
  const modLogChannelId = config?.modLogChannelId;

  // Fetch ignored channels/roles (from overrides)
  // In real implementation, these would be in GuildConfig.overrides.logging
  const ignoredChannels: string[] = [];
  const ignoredRoles: string[] = [];

  return (
    <div style={styles["page"]}>
      <div style={styles["header"]}>
        <h1 style={styles["heading"]}>Logging</h1>
        <p style={styles["sub"]}>
          Category → channel mapping, ignored channels/roles, mod log
        </p>
      </div>

      <div style={styles["grid"]}>
        {/* Mod Log Channel (primary) */}
        <section style={styles["card"]}>
          <h2 style={styles["cardTitle"]}>Primary Mod Log Channel</h2>
          <p style={styles["help"]}>
            Main channel for all moderation actions. Used as fallback when a
            category has no specific channel.
          </p>
          <div style={styles["channelPicker"]}>
            <input
              type="text"
              style={styles["channelInput"]}
              placeholder="Channel ID or #channel-name"
              defaultValue={modLogChannelId ? `<#${modLogChannelId}>` : ""}
            />
            <button style={styles["btnSecondary"]}>Set Channel</button>
            <button style={styles["btnGhost"]}>Clear</button>
          </div>
          {modLogChannelId && (
            <p style={styles["currentChannel"]}>
              Current: <code>{`<#${modLogChannelId}>`}</code>
            </p>
          )}
        </section>

        {/* Category → Channel Mapping */}
        <section style={styles["cardFull"]}>
          <h2 style={styles["cardTitle"]}>Category Channel Mapping</h2>
          <p style={styles["help"]}>
            Assign specific channels for each log category. Leave empty to use
            the primary mod log channel.
          </p>

          <div style={styles["mappingTable"]}>
            <table style={styles["table"]}>
              <thead>
                <tr style={styles["thead"]}>
                  <th style={styles["th"]}>Category</th>
                  <th style={styles["th"]}>Description</th>
                  <th style={styles["th"]}>Channel</th>
                  <th style={styles["th"]}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {logCategories.map((cat) => (
                  <tr key={cat.key} style={styles["tr"]}>
                    <td style={styles["td"]}>
                      <code style={styles["code"]}>{cat.key}</code>
                    </td>
                    <td style={styles["td"]}>
                      <span style={styles["desc"]}>{cat.label}</span>
                      <p style={styles["descSmall"]}>{cat.desc}</p>
                    </td>
                    <td style={styles["td"]}>
                      {logChannels[cat.key] ? (
                        <>
                          <code>{`<#${logChannels[cat.key]}>`}</code>
                        </>
                      ) : (
                        <span style={styles["inherit"]}>Inherits from mod log</span>
                      )}
                    </td>
                    <td style={styles["td"]}>
                      <div style={styles["actionButtons"]}>
                        <button style={styles["btnGhost"]}>Set</button>
                        {logChannels[cat.key] && (
                          <button
                            style={{ ...styles["btnGhost"], color: "#ED4245" }}
                          >
                            Clear
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div style={styles["bulkActions"]}>
            <button style={styles["btnSecondary"]}>Apply Mod Log to All</button>
            <button style={styles["btnGhost"]}>Clear All Overrides</button>
          </div>
        </section>

        {/* Ignored Channels */}
        <section style={styles["card"]}>
          <h2 style={styles["cardTitle"]}>Ignored Channels</h2>
          <p style={styles["help"]}>
            Messages in these channels are not logged (except mod actions).
          </p>
          <div style={styles["ignoredList"]}>
            {ignoredChannels.length > 0 ? (
              ignoredChannels.map((id) => (
                <div key={id} style={styles["ignoredItem"]}>
                  <code>{`<#${id}`}</code>
                  <button style={styles["btnRemove"]}>Remove</button>
                </div>
              ))
            ) : (
              <p style={styles["empty"]}>No ignored channels</p>
            )}
          </div>
          <div style={styles["addIgnored"]}>
            <input
              type="text"
              style={styles["ignoredInput"]}
              placeholder="Channel ID"
            />
            <button style={styles["btnSecondary"]}>Add Channel</button>
          </div>
        </section>

        {/* Ignored Roles */}
        <section style={styles["card"]}>
          <h2 style={styles["cardTitle"]}>Ignored Roles</h2>
          <p style={styles["help"]}>
            Actions by members with these roles are not logged (except mod actions
            by staff).
          </p>
          <div style={styles["ignoredList"]}>
            {ignoredRoles.length > 0 ? (
              ignoredRoles.map((id) => (
                <div key={id} style={styles["ignoredItem"]}>
                  <code>@#{id}</code>
                  <button style={styles["btnRemove"]}>Remove</button>
                </div>
              ))
            ) : (
              <p style={styles["empty"]}>No ignored roles</p>
            )}
          </div>
          <div style={styles["addIgnored"]}>
            <input
              type="text"
              style={styles["ignoredInput"]}
              placeholder="Role ID"
            />
            <button style={styles["btnSecondary"]}>Add Role</button>
          </div>
        </section>

        {/* Log Retention */}
        <section style={styles["card"]}>
          <h2 style={styles["cardTitle"]}>Retention & Storage</h2>
          <p style={styles["help"]}>
            Configure how long logs are kept. Old logs are automatically purged.
          </p>
          <div style={styles["settingGroup"]}>
            <label style={styles["label"]}>Message Log Retention</label>
            <select style={styles["select"]}>
              <option value="7">7 days</option>
              <option value="30" selected>30 days</option>
              <option value="90">90 days</option>
              <option value="180">180 days</option>
              <option value="365">1 year</option>
            </select>
          </div>
          <div style={styles["settingGroup"]}>
            <label style={styles["label"]}>Mod Log Retention</label>
            <select style={styles["select"]}>
              <option value="90">90 days</option>
              <option value="180">180 days</option>
              <option value="365" selected>1 year</option>
              <option value="730">2 years</option>
              <option value="0">Forever</option>
            </select>
          </div>
          <div style={styles["settingGroup"]}>
            <label style={styles["switchLabel"]}>
              <input type="checkbox" defaultChecked />
              <span>Compress old logs to JSON archive</span>
            </label>
          </div>
          <div style={styles["settingGroup"]}>
            <label style={styles["switchLabel"]}>
              <input type="checkbox" />
              <span>Export to webhook on purge</span>
            </label>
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
  channelPicker: {
    display: "flex",
    gap: 12,
    flexWrap: "wrap",
    alignItems: "center",
  },
  channelInput: {
    flex: 1,
    minWidth: 250,
    padding: "8px 12px",
    border: "1px solid #d1d5db",
    borderRadius: 6,
    fontSize: 14,
  },
  currentChannel: {
    margin: "12px 0 0 0",
    fontSize: 13,
    color: "#6b7280",
  },
  code: {
    fontFamily: "monospace",
    fontSize: 12,
    background: "#f3f4f6",
    padding: "2px 6px",
    borderRadius: 4,
  },
  mappingTable: {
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
    padding: "12px",
    color: "#374151",
    verticalAlign: "top",
  },
  desc: {
    display: "block",
    fontWeight: 500,
    color: "#111827",
  },
  descSmall: {
    margin: "2px 0 0 0",
    fontSize: 11,
    color: "#9ca3af",
  },
  inherit: {
    fontSize: 13,
    color: "#9ca3af",
    fontStyle: "italic",
  },
  actionButtons: {
    display: "flex",
    gap: 8,
  },
  bulkActions: {
    display: "flex",
    gap: 12,
    marginTop: 16,
    paddingTop: 16,
    borderTop: "1px solid #e5e7eb",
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
  ignoredList: {
    display: "flex",
    flexDirection: "column",
    gap: 8,
    marginBottom: 16,
  },
  ignoredItem: {
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    padding: "8px 12px",
    background: "#f9fafb",
    borderRadius: 6,
    border: "1px solid #e5e7eb",
  },
  ignoredInput: {
    flex: 1,
    minWidth: 200,
    padding: "8px 12px",
    border: "1px solid #d1d5db",
    borderRadius: 6,
    fontSize: 14,
  },
  addIgnored: {
    display: "flex",
    gap: 12,
    alignItems: "center",
    flexWrap: "wrap",
  },
  empty: {
    color: "#9ca3af",
    fontSize: 14,
    padding: 16,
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
  select: {
    width: "100%",
    maxWidth: 300,
    padding: "8px 12px",
    border: "1px solid #d1d5db",
    borderRadius: 6,
    fontSize: 14,
    background: "#ffffff",
    color: "#111827",
  },
  switchLabel: {
    display: "flex",
    alignItems: "center",
    gap: 10,
    fontSize: 14,
    color: "#374151",
    cursor: "pointer",
  },
};