import React from "react";
import { checkGuildPermission } from "../../../lib/permissions.js";

interface GuildLayoutProps {
  children: React.ReactNode;
  params: Promise<{ guildId: string }>;
}

const navItems = [
  { href: "overview", label: "Overview", icon: "📊" },
  { href: "protection", label: "Protection", icon: "🛡️" },
  { href: "automod", label: "AutoMod", icon: "🤖" },
  { href: "anti-raid", label: "Anti-Raid", icon: "🚫" },
  { href: "logging", label: "Logging", icon: "📝" },
  { href: "reputation", label: "Reputation & XP", icon: "⭐" },
  { href: "nova", label: "Nova", icon: "💬" },
  { href: "economy", label: "Economy & Games", icon: "💰" },
  { href: "community", label: "Community", icon: "👥" },
  { href: "tools", label: "Tools", icon: "🔧" },
  { href: "backups", label: "Backups", icon: "💾" },
  { href: "analytics", label: "Analytics", icon: "📈" },
  { href: "settings-history", label: "Settings History", icon: "⏪" },
];

export default async function GuildLayout({
  children,
  params,
}: GuildLayoutProps) {
  const { guildId } = await params;
  const check = await checkGuildPermission(guildId);

  if (!check.permitted) {
    if (check.errorResponse?.status === 401) {
      return (
        <html lang="en">
          <head>
            <meta charSet="utf-8" />
            <meta name="viewport" content="width=device-width, initial-scale=1" />
            <title>Sign In — Track Modest Dashboard</title>
          </head>
          <body>
            <div style={styles["page"]}>
              <main style={styles["card"]}>
                <h1 style={styles["heading"]}>Sign in required</h1>
                <p style={styles["sub"]}>
                  Please sign in with Discord to access this guild dashboard.
                </p>
                <a href="/sign-in" style={styles["button"]}>
                  Sign in with Discord
                </a>
              </main>
            </div>
          </body>
        </html>
      );
    }
    if (check.errorResponse?.status === 403) {
      return (
        <html lang="en">
          <head>
            <meta charSet="utf-8" />
            <meta name="viewport" content="width=device-width, initial-scale=1" />
            <title>Forbidden — Track Modest Dashboard</title>
          </head>
          <body>
            <div style={styles["page"]}>
              <main style={styles["card"]}>
                <h1 style={styles["heading"]}>Forbidden</h1>
                <p style={styles["sub"]}>
                  You do not have permission to manage this guild in the
                  dashboard.
                </p>
                <a href="/guilds" style={styles["button"]}>
                  Back to guilds
                </a>
              </main>
            </div>
          </body>
        </html>
      );
    }
  }

  const guildName = check.guild?.name || guildId;

  return (
    <html lang="en">
      <head>
        <meta charSet="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <title>{guildName} — Track Modest Dashboard</title>
      </head>
      <body>
        <div style={styles["page"]}>
          <aside style={styles["sidebar"]}>
            <div style={styles["sidebarHeader"]}>
              <a href="/guilds" style={styles["homeLink"]}>
                ← All Guilds
              </a>
              <h1 style={styles["guildName"]}>{guildName}</h1>
              <p style={styles["guildId"]}>{guildId}</p>
            </div>
            <nav style={styles["nav"]}>
              <ul style={styles["navList"]}>
                {navItems.map((item) => (
                  <li key={item.href} style={styles["navItem"]}>
                    <a
                      href={`/guilds/${guildId}/${item.href}`}
                      style={styles["navLink"]}
                    >
                      <span style={styles["navIcon"]}>{item.icon}</span>
                      <span>{item.label}</span>
                    </a>
                  </li>
                ))}
              </ul>
            </nav>
          </aside>
          <main style={styles["main"]}>{children}</main>
        </div>
      </body>
    </html>
  );
}

const styles: Record<string, React.CSSProperties> = {
  page: {
    fontFamily:
      "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif",
    margin: 0,
    minHeight: "100vh",
    background: "#f3f4f6",
    display: "flex",
  },
  sidebar: {
    width: 260,
    background: "#ffffff",
    borderRight: "1px solid #e5e7eb",
    minHeight: "100vh",
    display: "flex",
    flexDirection: "column",
    position: "sticky",
    top: 0,
    height: "100vh",
    overflowY: "auto",
  },
  sidebarHeader: {
    padding: 20,
    borderBottom: "1px solid #e5e7eb",
  },
  homeLink: {
    display: "inline-block",
    fontSize: 13,
    color: "#5865f2",
    textDecoration: "none",
    marginBottom: 12,
    fontWeight: 500,
  },
  guildName: {
    fontSize: 18,
    fontWeight: 600,
    margin: "0 0 4px 0",
    color: "#111827",
    whiteSpace: "nowrap",
    overflow: "hidden",
    textOverflow: "ellipsis",
  },
  guildId: {
    fontSize: 12,
    color: "#9ca3af",
    margin: 0,
    fontFamily: "monospace",
  },
  nav: {
    flex: 1,
    padding: 12,
  },
  navList: {
    listStyle: "none",
    padding: 0,
    margin: 0,
    display: "flex",
    flexDirection: "column",
    gap: 4,
  },
  navItem: {
    borderRadius: 8,
  },
  navLink: {
    display: "flex",
    alignItems: "center",
    gap: 10,
    padding: "10px 12px",
    color: "#374151",
    textDecoration: "none",
    fontSize: 14,
    fontWeight: 500,
    borderRadius: 8,
    transition: "background 0.15s",
  },
  navIcon: {
    fontSize: 16,
  },
  main: {
    flex: 1,
    padding: 32,
    minWidth: 0,
  },
};
