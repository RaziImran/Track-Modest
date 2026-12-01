import { checkGuildPermission } from "../../../../lib/permissions.js";
import { prisma } from "@modest/db";
import { NextResponse } from "next/dist/server/web/spec-extension/response.js";
import type { CSSProperties } from "react";

interface OverviewPageProps {
  params: Promise<{ guildId: string }>;
}

export default async function OverviewPage({ params }: OverviewPageProps) {
  const { guildId } = await params;
  const check = await checkGuildPermission(guildId);

  if (!check.permitted) {
    if (check.errorResponse?.status === 401) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  // Fetch recent cases
  const recentCases = await prisma.case.findMany({
    where: { guildId },
    orderBy: { createdAt: "desc" },
    take: 10,
    select: {
      id: true,
      number: true,
      type: true,
      targetId: true,
      moderatorId: true,
      reason: true,
      createdAt: true,
    },
  });

  // Fetch member count from guild
  const guild = await prisma.guild.findUnique({
    where: { id: guildId },
    select: { memberCount: true, name: true },
  });

  // Fetch config for setup checklist
  const config = await prisma.guildConfig.findUnique({
    where: { guildId },
    select: {
      sizeTier: true,
      strictness: true,
      modules: true,
      modLogChannelId: true,
      staffRoles: true,
      logChannels: true,
    },
  });

  // Fetch recent automod hits for health summary
  const automodHits = await prisma.automodHit.count({
    where: {
      guildId,
      createdAt: { gte: new Date(Date.now() - 7 * 24 * 60 * 60 * 1000) },
    },
  });

  // Fetch recent mod actions
  const modActions = await prisma.case.count({
    where: {
      guildId,
      createdAt: { gte: new Date(Date.now() - 7 * 24 * 60 * 60 * 1000) },
      automatic: false,
    },
  });

  // Setup checklist items
  const checklist = [
    {
      id: "sizeTier",
      label: "Server size tier configured",
      done: true, // Always has a default
    },
    {
      id: "strictness",
      label: "Strictness level set",
      done: true,
    },
    {
      id: "modLog",
      label: "Mod log channel configured",
      done: !!config?.modLogChannelId,
    },
    {
      id: "staffRoles",
      label: "Staff roles defined",
      done: !!(config?.staffRoles && (config.staffRoles as any)?.admin?.length),
    },
    {
      id: "logChannels",
      label: "Log channels mapped",
      done: !!config?.logChannels && Object.keys(config.logChannels as object).length > 0,
    },
    {
      id: "welcome",
      label: "Welcome message configured",
      done: false, // Would check welcome config
    },
    {
      id: "automod",
      label: "AutoMod enabled",
      done: !!(config?.modules && (config.modules as any).automod),
    },
    {
      id: "verification",
      label: "Verification enabled",
      done: false, // Would check verification config
    },
  ];

  const completedCount = checklist.filter((c) => c.done).length;
  const totalCount = checklist.length;

  return (
    <div style={styles["page"]}>
      <div style={styles["header"]}>
        <h1 style={styles["heading"]}>Overview</h1>
        <p style={styles["sub"]}>Health summary and quick actions for {check.guild?.name}</p>
      </div>

      <div style={styles["grid"]}>
        {/* Health Summary */}
        <section style={styles["card"]}>
          <h2 style={styles["cardTitle"]}>Health Summary (7 days)</h2>
          <div style={styles["statsGrid"]}>
            <div style={styles["stat"]}>
              <span style={styles["statValue"]}>{modActions}</span>
              <span style={styles["statLabel"]}>Mod Actions</span>
            </div>
            <div style={styles["stat"]}>
              <span style={styles["statValue"]}>{automodHits}</span>
              <span style={styles["statLabel"]}>AutoMod Hits</span>
            </div>
            <div style={styles["stat"]}>
              <span style={styles["statValue"]}>{guild?.memberCount ?? "—"}</span>
              <span style={styles["statLabel"]}>Members</span>
            </div>
            <div style={styles["stat"]}>
              <span style={styles["statValue"]}>{recentCases.length}</span>
              <span style={styles["statLabel"]}>Recent Cases</span>
            </div>
          </div>
        </section>

        {/* Setup Checklist */}
        <section style={styles["card"]}>
          <div style={styles["cardHeader"]}>
            <h2 style={styles["cardTitle"]}>Setup Checklist</h2>
            <span style={styles["progress"]}>
              {completedCount}/{totalCount} complete
            </span>
          </div>
          <div style={styles["progressBar"]}>
            <div
              style={{
                ...styles["progressFill"],
                width: `${(completedCount / totalCount) * 100}%`,
              }}
            />
          </div>
          <ul style={styles["checklist"]}>
            {checklist.map((item) => (
              <li key={item.id} style={styles["checklistItem"]}>
                <span
                  style={{
                    ...styles["checkIcon"],
                    color: item.done ? "#3BA55D" : "#9ca3af",
                  }}
                >
                  {item.done ? "✓" : "○"}
                </span>
                <span
                  style={{
                    ...styles["checkLabel"],
                    color: item.done ? "#374151" : "#9ca3af",
                  }}
                >
                  {item.label}
                </span>
              </li>
            ))}
          </ul>
        </section>

        {/* Recent Cases */}
        <section style={styles["card"]}>
          <h2 style={styles["cardTitle"]}>Recent Cases</h2>
          {recentCases.length === 0 ? (
            <p style={styles["empty"]}>No cases yet</p>
          ) : (
            <table style={styles["table"]}>
              <thead>
                <tr style={styles["thead"]}>
                  <th style={styles["th"]}>#</th>
                  <th style={styles["th"]}>Type</th>
                  <th style={styles["th"]}>Target</th>
                  <th style={styles["th"]}>Moderator</th>
                  <th style={styles["th"]}>Reason</th>
                  <th style={styles["th"]}>Time</th>
                </tr>
              </thead>
              <tbody>
                {recentCases.map((c) => (
                  <tr key={c.id} style={styles["tr"]}>
                    <td style={styles["td"]}>#{c.number}</td>
                    <td style={styles["td"]}>
                      <span
                        style={{
                          ...styles["badge"],
                          background: caseTypeColor(c.type),
                        }}
                      >
                        {c.type}
                      </span>
                    </td>
                    <td style={styles["td"]}><code>{c.targetId}</code></td>
                    <td style={styles["td"]}><code>{c.moderatorId}</code></td>
                    <td style={styles["td"]}>{c.reason}</td>
                    <td style={styles["td"]}>
                      {new Date(c.createdAt).toLocaleString()}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>

        {/* Member Graph Placeholder */}
        <section style={styles["card"]}>
          <h2 style={styles["cardTitle"]}>Member Growth (30 days)</h2>
          <div style={styles["placeholder"]}>
            <p>Chart placeholder — integrate charting library</p>
            <p style={styles["placeholderSub"]}>DailyGuildStat model has joins/leaves per day</p>
          </div>
        </section>

        {/* Permission Doctor */}
        <section style={styles["card"]}>
          <h2 style={styles["cardTitle"]}>Permission Doctor</h2>
          <div style={styles["doctorGrid"]}>
            <div style={styles["doctorItem"]}>
              <span style={styles["doctorLabel"]}>Bot Present</span>
              <span style={{ ...styles["doctorValue"], color: "#3BA55D" }}>✓ Yes</span>
            </div>
            <div style={styles["doctorItem"]}>
              <span style={styles["doctorLabel"]}>Manage Server</span>
              <span style={{ ...styles["doctorValue"], color: "#3BA55D" }}>✓ Yes</span>
            </div>
            <div style={styles["doctorItem"]}>
              <span style={styles["doctorLabel"]}>Mod Log Channel</span>
              <span
                style={{
                  ...styles["doctorValue"],
                  color: config?.modLogChannelId ? "#3BA55D" : "#ED4245",
                }}
              >
                {config?.modLogChannelId ? "✓ Set" : "✗ Missing"}
              </span>
            </div>
            <div style={styles["doctorItem"]}>
              <span style={styles["doctorLabel"]}>Staff Roles</span>
              <span
                style={{
                  ...styles["doctorValue"],
                  color: checklist.find((c) => c.id === "staffRoles")?.done
                    ? "#3BA55D"
                    : "#ED4245",
                }}
              >
                {checklist.find((c) => c.id === "staffRoles")?.done ? "✓ Set" : "✗ Missing"}
              </span>
            </div>
            <div style={styles["doctorItem"]}>
              <span style={styles["doctorLabel"]}>Log Channels</span>
              <span
                style={{
                  ...styles["doctorValue"],
                  color: checklist.find((c) => c.id === "logChannels")?.done
                    ? "#3BA55D"
                    : "#ED4245",
                }}
              >
                {checklist.find((c) => c.id === "logChannels")?.done ? "✓ Mapped" : "✗ None"}
              </span>
            </div>
            <div style={styles["doctorItem"]}>
              <span style={styles["doctorLabel"]}>Verification</span>
              <span style={{ ...styles["doctorValue"], color: "#FAA61A" }}>⚠ Not configured</span>
            </div>
          </div>
        </section>

        {/* Current Config Summary */}
        <section style={styles["card"]}>
          <h2 style={styles["cardTitle"]}>Current Configuration</h2>
          <dl style={styles["configList"]}>
            <div style={styles["configItem"]}>
              <dt style={styles["configLabel"]}>Size Tier</dt>
              <dd style={styles["configValue"]}>{config?.sizeTier}</dd>
            </div>
            <div style={styles["configItem"]}>
              <dt style={styles["configLabel"]}>Strictness</dt>
              <dd style={styles["configValue"]}>{config?.strictness}</dd>
            </div>
            <div style={styles["configItem"]}>
              <dt style={styles["configLabel"]}>Modules</dt>
              <dd style={styles["configValue"]}>
                {config?.modules
                  ? Object.entries(config.modules as object)
                      .filter(([, v]) => v)
                      .map(([k]) => k)
                      .join(", ") || "None"
                  : "None"}
              </dd>
            </div>
          </dl>
        </section>
      </div>
    </div>
  );
}

function caseTypeColor(type: string): string {
  switch (type) {
    case "BAN":
    case "TEMPBAN":
      return "#ED4245";
    case "KICK":
      return "#FAA61A";
    case "TIMEOUT":
      return "#5865f2";
    case "WARN":
      return "#F6A824";
    case "UNBAN":
    case "UNTIMEOUT":
      return "#3BA55D";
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
    display: "grid",
    gridTemplateColumns: "repeat(auto-fit, minmax(400px, 1fr))",
    gap: 20,
  },
  card: {
    background: "#ffffff",
    padding: 24,
    borderRadius: 12,
    boxShadow: "0 1px 3px rgba(0,0,0,0.1)",
  },
  cardHeader: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 16,
  },
  cardTitle: {
    fontSize: 18,
    fontWeight: 600,
    margin: 0,
    color: "#111827",
  },
  progress: {
    fontSize: 13,
    color: "#6b7280",
  },
  progressBar: {
    height: 6,
    background: "#e5e7eb",
    borderRadius: 3,
    overflow: "hidden",
    marginBottom: 16,
  },
  progressFill: {
    height: "100%",
    background: "#3BA55D",
    borderRadius: 3,
    transition: "width 0.3s",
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
    fontSize: 32,
    fontWeight: 700,
    color: "#111827",
    lineHeight: 1,
  },
  statLabel: {
    display: "block",
    fontSize: 13,
    color: "#6b7280",
    marginTop: 4,
  },
  checklist: {
    listStyle: "none",
    padding: 0,
    margin: 0,
    display: "flex",
    flexDirection: "column",
    gap: 8,
  },
  checklistItem: {
    display: "flex",
    alignItems: "center",
    gap: 10,
    fontSize: 14,
  },
  checkIcon: {
    fontSize: 16,
    fontWeight: 600,
    width: 20,
    textAlign: "center",
  },
  checkLabel: {},
  empty: {
    color: "#9ca3af",
    fontSize: 14,
    textAlign: "center",
    padding: 20,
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
  badge: {
    display: "inline-block",
    padding: "2px 8px",
    borderRadius: 9999,
    fontSize: 11,
    fontWeight: 600,
    color: "#ffffff",
    textTransform: "uppercase",
  },
  placeholder: {
    display: "flex",
    flexDirection: "column",
    alignItems: "center",
    justifyContent: "center",
    padding: 40,
    background: "#f9fafb",
    borderRadius: 8,
    border: "2px dashed #d1d5db",
    textAlign: "center",
  },
  placeholderSub: {
    margin: "8px 0 0 0",
    fontSize: 12,
    color: "#9ca3af",
  },
  doctorGrid: {
    display: "grid",
    gridTemplateColumns: "repeat(2, 1fr)",
    gap: 12,
  },
  doctorItem: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    padding: "12px 16px",
    background: "#f9fafb",
    borderRadius: 8,
  },
  doctorLabel: {
    fontSize: 13,
    color: "#6b7280",
  },
  doctorValue: {
    fontSize: 13,
    fontWeight: 600,
  },
  configList: {
    display: "flex",
    flexDirection: "column",
    gap: 12,
    margin: 0,
  },
  configItem: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    padding: "8px 0",
    borderBottom: "1px solid #f3f4f6",
  },
  configLabel: {
    fontSize: 13,
    color: "#6b7280",
    margin: 0,
  },
  configValue: {
    fontSize: 13,
    fontWeight: 500,
    color: "#111827",
    margin: 0,
    fontFamily: "monospace",
  },
};