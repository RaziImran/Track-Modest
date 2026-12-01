import { checkGuildPermission } from "../../../../lib/permissions.js";
import { prisma } from "@modest/db";
import { NextResponse } from "next/dist/server/web/spec-extension/response.js";
import type { CSSProperties } from "react";

interface AnalyticsPageProps {
  params: Promise<{ guildId: string }>;
}

export default async function AnalyticsPage({ params }: AnalyticsPageProps) {
  const { guildId } = await params;
  const check = await checkGuildPermission(guildId);

  if (!check.permitted) {
    if (check.errorResponse?.status === 401) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    return NextResponse.json({ error: "Not Found" }, { status: 404 });
  }

  // Fetch daily stats for last 30 days
  const dailyStats = await prisma.dailyGuildStat.findMany({
    where: {
      guildId,
      date: {
        gte: new Date(Date.now() - 30 * 24 * 60 * 60 * 1000)
          .toISOString()
          .split("T")[0],
      },
    },
    orderBy: { date: "asc" },
  });

  // Aggregate totals
  const totals = dailyStats.reduce(
    (acc, d) => {
      acc.messages += d.messages;
      acc.joins += d.joins;
      acc.leaves += d.leaves;
      acc.activeUsers += d.activeUsers;
      acc.voiceMinutes += d.voiceMinutes;
      acc.automodHits += d.automodHits;
      acc.modActions += d.modActions;
      return acc;
    },
    {
      messages: 0,
      joins: 0,
      leaves: 0,
      activeUsers: 0,
      voiceMinutes: 0,
      automodHits: 0,
      modActions: 0,
    },
  );

  const avgActiveUsers =
    dailyStats.length > 0 ? totals.activeUsers / dailyStats.length : 0;
  const netGrowth = totals.joins - totals.leaves;

  // Hourly distribution (average across days)
  const hourlyAvg = new Array(24).fill(0);
  dailyStats.forEach((d) => {
    const hourly = (d.hourly as number[]) || [];
    hourly.forEach((count, h) => {
      hourlyAvg[h] += count;
    });
  });
  hourlyAvg.forEach((v, i) => {
    hourlyAvg[i] = dailyStats.length > 0 ? Math.round(v / dailyStats.length) : 0;
  });

  return (
    <div style={styles["page"]}>
      <div style={styles["header"]}>
        <h1 style={styles["heading"]}>Analytics</h1>
        <p style={styles["sub"]}>Charts and metrics for the last 30 days</p>
      </div>

      <div style={styles["grid"]}>
        {/* Key Metrics */}
        <section style={styles["card"]}>
          <h2 style={styles["cardTitle"]}>Overview (30 days)</h2>
          <div style={styles["statsGrid"]}>
            <div style={styles["stat"]}>
              <span style={styles["statValue"]}>{totals.messages.toLocaleString()}</span>
              <span style={styles["statLabel"]}>Messages</span>
            </div>
            <div style={styles["stat"]}>
              <span style={styles["statValue"]}>{totals.joins.toLocaleString()}</span>
              <span style={styles["statLabel"]}>Joins</span>
            </div>
            <div style={styles["stat"]}>
              <span style={styles["statValue"]}>{totals.leaves.toLocaleString()}</span>
              <span style={styles["statLabel"]}>Leaves</span>
            </div>
            <div style={styles["stat"]}>
              <span style={styles["statValue"]}>
                {netGrowth >= 0 ? "+" : ""}{netGrowth.toLocaleString()}
              </span>
              <span style={styles["statLabel"]}>Net Growth</span>
            </div>
            <div style={styles["stat"]}>
              <span style={styles["statValue"]}>{avgActiveUsers.toFixed(1)}</span>
              <span style={styles["statLabel"]}>Avg Daily Active</span>
            </div>
            <div style={styles["stat"]}>
              <span style={styles["statValue"]}>{Math.round(totals.voiceMinutes / 60).toLocaleString()}</span>
              <span style={styles["statLabel"]}>Voice Hours</span>
            </div>
            <div style={styles["stat"]}>
              <span style={styles["statValue"]}>{totals.automodHits.toLocaleString()}</span>
              <span style={styles["statLabel"]}>AutoMod Hits</span>
            </div>
            <div style={styles["stat"]}>
              <span style={styles["statValue"]}>{totals.modActions.toLocaleString()}</span>
              <span style={styles["statLabel"]}>Mod Actions</span>
            </div>
          </div>
        </section>

        {/* Messages Over Time */}
        <section style={styles["cardFull"]}>
          <h2 style={styles["cardTitle"]}>Messages Over Time</h2>
          <p style={styles["help"]}>Daily message count for the last 30 days.</p>
          <div style={styles["chartPlaceholder"]}>
            <div style={styles["chartArea"]}>
              {dailyStats.length > 0 ? (
                <div style={styles["chartBars"]}>
                  {dailyStats.map((d) => (
                    <div
                      key={d.date}
                      style={{
                        ...styles["chartBar"],
                        height: `${Math.max(
                          4,
                          (d.messages / Math.max(1, Math.max(...dailyStats.map(s => s.messages)))) * 100,
                        )}%`,
                      }}
                      title={`${d.date}: ${d.messages} messages`}
                    />
                  ))}
                </div>
              ) : (
                <p style={styles["placeholder"]}>No data available</p>
              )}
            </div>
            <div style={styles["chartLegend"]}>
              <span>Messages</span>
            </div>
          </div>
        </section>

        {/* Member Growth */}
        <section style={styles["cardFull"]}>
          <h2 style={styles["cardTitle"]}>Member Growth</h2>
          <p style={styles["help"]}>Daily joins vs leaves.</p>
          <div style={styles["chartPlaceholder"]}>
            <div style={styles["chartArea"]}>
              {dailyStats.length > 0 ? (
                <div style={styles["chartBarsDual"]}>
                  {dailyStats.map((d) => {
                    const maxVal = Math.max(
                      1,
                      Math.max(...dailyStats.map(s => Math.max(s.joins, s.leaves))),
                    );
                    return (
                      <div key={d.date} style={styles["chartBarGroup"]}>
                        <div
                          style={{
                            ...styles["chartBar"],
                            ...styles["chartBarJoin"],
                            height: `${Math.max(4, (d.joins / maxVal) * 100)}%`,
                          }}
                          title={`${d.date}: +${d.joins} joins`}
                        />
                        <div
                          style={{
                            ...styles["chartBar"],
                            ...styles["chartBarLeave"],
                            height: `${Math.max(4, (d.leaves / maxVal) * 100)}%`,
                          }}
                          title={`${d.date}: -${d.leaves} leaves`}
                        />
                      </div>
                    );
                  })}
                </div>
              ) : (
                <p style={styles["placeholder"]}>No data available</p>
              )}
            </div>
            <div style={styles["chartLegend"]}>
              <span style={{ ...styles["legendItem"], color: "#3BA55D" }}>Joins</span>
              <span style={{ ...styles["legendItem"], color: "#ED4245" }}>Leaves</span>
            </div>
          </div>
        </section>

        {/* Active Users */}
        <section style={styles["cardFull"]}>
          <h2 style={styles["cardTitle"]}>Daily Active Users</h2>
          <p style={styles["help"]}>Unique users who sent at least one message per day.</p>
          <div style={styles["chartPlaceholder"]}>
            <div style={styles["chartArea"]}>
              {dailyStats.length > 0 ? (
                <div style={styles["chartBars"]}>
                  {dailyStats.map((d) => (
                    <div
                      key={d.date}
                      style={{
                        ...styles["chartBar"],
                        height: `${Math.max(
                          4,
                          (d.activeUsers / Math.max(1, Math.max(...dailyStats.map(s => s.activeUsers)))) * 100,
                        )}%`,
                      }}
                      title={`${d.date}: ${d.activeUsers} active`}
                    />
                  ))}
                </div>
              ) : (
                <p style={styles["placeholder"]}>No data available</p>
              )}
            </div>
          </div>
        </section>

        {/* Voice Activity */}
        <section style={styles["cardFull"]}>
          <h2 style={styles["cardTitle"]}>Voice Activity (Minutes)</h2>
          <p style={styles["help"]}>Total voice minutes per day.</p>
          <div style={styles["chartPlaceholder"]}>
            <div style={styles["chartArea"]}>
              {dailyStats.length > 0 ? (
                <div style={styles["chartBars"]}>
                  {dailyStats.map((d) => (
                    <div
                      key={d.date}
                      style={{
                        ...styles["chartBar"],
                        height: `${Math.max(
                          4,
                          (d.voiceMinutes / Math.max(1, Math.max(...dailyStats.map(s => s.voiceMinutes)))) * 100,
                        )}%`,
                      }}
                      title={`${d.date}: ${d.voiceMinutes} min`}
                    />
                  ))}
                </div>
              ) : (
                <p style={styles["placeholder"]}>No data available</p>
              )}
            </div>
          </div>
        </section>

        {/* Hourly Distribution */}
        <section style={styles["cardFull"]}>
          <h2 style={styles["cardTitle"]}>Hourly Activity (Average)</h2>
          <p style={styles["help"]}>Average messages per hour (UTC) across the period.</p>
          <div style={styles["chartPlaceholder"]}>
            <div style={styles["chartArea"]}>
              <div style={styles["chartBars"]}>
                {hourlyAvg.map((count, h) => (
                  <div
                    key={h}
                    style={{
                      ...styles["chartBar"],
                      height: `${Math.max(
                        4,
                        (count / Math.max(1, Math.max(...hourlyAvg))) * 100,
                      )}%`,
                    }}
                    title={`${h}:00 UTC — ${count} msg/hr avg`}
                  />
                ))}
              </div>
            </div>
            <div style={styles["hourlyLabels"]}>
              {Array.from({ length: 24 }, (_, h) => (
                <span key={h} style={styles["hourlyLabel"]}>
                  {h}:00
                </span>
              ))}
            </div>
          </div>
        </section>

        {/* Moderation & AutoMod */}
        <section style={styles["cardFull"]}>
          <h2 style={styles["cardTitle"]}>Moderation & AutoMod Activity</h2>
          <p style={styles["help"]}>Daily mod actions and AutoMod triggers.</p>
          <div style={styles["chartPlaceholder"]}>
            <div style={styles["chartArea"]}>
              {dailyStats.length > 0 ? (
                <div style={styles["chartBarsDual"]}>
                  {dailyStats.map((d) => {
                    const maxVal = Math.max(
                      1,
                      Math.max(...dailyStats.map(s => Math.max(s.modActions, s.automodHits))),
                    );
                    return (
                      <div key={d.date} style={styles["chartBarGroup"]}>
                        <div
                          style={{
                            ...styles["chartBar"],
                            ...styles["chartBarMod"],
                            height: `${Math.max(4, (d.modActions / maxVal) * 100)}%`,
                          }}
                          title={`${d.date}: ${d.modActions} mod actions`}
                        />
                        <div
                          style={{
                            ...styles["chartBar"],
                            ...styles["chartBarAuto"],
                            height: `${Math.max(4, (d.automodHits / maxVal) * 100)}%`,
                          }}
                          title={`${d.date}: ${d.automodHits} automod hits`}
                        />
                      </div>
                    );
                  })}
                </div>
              ) : (
                <p style={styles["placeholder"]}>No data available</p>
              )}
            </div>
            <div style={styles["chartLegend"]}>
              <span style={{ ...styles["legendItem"], color: "#5865f2" }}>Mod Actions</span>
              <span style={{ ...styles["legendItem"], color: "#FAA61A" }}>AutoMod</span>
            </div>
          </div>
        </section>

        {/* Top Channels / Users Placeholder */}
        <section style={styles["cardFull"]}>
          <h2 style={styles["cardTitle"]}>Top Channels & Users</h2>
          <p style={styles["help"]}>Most active channels and members (placeholder).</p>
          <div style={styles["placeholder"]}>
            <p>Would query message logs for top channels/users</p>
            <p style={styles["placeholderSub"]}>
              Requires message logging enabled in Logging settings
            </p>
          </div>
        </section>

        {/* Export */}
        <section style={styles["card"]}>
          <h2 style={styles["cardTitle"]}>Export Data</h2>
          <p style={styles["help"]}>Download analytics data for external analysis.</p>
          <div style={styles["buttonRow"]}>
            <button style={styles["btnSecondary"]}>Export CSV (30 days)</button>
            <button style={styles["btnSecondary"]}>Export JSON (30 days)</button>
            <button style={styles["btnGhost"]}>Custom Date Range</button>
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
  statsGrid: {
    display: "grid",
    gridTemplateColumns: "repeat(auto-fit, minmax(160px, 1fr))",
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
    fontSize: 28,
    fontWeight: 700,
    color: "#111827",
    lineHeight: 1,
  },
  statLabel: {
    display: "block",
    fontSize: 12,
    color: "#6b7280",
    marginTop: 4,
  },
  chartPlaceholder: {
    background: "#f9fafb",
    border: "1px solid #e5e7eb",
    borderRadius: 8,
    padding: 16,
    minHeight: 200,
  },
  chartArea: {
    display: "flex",
    alignItems: "flex-end",
    justifyContent: "space-between",
    height: 160,
    gap: 4,
    paddingBottom: 8,
  },
  chartBars: {
    display: "flex",
    alignItems: "flex-end",
    gap: 4,
    width: "100%",
    height: "100%",
  },
  chartBarsDual: {
    display: "flex",
    alignItems: "flex-end",
    gap: 4,
    width: "100%",
    height: "100%",
  },
  chartBarGroup: {
    display: "flex",
    flexDirection: "column",
    alignItems: "center",
    justifyContent: "flex-end",
    gap: 2,
    flex: 1,
    height: "100%",
  },
  chartBar: {
    width: "100%",
    minWidth: 8,
    borderRadius: "2px 2px 0 0",
    background: "#5865f2",
    transition: "height 0.3s",
    minHeight: "4px",
  },
  chartBarJoin: {
    background: "#3BA55D",
  },
  chartBarLeave: {
    background: "#ED4245",
  },
  chartBarMod: {
    background: "#5865f2",
  },
  chartBarAuto: {
    background: "#FAA61A",
  },
  chartLegend: {
    display: "flex",
    gap: 16,
    marginTop: 12,
    justifyContent: "center",
  },
  legendItem: {
    display: "flex",
    alignItems: "center",
    gap: 6,
    fontSize: 13,
    fontWeight: 500,
  },
  hourlyLabels: {
    display: "flex",
    justifyContent: "space-between",
    marginTop: 8,
    fontSize: 10,
    color: "#9ca3af",
  },
  hourlyLabel: {
    width: "calc(100% / 24)",
    textAlign: "center",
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
  placeholder: {
    color: "#9ca3af",
    fontSize: 14,
    textAlign: "center",
    padding: 40,
    margin: 0,
  },
  placeholderSub: {
    margin: "8px 0 0 0",
    fontSize: 12,
  },
};