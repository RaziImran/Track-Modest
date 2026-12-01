import { checkGuildPermission } from "../../../../lib/permissions.js";
import { prisma } from "@modest/db";
import { NextResponse } from "next/dist/server/web/spec-extension/response.js";
import type { CSSProperties } from "react";

interface SettingsHistoryPageProps {
  params: Promise<{ guildId: string }>;
}

export default async function SettingsHistoryPage({ params }: SettingsHistoryPageProps) {
  const { guildId } = await params;
  const check = await checkGuildPermission(guildId);

  if (!check.permitted) {
    if (check.errorResponse?.status === 401) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
      return NextResponse.json({ error: "Not Found" }, { status: 404 });
    }

  // Fetch config history
  const history = await prisma.configHistory.findMany({
    where: { guildId },
    orderBy: { createdAt: "desc" },
    take: 100,
  });

  // Group by source for filter
  const sources = [
    "wizard",
    "settings",
    "dashboard",
    "assistant",
    "auto",
  ];

  return (
    <div style={styles["page"]}>
      <div style={styles["header"]}>
        <h1 style={styles["heading"]}>Settings History</h1>
        <p style={styles["sub"]}>
          ConfigHistory with undo — all configuration changes tracked
        </p>
      </div>

      <div style={styles["grid"]}>
        {/* Filters */}
        <section style={styles["card"]}>
          <h2 style={styles["cardTitle"]}>Filters</h2>
          <div style={styles["filterRow"]}>
            <select style={styles["select"]} defaultValue="all">
              <option value="all">All Sources</option>
              {sources.map((s) => (
                <option key={s} value={s}>
                  {s.charAt(0).toUpperCase() + s.slice(1)}
                </option>
              ))}
            </select>
            <select style={styles["select"]} defaultValue="30">
              <option value="7">Last 7 days</option>
              <option value="30" selected>Last 30 days</option>
              <option value="90">Last 90 days</option>
              <option value="all">All time</option>
            </select>
            <input
              type="text"
              style={styles["input"]}
              placeholder="Search path (e.g., overrides.automod)"
            />
          </div>
        </section>

        {/* History Table */}
        <section style={styles["cardFull"]}>
          <h2 style={styles["cardTitle"]}>Change Log</h2>
          <p style={styles["help"]}>
            Showing last 100 changes. Click "Undo" to revert a change (creates a
            new history entry).
          </p>

          {history.length > 0 ? (
            <div style={styles["historyTable"]}>
              <table style={styles["table"]}>
                <thead>
                  <tr style={styles["thead"]}>
                    <th style={styles["th"]}>Time</th>
                    <th style={styles["th"]}>Actor</th>
                    <th style={styles["th"]}>Source</th>
                    <th style={styles["th"]}>Path</th>
                    <th style={styles["th"]}>Old Value</th>
                    <th style={styles["th"]}>New Value</th>
                    <th style={styles["th"]}>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {history.map((h) => (
                    <tr key={h.id} style={styles["tr"]}>
                      <td style={styles["td"]}>
                        {new Date(h.createdAt).toLocaleString()}
                      </td>
                      <td style={styles["td"]}>
                        <code>{h.actorId}</code>
                      </td>
                      <td style={styles["td"]}>
                        <span
                          style={{
                            ...styles["sourceBadge"],
                            background: sourceColor(h.source),
                          }}
                        >
                          {h.source}
                        </span>
                      </td>
                      <td style={styles["td"]}>
                        <code style={styles["pathCode"]}>{h.path}</code>
                      </td>
                      <td style={styles["td"]}>
                        <pre style={styles["valuePre"]}>
                          {h.oldValue ? JSON.stringify(h.oldValue, null, 2) : "(none)"}
                        </pre>
                      </td>
                      <td style={styles["td"]}>
                        <pre style={styles["valuePre"]}>
                          {h.newValue ? JSON.stringify(h.newValue, null, 2) : "(none)"}
                        </pre>
                      </td>
                      <td style={styles["td"]}>
                        <button
                          style={styles["btnUndo"]}
                          onClick={() => {}}
                        >
                          Undo
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p style={styles["empty"]}>No configuration changes recorded yet.</p>
          )}
        </section>

        {/* Undo Preview */}
        <section style={styles["cardFull"]}>
          <h2 style={styles["cardTitle"]}>Undo Preview</h2>
          <p style={styles["help"]}>
            Select a change above to see what would be reverted.
          </p>

          <div style={styles["placeholder"]}>
            <div style={styles["previewCard"]}>
              <h3 style={styles["previewTitle"]}>No change selected</h3>
              <p style={styles["placeholderSub"]}>
                Click "Undo" on a row to preview the reversal
              </p>
            </div>
          </div>

          <details style={styles["details"]}>
            <summary style={styles["summary"]}>Example: What an undo preview looks like</summary>
            <div style={styles["previewExample"]}>
              <div style={styles["previewSection"]}>
                <h4 style={styles["previewSectionTitle"]}>
                  Change #1234 — dashboard — 2 hours ago
                </h4>
                <p style={styles["previewSectionDesc"]}>
                  Actor: <code>123456789</code> • Path:{" "}
                  <code>overrides.automod.spam.maxMessages</code>
                </p>
                <div style={styles["diffRow"]}>
                  <div style={styles["diffColumn"]}>
                    <span style={styles["diffLabel"]}>Current Value</span>
                    <pre style={styles["diffValue"]}>5</pre>
                  </div>
                  <div style={styles["diffArrow"]}>←</div>
                  <div style={styles["diffColumn"]}>
                    <span style={styles["diffLabel"]}>After Undo</span>
                    <pre style={styles["diffValue"]}>3</pre>
                  </div>
                </div>
                <p style={styles["previewNote"]}>
                  Undoing will set maxMessages back to 3 and create a new history
                  entry with source "undo".
                </p>
              </div>
            </div>
          </details>
        </section>

        {/* Bulk Operations */}
        <section style={styles["card"]}>
          <h2 style={styles["cardTitle"]}>Bulk Operations</h2>
          <p style={styles["help"]}>Dangerous actions — use with caution.</p>

          <div style={styles["bulkActions"]}>
            <div style={styles["bulkItem"]}>
              <div>
                <strong>Export Full History</strong>
                <p style={styles["bulkDesc"]}>
                  Download all ConfigHistory entries as JSON/CSV.
                </p>
              </div>
              <button style={styles["btnSecondary"]}>Export</button>
            </div>

            <div style={styles["bulkItem"]}>
              <div>
                <strong>Purge Old History</strong>
                <p style={styles["bulkDesc"]}>
                  Delete entries older than 90 days (keeps last 1000).
                </p>
              </div>
              <button style={{ ...styles["btnGhost"], color: "#ED4245" }}>
                Purge
              </button>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}

function sourceColor(source: string): string {
  switch (source) {
    case "wizard": return "#5865f2";
    case "settings": return "#3BA55D";
    case "dashboard": return "#FAA61A";
    case "assistant": return "#ED4245";
    case "auto": return "#6b7280";
    default: return "#9ca3af";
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
  filterRow: {
    display: "flex",
    gap: 12,
    flexWrap: "wrap",
  },
  select: {
    padding: "8px 12px",
    border: "1px solid #d1d5db",
    borderRadius: 6,
    fontSize: 14,
    background: "#ffffff",
    color: "#111827",
    minWidth: 180,
  },
  input: {
    flex: 1,
    minWidth: 250,
    padding: "8px 12px",
    border: "1px solid #d1d5db",
    borderRadius: 6,
    fontSize: 14,
  },
  historyTable: {
    overflowX: "auto",
  },
  table: {
    width: "100%",
    borderCollapse: "collapse",
    fontSize: 12,
  },
  thead: {
    background: "#f9fafb",
  },
  th: {
    textAlign: "left",
    padding: "8px 10px",
    borderBottom: "1px solid #e5e7eb",
    fontWeight: 600,
    color: "#374151",
    fontSize: 11,
    textTransform: "uppercase",
    letterSpacing: "0.05em",
  },
  tr: {
    borderBottom: "1px solid #f3f4f6",
  },
  td: {
    padding: "10px 10px",
    color: "#374151",
    verticalAlign: "top",
  },
  sourceBadge: {
    display: "inline-block",
    padding: "2px 8px",
    borderRadius: 9999,
    fontSize: 10,
    fontWeight: 600,
    color: "#ffffff",
    textTransform: "uppercase",
  },
  pathCode: {
    fontSize: 11,
    background: "#f3f4f6",
    padding: "2px 6px",
    borderRadius: 4,
    whiteSpace: "nowrap",
    overflow: "hidden",
    textOverflow: "ellipsis",
    maxWidth: 250,
    display: "inline-block",
  },
  valuePre: {
    margin: 0,
    fontSize: 10,
    fontFamily: "monospace",
    background: "#f9fafb",
    padding: "6px 8px",
    borderRadius: 4,
    maxHeight: 100,
    overflow: "auto",
    whiteSpace: "pre-wrap",
    wordBreak: "break-word",
  },
  btnUndo: {
    background: "#fef3c7",
    color: "#92400e",
    border: "1px solid #fcd34d",
    padding: "4px 12px",
    borderRadius: 6,
    fontSize: 12,
    fontWeight: 600,
    cursor: "pointer",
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
  },
  previewSection: {
    background: "#fff",
    border: "1px solid #e5e7eb",
    borderRadius: 6,
    padding: 16,
  },
  previewSectionTitle: {
    margin: "0 0 8px 0",
    fontSize: 14,
    fontWeight: 600,
    color: "#111827",
  },
  previewSectionDesc: {
    margin: "0 0 12px 0",
    fontSize: 12,
    color: "#6b7280",
  },
  diffRow: {
    display: "flex",
    alignItems: "center",
    gap: 16,
  },
  diffColumn: { flex: 1 },
  diffLabel: {
    display: "block",
    fontSize: 11,
    color: "#6b7280",
    marginBottom: 4,
  },
  diffValue: {
    margin: 0,
    fontSize: 14,
    fontWeight: 600,
    fontFamily: "monospace",
    background: "#f9fafb",
    padding: "8px 12px",
    borderRadius: 6,
  },
  diffArrow: {
    fontSize: 20,
    color: "#5865f2",
    fontWeight: 700,
  },
  previewNote: {
    margin: "12px 0 0 0",
    fontSize: 12,
    color: "#6b7280",
  },
  bulkActions: {
    display: "flex",
    flexDirection: "column",
    gap: 16,
  },
  bulkItem: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    padding: 16,
    background: "#f9fafb",
    border: "1px solid #e5e7eb",
    borderRadius: 8,
  },
  bulkDesc: {
    margin: "4px 0 0 0",
    fontSize: 13,
    color: "#6b7280",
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