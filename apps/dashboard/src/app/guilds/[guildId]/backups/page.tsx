import { checkGuildPermission } from "../../../../lib/permissions.js";
import { prisma } from "@modest/db";
import { NextResponse } from "next/dist/server/web/spec-extension/response.js";
import type { CSSProperties } from "react";

interface BackupsPageProps {
  params: Promise<{ guildId: string }>;
}

export default async function BackupsPage({ params }: BackupsPageProps) {
  const { guildId } = await params;
  const check = await checkGuildPermission(guildId);

  if (!check.permitted) {
    if (check.errorResponse?.status === 401) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
      return NextResponse.json({ error: "Not Found" }, { status: 404 });
    }

  // Fetch backups
  const backups = await prisma.backup.findMany({
    where: { guildId },
    orderBy: { createdAt: "desc" },
    take: 50,
  });

  // Format bytes
  function formatBytes(bytes: number): string {
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  }

  return (
    <div style={styles["page"]}>
      <div style={styles["header"]}>
        <h1 style={styles["heading"]}>Backups</h1>
        <p style={styles["sub"]}>
          Create, list, and restore configuration backups
        </p>
      </div>

      <div style={styles["grid"]}>
        {/* Create Backup */}
        <section style={styles["card"]}>
          <h2 style={styles["cardTitle"]}>Create New Backup</h2>
          <p style={styles["help"]}>
            Snapshots roles, channels, permissions, and settings. Use before major
            changes or as scheduled backups.
          </p>

          <div style={styles["settingGroup"]}>
            <label style={styles["label"]}>Backup Name (optional)</label>
            <input
              type="text"
              style={styles["input"]}
              placeholder="e.g., Before automod overhaul"
            />
          </div>

          <div style={styles["settingGroup"]}>
            <label style={styles["label"]}>Include</label>
            <div style={styles["checkboxGrid"]}>
              <label style={styles["checkboxLabel"]}>
                <input type="checkbox" defaultChecked /> Roles & Permissions
              </label>
              <label style={styles["checkboxLabel"]}>
                <input type="checkbox" defaultChecked /> Channels & Categories
              </label>
              <label style={styles["checkboxLabel"]}>
                <input type="checkbox" defaultChecked /> Bot Settings (config)
              </label>
              <label style={styles["checkboxLabel"]}>
                <input type="checkbox" /> Custom Commands
              </label>
              <label style={styles["checkboxLabel"]}>
                <input type="checkbox" /> Role Menus
              </label>
              <label style={styles["checkboxLabel"]}>
                <input type="checkbox" /> Starboard Config
              </label>
            </div>
          </div>

          <button style={styles["btnPrimary"]}>Create Backup</button>
        </section>

        {/* Backup List */}
        <section style={styles["cardFull"]}>
          <h2 style={styles["cardTitle"]}>Backup History</h2>
          <p style={styles["help"]}>
            Most recent first. Restore preview shows what would change.
          </p>

          {backups.length > 0 ? (
            <div style={styles["backupsTable"]}>
              <table style={styles["table"]}>
                <thead>
                  <tr style={styles["thead"]}>
                    <th style={styles["th"]}>#</th>
                    <th style={styles["th"]}>Created</th>
                    <th style={styles["th"]}>Created By</th>
                    <th style={styles["th"]}>Size</th>
                    <th style={styles["th"]}>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {backups.map((b) => (
                    <tr key={b.id} style={styles["tr"]}>
                      <td style={styles["td"]}>#{b.id}</td>
                      <td style={styles["td"]}>
                        {new Date(b.createdAt).toLocaleString()}
                      </td>
                      <td style={styles["td"]}>
                        <code>{b.createdBy}</code>
                      </td>
                      <td style={styles["td"]}>{formatBytes(b.sizeBytes)}</td>
                      <td style={styles["td"]}>
                        <div style={styles["actionButtons"]}>
                          <button style={styles["btnGhost"]}>Preview</button>
                          <button
                            style={{
                              ...styles["btnGhost"],
                              color: "#ED4245",
                            }}
                          >
                            Restore
                          </button>
                          <button
                            style={{
                              ...styles["btnGhost"],
                              color: "#ED4245",
                            }}
                          >
                            Delete
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p style={styles["empty"]}>No backups yet. Create your first backup above.</p>
          )}
        </section>

        {/* Restore Preview Modal Placeholder */}
        <section style={styles["cardFull"]}>
          <h2 style={styles["cardTitle"]}>Restore Preview</h2>
          <p style={styles["help"]}>
            Select a backup above to preview changes. Shows added/removed/modified
            roles, channels, permissions, and settings.
          </p>

          <div style={styles["placeholder"]}>
            <div style={styles["previewCard"]}>
              <h3 style={styles["previewTitle"]}>No backup selected</h3>
              <p style={styles["placeholderSub"]}>
                Click "Preview" on a backup to see the diff
              </p>
            </div>
          </div>

          {/* Example preview structure (shown when backup selected) */}
          <details style={styles["details"]}>
            <summary style={styles["summary"]}>Example: What a restore preview looks like</summary>
            <div style={styles["previewExample"]}>
              <div style={styles["previewSection"]}>
                <h4 style={styles["previewSectionTitle"]}>Roles (3 changes)</h4>
                <ul style={styles["diffList"]}>
                  <li style={styles["diffAdd"]}>+ Role "Moderator" (permissions: 0x...) </li>
                  <li style={styles["diffMod"]}>~ Role "Member" — added MANAGE_MESSAGES</li>
                  <li style={styles["diffRemove"]}>- Role "OldBot" (deleted)</li>
                </ul>
              </div>
              <div style={styles["previewSection"]}>
                <h4 style={styles["previewSectionTitle"]}>Channels (2 changes)</h4>
                <ul style={styles["diffList"]}>
                  <li style={styles["diffAdd"]}>+ #mod-log (text, category: Staff)</li>
                  <li style={styles["diffMod"]}>~ #general — topic updated</li>
                </ul>
              </div>
              <div style={styles["previewSection"]}>
                <h4 style={styles["previewSectionTitle"]}>Settings (5 changes)</h4>
                <ul style={styles["diffList"]}>
                  <li style={styles["diffMod"]}>~ strictness: BALANCED → STRICT</li>
                  <li style={styles["diffMod"]}>~ modLogChannelId: null → 123...</li>
                  <li style={styles["diffAdd"]}>+ automod.modules.spam = true</li>
                  <li style={styles["diffMod"]}>~ welcome.message updated</li>
                  <li style={styles["diffRemove"]}>- economy.shop[2] removed</li>
                </ul>
              </div>
            </div>
          </details>
        </section>

        {/* Auto-Backup Settings */}
        <section style={styles["card"]}>
          <h2 style={styles["cardTitle"]}>Automatic Backups</h2>
          <p style={styles["help"]}>
            Schedule automatic backups before config changes or on a timer.
          </p>

          <div style={styles["settingGroup"]}>
            <label style={styles["switchLabel"]}>
              <input type="checkbox" defaultChecked />
              <span>Auto-backup before /settings changes</span>
            </label>
          </div>

          <div style={styles["settingGroup"]}>
            <label style={styles["switchLabel"]}>
              <input type="checkbox" />
              <span>Daily automatic backup (at 03:00 UTC)</span>
            </label>
          </div>

          <div style={styles["settingGroup"]}>
            <label style={styles["label"]}>Max Auto-Backups to Keep</label>
            <input type="number" style={styles["input"]} defaultValue="10" min="1" max="100" />
          </div>

          <div style={styles["settingGroup"]}>
            <label style={styles["label"]}>Max Manual Backups to Keep</label>
            <input type="number" style={styles["input"]} defaultValue="20" min="1" max="100" />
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
  checkboxGrid: {
    display: "grid",
    gridTemplateColumns: "repeat(2, 1fr)",
    gap: 8,
  },
  checkboxLabel: {
    display: "flex",
    alignItems: "center",
    gap: 8,
    fontSize: 13,
    color: "#374151",
    cursor: "pointer",
  },
  switchLabel: {
    display: "flex",
    alignItems: "center",
    gap: 10,
    fontSize: 14,
    color: "#374151",
    cursor: "pointer",
  },
  backupsTable: {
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
  actionButtons: {
    display: "flex",
    gap: 8,
  },
  placeholder: {
    color: "#9ca3af",
    fontSize: 14,
    textAlign: "center",
    padding: 32,
  },
  previewCard: {
    background: "#f9fafb",
    border: "2px dashed #d1d5db",
    borderRadius: 8,
    padding: 32,
  },
  previewTitle: {
    margin: "0 0 8px 0",
    fontSize: 16,
    color: "#374151",
  },
  placeholderSub: {
    margin: 0,
    color: "#9ca3af",
  },
  details: {
    marginTop: 24,
    padding: 16,
    background: "#f0f9ff",
    border: "1px solid #bae6fd",
    borderRadius: 8,
  },
  summary: {
    cursor: "pointer",
    fontSize: 13,
    fontWeight: 600,
    color: "#0369a1",
  },
  previewExample: {
    marginTop: 12,
    display: "flex",
    flexDirection: "column",
    gap: 16,
  },
  previewSection: {
    background: "#fff",
    border: "1px solid #e5e7eb",
    borderRadius: 6,
    padding: 12,
  },
  previewSectionTitle: {
    margin: "0 0 8px 0",
    fontSize: 13,
    fontWeight: 600,
    color: "#111827",
  },
  diffList: {
    listStyle: "none",
    padding: 0,
    margin: 0,
    display: "flex",
    flexDirection: "column",
    gap: 4,
  },
  diffAdd: {
    color: "#3BA55D",
    fontFamily: "monospace",
    fontSize: 12,
  },
  diffMod: {
    color: "#5865f2",
    fontFamily: "monospace",
    fontSize: 12,
  },
  diffRemove: {
    color: "#ED4245",
    fontFamily: "monospace",
    fontSize: 12,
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
  empty: {
    color: "#9ca3af",
    fontSize: 14,
    textAlign: "center",
    padding: 20,
  },
};