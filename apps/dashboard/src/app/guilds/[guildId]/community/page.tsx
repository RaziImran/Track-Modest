import { checkGuildPermission } from "../../../../lib/permissions.js";
import { prisma } from "@modest/db";
import { NextResponse } from "next/dist/server/web/spec-extension/response.js";
import type { CSSProperties } from "react";

interface CommunityPageProps {
  params: Promise<{ guildId: string }>;
}

export default async function CommunityPage({ params }: CommunityPageProps) {
  const { guildId } = await params;
  const check = await checkGuildPermission(guildId);

  if (!check.permitted) {
    if (check.errorResponse?.status === 401) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
      return NextResponse.json({ error: "Not Found" }, { status: 404 });
    }

  // Fetch community config
  const config = await prisma.guildConfig.findUnique({
    where: { guildId },
    select: { overrides: true },
  });

  const community = (config?.overrides as any)?.community || {
    welcome: { enabled: false, channelId: null, message: "", dm: false, embed: {} },
    roleMenus: [],
    polls: [],
    giveaways: [],
    suggestions: { enabled: false, channelId: null, upvoteThreshold: 10 },
    starboard: { enabled: false, channelId: null, threshold: 5, selfStar: false },
    birthdays: { enabled: false, channelId: null, roleId: null, announceAt: "00:00" },
  };

  // Fetch role menus
  const roleMenus = await prisma.roleMenu.findMany({
    where: { guildId },
    orderBy: { createdAt: "desc" },
  });

  // Fetch active giveaways
  const activeGiveaways = await prisma.giveaway.findMany({
    where: { guildId, ended: false },
    orderBy: { endsAt: "asc" },
    take: 10,
  });

  // Fetch suggestions
  const suggestions = await prisma.suggestion.findMany({
    where: { guildId },
    orderBy: { createdAt: "desc" },
    take: 10,
  });

  return (
    <div style={styles["page"]}>
      <div style={styles["header"]}>
        <h1 style={styles["heading"]}>Community</h1>
        <p style={styles["sub"]}>
          Welcome, role menus, polls, giveaways, suggestions, starboard, birthdays
        </p>
      </div>

      <div style={styles["grid"]}>
        {/* Welcome Editor */}
        <section style={styles["cardFull"]}>
          <h2 style={styles["cardTitle"]}>Welcome System</h2>
          <p style={styles["help"]}>
            Configure welcome messages for new members. Supports embeds, DM fallback,
            {"and variables like {user}, {server}, {memberCount}."}
          </p>

          <div style={styles["settingGroup"]}>
            <label style={styles["switchLabel"]}>
              <input
                type="checkbox"
                defaultChecked={community.welcome?.enabled}
              />
              <span>Enable welcome messages</span>
            </label>
          </div>

          <div style={styles["settingGroup"]}>
            <label style={styles["label"]}>Welcome Channel</label>
            <input
              type="text"
              style={styles["input"]}
              placeholder="Channel ID"
              defaultValue={community.welcome?.channelId || ""}
            />
          </div>

          <div style={styles["settingGroup"]}>
            <label style={styles["label"]}>Welcome Message</label>
            <textarea
              style={styles["textarea"]}
              placeholder="Welcome {user} to {server}! You are member #{memberCount}."
              defaultValue={community.welcome?.message || ""}
              rows={4}
            />
            <p style={styles["settingHelp"]}>
              {"Variables: {user}, {user.mention}, {server}, {memberCount}, {rulesChannel}"}
            </p>
          </div>

          <div style={styles["settingGroup"]}>
            <label style={styles["switchLabel"]}>
              <input
                type="checkbox"
                defaultChecked={community.welcome?.dm}
              />
              <span>Also send DM (fallback if channel fails)</span>
            </label>
          </div>

          <div style={styles["settingGroup"]}>
            <label style={styles["label"]}>Embed JSON (optional)</label>
            <textarea
              style={styles["textarea"]}
              placeholder='{ "title": "Welcome!", "color": 5814783, "footer": { "text": "Enjoy your stay!" } }'
              defaultValue={JSON.stringify(community.welcome?.embed || {}, null, 2)}
              rows={6}
            />
          </div>
        </section>

        {/* Role Menus Builder */}
        <section style={styles["cardFull"]}>
          <div style={styles["sectionHeader"]}>
            <h2 style={styles["cardTitle"]}>Role Menus</h2>
            <button style={styles["btnPrimary"]}>+ Create Role Menu</button>
          </div>

          {roleMenus.length > 0 ? (
            <div style={styles["roleMenusList"]}>
              {roleMenus.map((rm) => (
                <div key={rm.id} style={styles["roleMenuCard"]}>
                  <div style={styles["roleMenuHeader"]}>
                    <div>
                      <strong>{rm.title}</strong>
                      <div style={styles["roleMenuMeta"]}>
                        <span style={{ ...styles["badge"], background: roleMenuTypeColor(rm.type) }}>
                          {rm.type}
                        </span>
                        <span style={{ ...styles["badge"], background: roleMenuModeColor(rm.mode) }}>
                          {rm.mode}
                        </span>
                        <span style={styles["muted"]}>Channel: <code>{rm.channelId}</code></span>
                        {rm.messageId && (
                          <span style={styles["muted"]}>Message: <code>{rm.messageId}</code></span>
                        )}
                      </div>
                    </div>
                    <div style={styles["roleMenuActions"]}>
                      <button style={styles["btnGhost"]}>Edit</button>
                      <button style={styles["btnGhost"]}>Preview</button>
                      <button style={{ ...styles["btnGhost"], color: "#ED4245" }}>
                        Delete
                      </button>
                    </div>
                  </div>
                  <div style={styles["roleMenuOptions"]}>
                    {(rm.options as any[])?.map((opt: any, i: number) => (
                      <div key={i} style={styles["roleOption"]}>
                        <span style={styles["optionEmoji"]}>{opt.emoji || "🔘"}</span>
                        <span style={styles["optionLabel"]}>{opt.label}</span>
                        <code style={styles["optionRole"]}>{opt.roleId}</code>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <p style={styles["empty"]}>
              No role menus yet. Create menus with buttons, select menus, or reactions.
            </p>
          )}
        </section>

        {/* Polls */}
        <section style={styles["card"]}>
          <h2 style={styles["cardTitle"]}>Polls</h2>
          <p style={styles["help"]}>Create and manage polls. Results show in real-time.</p>

          <div style={styles["placeholder"]}>
            <p>Poll builder placeholder — would create Poll model entries</p>
            <p style={styles["placeholderSub"]}>
              Question, options, anonymous/multi, end time, channel
            </p>
          </div>
        </section>

        {/* Giveaways */}
        <section style={styles["cardFull"]}>
          <div style={styles["sectionHeader"]}>
            <h2 style={styles["cardTitle"]}>Giveaways</h2>
            <button style={styles["btnPrimary"]}>+ Start Giveaway</button>
          </div>

          {activeGiveaways.length > 0 ? (
            <div style={styles["giveawaysList"]}>
              {activeGiveaways.map((g) => (
                <div key={g.id} style={styles["giveawayCard"]}>
                  <div style={styles["giveawayInfo"]}>
                    <strong>{g.prize}</strong>
                    <div style={styles["giveawayMeta"]}>
                      <span>Ends: {new Date(g.endsAt).toLocaleString()}</span>
                      <span>Winners: {g.winnerCount}</span>
                      <span>Entrants: {g.entrants.length}</span>
                      <span style={{ ...styles["badge"], background: "#3BA55D" }}>
                        Active
                      </span>
                    </div>
                    {g.requirements && Object.keys(g.requirements).length > 0 && (
                      <div style={styles["giveawayReqs"]}>
                        Requirements:{' '}
                        {Object.entries(g.requirements)
                          .map(([k, v]) => `${k}: ${v}`)
                          .join(", ")}
                      </div>
                    )}
                  </div>
                  <div style={styles["giveawayActions"]}>
                    <button style={styles["btnGhost"]}>End Early</button>
                    <button style={styles["btnGhost"]}>Reroll</button>
                    <button style={{ ...styles["btnGhost"], color: "#ED4245" }}>
                      Cancel
                    </button>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <p style={styles["empty"]}>No active giveaways</p>
          )}
        </section>

        {/* Suggestions */}
        <section style={styles["card"]}>
          <h2 style={styles["cardTitle"]}>Suggestions</h2>
          <p style={styles["help"]}>
            Community suggestions with upvote/downvote, staff review, and status.
          </p>

          <div style={styles["settingGroup"]}>
            <label style={styles["switchLabel"]}>
              <input
                type="checkbox"
                defaultChecked={community.suggestions?.enabled}
              />
              <span>Enable suggestions</span>
            </label>
          </div>

          <div style={styles["settingGroup"]}>
            <label style={styles["label"]}>Suggestions Channel</label>
            <input
              type="text"
              style={styles["input"]}
              placeholder="Channel ID"
              defaultValue={community.suggestions?.channelId || ""}
            />
          </div>

          <div style={styles["settingGroup"]}>
            <label style={styles["label"]}>Upvote Threshold for Auto-Accept</label>
            <input
              type="number"
              style={styles["input"]}
              defaultValue={community.suggestions?.upvoteThreshold || 10}
              min="1"
            />
          </div>

          {suggestions.length > 0 && (
            <div style={styles["suggestionsList"]}>
              {suggestions.map((s) => (
                <div key={s.id} style={styles["suggestionItem"]}>
                  <div style={styles["suggestionContent"]}>
                    <strong>#{s.number}</strong>
                    <p>{s.content}</p>
                  </div>
                  <div style={styles["suggestionVotes"]}>
                    <span>👍 {s.up.length}</span>
                    <span>👎 {s.down.length}</span>
                  </div>
                  <span
                    style={{
                      ...styles["badge"],
                      background: suggestionStatusColor(s.status),
                    }}
                  >
                    {s.status}
                  </span>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Starboard */}
        <section style={styles["card"]}>
          <h2 style={styles["cardTitle"]}>Starboard</h2>
          <p style={styles["help"]}>
            Messages with enough ⭐ reactions get posted to the starboard channel.
          </p>

          <div style={styles["settingGroup"]}>
            <label style={styles["switchLabel"]}>
              <input
                type="checkbox"
                defaultChecked={community.starboard?.enabled}
              />
              <span>Enable starboard</span>
            </label>
          </div>

          <div style={styles["settingGroup"]}>
            <label style={styles["label"]}>Starboard Channel</label>
            <input
              type="text"
              style={styles["input"]}
              placeholder="Channel ID"
              defaultValue={community.starboard?.channelId || ""}
            />
          </div>

          <div style={styles["settingGroup"]}>
            <label style={styles["label"]}>Star Threshold</label>
            <input
              type="number"
              style={styles["input"]}
              defaultValue={community.starboard?.threshold || 5}
              min="1"
              max="100"
            />
          </div>

          <div style={styles["settingGroup"]}>
            <label style={styles["switchLabel"]}>
              <input
                type="checkbox"
                defaultChecked={community.starboard?.selfStar}
              />
              <span>Allow self-star (author's reaction counts)</span>
            </label>
          </div>
        </section>

        {/* Birthdays */}
        <section style={styles["card"]}>
          <h2 style={styles["cardTitle"]}>Birthdays</h2>
          <p style={styles["help"]}>
            Celebrate member birthdays with announcements and optional role.
          </p>

          <div style={styles["settingGroup"]}>
            <label style={styles["switchLabel"]}>
              <input
                type="checkbox"
                defaultChecked={community.birthdays?.enabled}
              />
              <span>Enable birthday announcements</span>
            </label>
          </div>

          <div style={styles["settingGroup"]}>
            <label style={styles["label"]}>Announcement Channel</label>
            <input
              type="text"
              style={styles["input"]}
              placeholder="Channel ID"
              defaultValue={community.birthdays?.channelId || ""}
            />
          </div>

          <div style={styles["settingGroup"]}>
            <label style={styles["label"]}>Birthday Role (optional)</label>
            <input
              type="text"
              style={styles["input"]}
              placeholder="Role ID"
              defaultValue={community.birthdays?.roleId || ""}
            />
          </div>

          <div style={styles["settingGroup"]}>
            <label style={styles["label"]}>Announce At (UTC)</label>
            <input
              type="time"
              style={styles["input"]}
              defaultValue={community.birthdays?.announceAt || "00:00"}
            />
          </div>

          <p style={styles["settingHelp"]}>
            Members set their birthday with /birthday set (MM-DD format, no year stored).
          </p>
        </section>
      </div>
    </div>
  );
}

function roleMenuTypeColor(type: string): string {
  switch (type) {
    case "buttons": return "#5865f2";
    case "select": return "#3BA55D";
    case "reactions": return "#FAA61A";
    default: return "#6b7280";
  }
}

function roleMenuModeColor(mode: string): string {
  switch (mode) {
    case "toggle": return "#5865f2";
    case "unique": return "#ED4245";
    case "add-only": return "#3BA55D";
    default: return "#6b7280";
  }
}

function suggestionStatusColor(status: string): string {
  switch (status) {
    case "pending": return "#FAA61A";
    case "accepted": return "#3BA55D";
    case "denied": return "#ED4245";
    case "implemented": return "#5865f2";
    default: return "#6b7280";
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
  roleMenusList: {
    display: "flex",
    flexDirection: "column",
    gap: 16,
  },
  roleMenuCard: {
    background: "#f9fafb",
    border: "1px solid #e5e7eb",
    borderRadius: 8,
    padding: 16,
  },
  roleMenuHeader: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "flex-start",
    marginBottom: 12,
  },
  roleMenuMeta: {
    display: "flex",
    flexWrap: "wrap",
    gap: 8,
    marginTop: 8,
    fontSize: 12,
  },
  roleMenuActions: {
    display: "flex",
    gap: 8,
  },
  roleMenuOptions: {
    display: "flex",
    flexWrap: "wrap",
    gap: 8,
  },
  roleOption: {
    display: "flex",
    alignItems: "center",
    gap: 8,
    padding: "6px 10px",
    background: "#ffffff",
    border: "1px solid #e5e7eb",
    borderRadius: 6,
  },
  optionEmoji: { fontSize: 16 },
  optionLabel: { fontSize: 13, color: "#374151" },
  optionRole: { fontSize: 11, color: "#9ca3af" },
  muted: { color: "#9ca3af", fontSize: 12 },
  placeholder: {
    color: "#9ca3af",
    fontSize: 14,
    textAlign: "center",
    padding: 20,
  },
  placeholderSub: {
    margin: "8px 0 0 0",
    fontSize: 12,
  },
  giveawaysList: {
    display: "flex",
    flexDirection: "column",
    gap: 12,
  },
  giveawayCard: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "flex-start",
    padding: 16,
    background: "#f9fafb",
    border: "1px solid #e5e7eb",
    borderRadius: 8,
    gap: 16,
  },
  giveawayInfo: { flex: 1 },
  giveawayMeta: {
    display: "flex",
    flexWrap: "wrap",
    gap: 12,
    marginTop: 8,
    fontSize: 13,
    color: "#6b7280",
  },
  giveawayReqs: {
    marginTop: 8,
    fontSize: 12,
    color: "#9ca3af",
  },
  giveawayActions: {
    display: "flex",
    gap: 8,
  },
  suggestionsList: {
    display: "flex",
    flexDirection: "column",
    gap: 8,
    marginTop: 16,
  },
  suggestionItem: {
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    padding: "12px",
    background: "#f9fafb",
    border: "1px solid #e5e7eb",
    borderRadius: 8,
  },
  suggestionContent: { flex: 1 },
  suggestionVotes: {
    display: "flex",
    gap: 16,
    fontSize: 13,
    color: "#6b7280",
    margin: "0 16px",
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