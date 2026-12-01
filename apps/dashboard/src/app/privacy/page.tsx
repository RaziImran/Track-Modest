import React from "react";

export const metadata = {
  title: "Privacy Policy — Track Modest",
  description:
    "How Track Modest stores, uses, and deletes your data, and the rights you have over it.",
};

const styles: Record<string, React.CSSProperties> = {
  page: {
    minHeight: "100vh",
    background: "#f3f4f6",
    fontFamily:
      "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif",
    padding: "40px 16px",
  },
  article: {
    background: "#ffffff",
    maxWidth: 760,
    margin: "0 auto",
    padding: 40,
    borderRadius: 12,
    boxShadow: "0 4px 6px rgba(0,0,0,0.05)",
    color: "#1f2937",
    lineHeight: 1.6,
  },
  heading: { fontSize: 28, fontWeight: 700, margin: "0 0 8px 0", color: "#111827" },
  updated: { fontSize: 13, color: "#6b7280", margin: "0 0 24px 0" },
  h2: { fontSize: 20, fontWeight: 600, margin: "28px 0 8px 0", color: "#111827" },
  p: { fontSize: 15, margin: "8px 0" },
  ul: { fontSize: 15, margin: "8px 0", paddingLeft: 20 },
  li: { margin: "4px 0" },
  a: { color: "#5865f2" },
};

export default function PrivacyPolicyPage() {
  return (
    <div style={styles["page"]}>
      <article style={styles["article"]}>
        <h1 style={styles["heading"]}>Privacy Policy</h1>
        <p style={styles["updated"]}>Last updated: December 2026</p>

        <p style={styles["p"]}>
          Track Modest ("the bot") is a Discord moderation and community bot. This
          policy explains what data we store, what we do not store, who we share
          data with, how long we keep it, and how to delete it. By using the bot
          you agree to this policy.
        </p>

        <h2 style={styles["h2"]}>What data we store</h2>
        <ul style={styles["ul"]}>
          <li style={styles["li"]}>Discord user, guild, channel, and role IDs (text, never numbers).</li>
          <li style={styles["li"]}>Moderation records: cases, warnings, timeouts, bans, and mod notes.</li>
          <li style={styles["li"]}>Reputation, XP, levels, coins, inventory, and game progress.</li>
          <li style={styles["li"]}>Optional birthdays (month and day only — never the year) and timezone.</li>
          <li style={styles["li"]}>Optional AI memory facts you or the companion feature choose to store.</li>
        </ul>

        <h2 style={styles["h2"]}>What we do NOT store</h2>
        <ul style={styles["ul"]}>
          <li style={styles["li"]}>
            Message content, except short evidence snippets attached to a moderation
            case (cleared after 180 days).
          </li>
          <li style={styles["li"]}>Audio — voice is never recorded or stored.</li>
        </ul>

        <h2 style={styles["h2"]}>Third parties</h2>
        <p style={styles["p"]}>
          AI features are powered by Google Gemini. On Google's free tier, Google
          may use submitted data to improve its products. We do not sell your data
          or share it with advertisers.
        </p>

        <h2 style={styles["h2"]}>Retention periods</h2>
        <ul style={styles["ul"]}>
          <li style={styles["li"]}>Cases &amp; mod notes: until the guild deletes them or the bot leaves + 30 days.</li>
          <li style={styles["li"]}>Case evidence (message snippets): 180 days, then cleared.</li>
          <li style={styles["li"]}>Automod hits: 90 days.</li>
          <li style={styles["li"]}>Reputation events / coin ledger: 365 days (aggregates kept).</li>
          <li style={styles["li"]}>AI usage records: 90 days.</li>
          <li style={styles["li"]}>Companion memory: until you delete it or 180 days inactive.</li>
          <li style={styles["li"]}>Guild data after the bot is removed: 30 days, then purged.</li>
          <li style={styles["li"]}>Backups: the last 4 weekly (more on premium).</li>
        </ul>

        <h2 style={styles["h2"]}>How to delete your data</h2>
        <p style={styles["p"]}>
          Run <b>/forget-me</b> in any server to permanently delete your data across
          all servers (reputation, XP, coins, inventory, companion memory, quests,
          and game saves). Moderation cases and shared ban-list entries are kept for
          server safety under legitimate interest, but you may request those
          separately. Run <b>/my-data</b> to receive a JSON export of your data
          (once every 7 days).
        </p>

        <h2 style={styles["h2"]}>Age &amp; content</h2>
        <p style={styles["p"]}>
          Discord's minimum age is 13 (higher in some countries). All AI output is
          kept suitable for 13+ and NSFW content is never generated, even in NSFW
          channels.
        </p>

        <h2 style={styles["h2"]}>Contact</h2>
        <p style={styles["p"]}>
          For privacy questions or data requests, contact the bot developer via the
          support address listed in the Discord Developer Portal listing for Track
          Modest. See also our{" "}
          <a style={styles["a"]} href="/terms">
            Terms of Service
          </a>
          .
        </p>
      </article>
    </div>
  );
}