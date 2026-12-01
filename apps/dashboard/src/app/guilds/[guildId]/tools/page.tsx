import { checkGuildPermission } from "../../../../lib/permissions.js";
import { prisma } from "@modest/db";
import { NextResponse } from "next/dist/server/web/spec-extension/response.js";
import type { CSSProperties } from "react";

interface ToolsPageProps {
  params: Promise<{ guildId: string }>;
}

export default async function ToolsPage({ params }: ToolsPageProps) {
  const { guildId } = await params;
  const check = await checkGuildPermission(guildId);

  if (!check.permitted) {
    if (check.errorResponse?.status === 401) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
      return NextResponse.json({ error: "Not Found" }, { status: 404 });
    }

  // Fetch tools data
  const tickets = await prisma.ticket.findMany({
    where: { guildId, status: "open" },
    orderBy: { createdAt: "desc" },
    take: 10,
  });

  const modmailThreads = await prisma.modmailThread.findMany({
    where: { guildId, status: "open" },
    orderBy: { createdAt: "desc" },
    take: 10,
  });

  const customCommands = await prisma.customCommand.findMany({
    where: { guildId },
    orderBy: { createdAt: "desc" },
    take: 20,
  });

  const scheduledMessages = await prisma.scheduledMessage.findMany({
    where: { guildId, enabled: true },
    orderBy: { createdAt: "desc" },
    take: 10,
  });

  const stickyMessages = await prisma.stickyMessage.findMany({
    where: { guildId },
    take: 10,
  });

  const tempVoiceChannels = await prisma.tempVoiceChannel.findMany({
    where: { guildId },
    take: 10,
  });

  const feeds = await prisma.feed.findMany({
    where: { guildId },
    orderBy: { createdAt: "desc" },
    take: 10,
  });

  const webhooks = await prisma.outgoingWebhook.findMany({
    where: { guildId, active: true },
    orderBy: { createdAt: "desc" },
    take: 10,
  });

  return (
    <div style={styles["page"]}>
      <div style={styles["header"]}>
        <h1 style={styles["heading"]}>Tools</h1>
        <p style={styles["sub"]}>
          Tickets, modmail, custom commands, embed builder, scheduled messages, sticky messages, temp voice, feeds, webhooks
        </p>
      </div>

      <div style={styles["grid"]}>
        {/* Tickets */}
        <section style={styles["cardFull"]}>
          <div style={styles["sectionHeader"]}>
            <h2 style={styles["cardTitle"]}>Tickets</h2>
            <button style={styles["btnPrimary"]}>+ Create Panel</button>
          </div>

          {tickets.length > 0 ? (
            <div style={styles["ticketsList"]}>
              {tickets.map((t) => (
                <div key={t.id} style={styles["ticketItem"]}>
                  <div>
                    <strong>#{t.number} — {t.category}</strong>
                    <div style={styles["ticketMeta"]}>
                      <span>Channel: <code>{t.channelId}</code></span>
                      <span>Opener: <code>{t.openerId}</code></span>
                      <span>Created: {new Date(t.createdAt).toLocaleString()}</span>
                    </div>
                  </div>
                  <div style={styles["ticketActions"]}>
                    <button style={styles["btnGhost"]}>View</button>
                    <button style={styles["btnGhost"]}>Close</button>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <p style={styles["empty"]}>No open tickets</p>
          )}
        </section>

        {/* Modmail */}
        <section style={styles["cardFull"]}>
          <div style={styles["sectionHeader"]}>
            <h2 style={styles["cardTitle"]}>Modmail</h2>
            <button style={styles["btnPrimary"]}>Settings</button>
          </div>

          {modmailThreads.length > 0 ? (
            <div style={styles["modmailList"]}>
              {modmailThreads.map((m) => (
                <div key={m.id} style={styles["modmailItem"]}>
                  <div>
                    <strong>User: <code>{m.userId}</code></strong>
                    <div style={styles["modmailMeta"]}>
                      <span>Thread: <code>{m.threadId}</code></span>
                      <span>Created: {new Date(m.createdAt).toLocaleString()}</span>
                      {m.anonymousReplies && <span style={styles["badgeAnon"]}>Anonymous</span>}
                    </div>
                  </div>
                  <div style={styles["modmailActions"]}>
                    <button style={styles["btnGhost"]}>Open</button>
                    <button style={styles["btnGhost"]}>Close</button>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <p style={styles["empty"]}>No open modmail threads</p>
          )}
        </section>

        {/* Custom Commands */}
        <section style={styles["cardFull"]}>
          <div style={styles["sectionHeader"]}>
            <h2 style={styles["cardTitle"]}>Custom Commands</h2>
            <button style={styles["btnPrimary"]}>+ Create Command</button>
          </div>

          {customCommands.length > 0 ? (
            <div style={styles["commandsTable"]}>
              <table style={styles["table"]}>
                <thead>
                  <tr style={styles["thead"]}>
                    <th style={styles["th"]}>Trigger</th>
                    <th style={styles["th"]}>Type</th>
                    <th style={styles["th"]}>Match</th>
                    <th style={styles["th"]}>Cooldown</th>
                    <th style={styles["th"]}>Uses</th>
                    <th style={styles["th"]}>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {customCommands.map((c) => (
                    <tr key={c.id} style={styles["tr"]}>
                      <td style={styles["td"]}>
                        <code>{c.trigger}</code>
                      </td>
                      <td style={styles["td"]}>
                        <span
                          style={{
                            ...styles["badge"],
                            background: c.kind === "command" ? "#5865f2" : "#3BA55D",
                          }}
                        >
                          {c.kind}
                        </span>
                      </td>
                      <td style={styles["td"]}>{c.matchMode}</td>
                      <td style={styles["td"]}>{c.cooldownSec}s</td>
                      <td style={styles["td"]}>{c.uses}</td>
                      <td style={styles["td"]}>
                        <button style={styles["btnGhost"]}>Edit</button>
                        <button style={{ ...styles["btnGhost"], color: "#ED4245" }}>
                          Delete
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p style={styles["empty"]}>No custom commands</p>
          )}
        </section>

        {/* Embed Builder */}
        <section style={styles["cardFull"]}>
          <h2 style={styles["cardTitle"]}>Embed Builder</h2>
          <p style={styles["help"]}>
            Create rich embeds for announcements, custom commands, scheduled messages, etc.
          </p>

          <div style={styles["embedBuilder"]}>
            <div style={styles["embedPreview"]}>
              <div style={styles["embedCard"]}>
                <div style={styles["embedHeader"]}>Preview</div>
                <div style={styles["embedContent"]}>
                  <p style={styles["placeholder"]}>Configure fields to see preview</p>
                </div>
              </div>
            </div>
            <div style={styles["embedFields"]}>
              <div style={styles["settingGroup"]}>
                <label style={styles["label"]}>Title</label>
                <input type="text" style={styles["input"]} placeholder="Embed title" />
              </div>
              <div style={styles["settingGroup"]}>
                <label style={styles["label"]}>Description</label>
                <textarea style={styles["textarea"]} placeholder="Embed description" rows={3} />
              </div>
              <div style={styles["settingGroup"]}>
                <label style={styles["label"]}>Color (hex)</label>
                <input type="text" style={styles["input"]} placeholder="#5865f2" />
              </div>
              <div style={styles["settingGroup"]}>
                <label style={styles["label"]}>Fields (JSON array)</label>
                <textarea
                  style={styles["textarea"]}
                  placeholder='[{"name": "Field 1", "value": "Value 1", "inline": true}]'
                  rows={4}
                />
              </div>
              <div style={styles["settingGroup"]}>
                <label style={styles["label"]}>Footer</label>
                <input type="text" style={styles["input"]} placeholder="Footer text" />
              </div>
              <div style={styles["settingGroup"]}>
                <label style={styles["label"]}>Image URL</label>
                <input type="text" style={styles["input"]} placeholder="https://..." />
              </div>
              <div style={styles["settingGroup"]}>
                <label style={styles["label"]}>Thumbnail URL</label>
                <input type="text" style={styles["input"]} placeholder="https://..." />
              </div>
              <div style={styles["settingGroup"]}>
                <label style={styles["label"]}>Author (name, icon_url, url)</label>
                <textarea
                  style={styles["textarea"]}
                  placeholder='{"name": "Author", "icon_url": "https://...", "url": "https://..."}'
                  rows={2}
                />
              </div>
              <button style={styles["btnPrimary"]}>Copy JSON</button>
            </div>
          </div>
        </section>

        {/* Scheduled Messages */}
        <section style={styles["cardFull"]}>
          <div style={styles["sectionHeader"]}>
            <h2 style={styles["cardTitle"]}>Scheduled Messages</h2>
            <button style={styles["btnPrimary"]}>+ Schedule Message</button>
          </div>

          {scheduledMessages.length > 0 ? (
            <div style={styles["scheduledList"]}>
              {scheduledMessages.map((s) => (
                <div key={s.id} style={styles["scheduledItem"]}>
                  <div>
                    <strong>#{s.id} — <code>{s.channelId}</code></strong>
                    <div style={styles["scheduledMeta"]}>
                      {s.cron
                        ? <span>Cron: <code>{s.cron}</code> (recurring)</span>
                        : <span>One-time: {new Date(s.runAt!).toLocaleString()}</span>}
                      <span>Timezone: {s.timezone}</span>
                      <span style={{ ...styles["badge"], background: "#3BA55D" }}>
                        Enabled
                      </span>
                    </div>
                  </div>
                  <div style={styles["scheduledActions"]}>
                    <button style={styles["btnGhost"]}>Edit</button>
                    <button style={{ ...styles["btnGhost"], color: "#ED4245" }}>
                      Disable
                    </button>
                    <button style={{ ...styles["btnGhost"], color: "#ED4245" }}>
                      Delete
                    </button>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <p style={styles["empty"]}>No scheduled messages</p>
          )}
        </section>

        {/* Sticky Messages */}
        <section style={styles["card"]}>
          <h2 style={styles["cardTitle"]}>Sticky Messages</h2>
          <p style={styles["help"]}>Keep a message at the bottom of a channel (re-posts on new messages).</p>

          {stickyMessages.length > 0 ? (
            <div style={styles["stickyList"]}>
              {stickyMessages.map((s) => (
                <div key={s.channelId} style={styles["stickyItem"]}>
                  <div>
                    <strong>Channel: <code>{s.channelId}</code></strong>
                    <div style={styles["stickyMeta"]}>
                      Last message: {s.lastMessageId ? <code>{`<#${s.lastMessageId}>`}</code> : "none"}
                    </div>
                  </div>
                  <button style={{ ...styles["btnGhost"], color: "#ED4245" }}>
                    Remove
                  </button>
                </div>
              ))}
            </div>
          ) : (
            <p style={styles["empty"]}>No sticky messages</p>
          )}
        </section>

        {/* Temp Voice */}
        <section style={styles["card"]}>
          <h2 style={styles["cardTitle"]}>Temporary Voice</h2>
          <p style={styles["help"]}>Members create private voice channels by joining a creator channel.</p>

          <div style={styles["settingGroup"]}>
            <label style={styles["label"]}>Creator Channel ID</label>
            <input type="text" style={styles["input"]} placeholder="Voice channel ID" />
          </div>

          <div style={styles["settingGroup"]}>
            <label style={styles["label"]}>Category for Temp Channels</label>
            <input type="text" style={styles["input"]} placeholder="Category ID" />
          </div>

          <div style={styles["settingGroup"]}>
            <label style={styles["switchLabel"]}>
              <input type="checkbox" defaultChecked />
              <span>Allow owner to rename</span>
            </label>
          </div>

          <div style={styles["settingGroup"]}>
            <label style={styles["switchLabel"]}>
              <input type="checkbox" defaultChecked />
              <span>Allow owner to set user limit</span>
            </label>
          </div>

          <div style={styles["settingGroup"]}>
            <label style={styles["switchLabel"]}>
              <input type="checkbox" />
              <span>Allow owner to lock/unlock</span>
            </label>
          </div>

          {tempVoiceChannels.length > 0 && (
            <div style={styles["activeTempVoice"]}>
              <h3 style={styles["subHeading"]}>Active Temp Channels</h3>
              <ul style={styles["tempVoiceList"]}>
                {tempVoiceChannels.map((v) => (
                  <li key={v.channelId} style={styles["tempVoiceItem"]}>
                    <code>{v.channelId}</code> — Owner: <code>{v.ownerId}</code>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </section>

        {/* Feeds */}
        <section style={styles["cardFull"]}>
          <div style={styles["sectionHeader"]}>
            <h2 style={styles["cardTitle"]}>Feeds</h2>
            <button style={styles["btnPrimary"]}>+ Add Feed</button>
          </div>

          {feeds.length > 0 ? (
            <div style={styles["feedsList"]}>
              {feeds.map((f) => (
                <div key={f.id} style={styles["feedItem"]}>
                  <div>
                    <strong>{f.type.toUpperCase()}: {f.source}</strong>
                    <div style={styles["feedMeta"]}>
                      <span>Channel: <code>{f.channelId}</code></span>
                      {f.pingRoleId && <span>Ping: <code>{f.pingRoleId}</code></span>}
                    </div>
                  </div>
                  <div style={styles["feedActions"]}>
                    <button style={styles["btnGhost"]}>Edit</button>
                    <button style={{ ...styles["btnGhost"], color: "#ED4245" }}>
                      Delete
                    </button>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <p style={styles["empty"]}>No feeds configured</p>
          )}
        </section>

        {/* Outgoing Webhooks */}
        <section style={styles["card"]}>
          <h2 style={styles["cardTitle"]}>Outgoing Webhooks</h2>
          <p style={styles["help"]}>Send events (mod actions, logs, etc.) to external endpoints.</p>

          {webhooks.length > 0 ? (
            <div style={styles["webhooksList"]}>
              {webhooks.map((w) => (
                <div key={w.id} style={styles["webhookItem"]}>
                  <div>
                    <strong>{w.name || "Unnamed"}</strong>
                    <div style={styles["webhookMeta"]}>
                      <span>Events: <code>{w.events}</code></span>
                      <span>URL: <code>{w.url.substring(0, 50)}...</code></span>
                    </div>
                  </div>
                  <div style={styles["webhookActions"]}>
                    <button style={styles["btnGhost"]}>Edit</button>
                    <button style={{ ...styles["btnGhost"], color: "#ED4245" }}>
                      Disable
                    </button>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <p style={styles["empty"]}>No outgoing webhooks</p>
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
  sectionHeader: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 16,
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
  switchLabel: {
    display: "flex",
    alignItems: "center",
    gap: 10,
    fontSize: 14,
    color: "#374151",
    cursor: "pointer",
  },
  ticketsList: {
    display: "flex",
    flexDirection: "column",
    gap: 8,
  },
  ticketItem: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "flex-start",
    padding: "12px",
    background: "#f9fafb",
    border: "1px solid #e5e7eb",
    borderRadius: 8,
  },
  ticketMeta: {
    display: "flex",
    flexWrap: "wrap",
    gap: 16,
    marginTop: 4,
    fontSize: 12,
    color: "#6b7280",
  },
  ticketActions: {
    display: "flex",
    gap: 8,
  },
  modmailList: {
    display: "flex",
    flexDirection: "column",
    gap: 8,
  },
  modmailItem: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "flex-start",
    padding: "12px",
    background: "#f9fafb",
    border: "1px solid #e5e7eb",
    borderRadius: 8,
  },
  modmailMeta: {
    display: "flex",
    flexWrap: "wrap",
    gap: 16,
    marginTop: 4,
    fontSize: 12,
    color: "#6b7280",
  },
  modmailActions: {
    display: "flex",
    gap: 8,
  },
  badgeAnon: {
    background: "#FAA61A",
    color: "#fff",
    fontSize: 10,
    padding: "2px 6px",
    borderRadius: 9999,
  },
  commandsTable: {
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
  embedBuilder: {
    display: "grid",
    gridTemplateColumns: "350px 1fr",
    gap: 24,
  },
  embedPreview: {
    background: "#f9fafb",
    border: "1px solid #e5e7eb",
    borderRadius: 8,
    height: "fit-content",
  },
  embedCard: {
    background: "#fff",
    border: "1px solid #e5e7eb",
    borderRadius: 6,
    margin: 16,
  },
  embedHeader: {
    background: "#5865f2",
    color: "#fff",
    padding: "8px 12px",
    borderRadius: "6px 6px 0 0",
    fontSize: 12,
    fontWeight: 600,
  },
  embedContent: {
    padding: 16,
    minHeight: 200,
  },
  embedFields: {
    display: "flex",
    flexDirection: "column",
    gap: 16,
  },
  scheduledList: {
    display: "flex",
    flexDirection: "column",
    gap: 8,
  },
  scheduledItem: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "flex-start",
    padding: "12px",
    background: "#f9fafb",
    border: "1px solid #e5e7eb",
    borderRadius: 8,
  },
  scheduledMeta: {
    display: "flex",
    flexWrap: "wrap",
    gap: 16,
    marginTop: 4,
    fontSize: 12,
    color: "#6b7280",
  },
  scheduledActions: {
    display: "flex",
    gap: 8,
  },
  stickyList: {
    display: "flex",
    flexDirection: "column",
    gap: 8,
  },
  stickyItem: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    padding: "12px",
    background: "#f9fafb",
    border: "1px solid #e5e7eb",
    borderRadius: 8,
  },
  stickyMeta: {
    fontSize: 12,
    color: "#6b7280",
  },
  subHeading: {
    fontSize: 15,
    fontWeight: 600,
    margin: "16px 0 8px 0",
    color: "#111827",
  },
  activeTempVoice: {
    marginTop: 16,
    paddingTop: 16,
    borderTop: "1px solid #e5e7eb",
  },
  tempVoiceList: {
    listStyle: "none",
    padding: 0,
    margin: 0,
    display: "flex",
    flexDirection: "column",
    gap: 4,
  },
  tempVoiceItem: {
    padding: "8px 12px",
    background: "#f9fafb",
    border: "1px solid #e5e7eb",
    borderRadius: 6,
    fontSize: 13,
  },
  feedsList: {
    display: "flex",
    flexDirection: "column",
    gap: 12,
  },
  feedItem: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "flex-start",
    padding: "16px",
    background: "#f9fafb",
    border: "1px solid #e5e7eb",
    borderRadius: 8,
  },
  feedMeta: {
    display: "flex",
    flexWrap: "wrap",
    gap: 16,
    marginTop: 4,
    fontSize: 12,
    color: "#6b7280",
  },
  feedActions: {
    display: "flex",
    gap: 8,
  },
  webhooksList: {
    display: "flex",
    flexDirection: "column",
    gap: 12,
  },
  webhookItem: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "flex-start",
    padding: "16px",
    background: "#f9fafb",
    border: "1px solid #e5e7eb",
    borderRadius: 8,
  },
  webhookMeta: {
    display: "flex",
    flexWrap: "wrap",
    gap: 16,
    marginTop: 4,
    fontSize: 12,
    color: "#6b7280",
  },
  webhookActions: {
    display: "flex",
    gap: 8,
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
  placeholder: {
    color: "#9ca3af",
    fontSize: 14,
    margin: 0,
  },
};