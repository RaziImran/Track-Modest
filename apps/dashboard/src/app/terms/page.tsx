import React from "react";

export const metadata = {
  title: "Terms of Service — Track Modest",
  description: "The terms that govern your use of the Track Modest Discord bot.",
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

export default function TermsOfServicePage() {
  return (
    <div style={styles["page"]}>
      <article style={styles["article"]}>
        <h1 style={styles["heading"]}>Terms of Service</h1>
        <p style={styles["updated"]}>Last updated: December 2026</p>

        <p style={styles["p"]}>
          These terms govern your use of the Track Modest Discord bot ("the bot").
          By inviting or using the bot you agree to these terms. If you do not
          agree, do not use the bot.
        </p>

        <h2 style={styles["h2"]}>Acceptable use</h2>
        <ul style={styles["ul"]}>
          <li style={styles["li"]}>Follow Discord's Terms of Service, Developer Terms, and Developer Policy.</li>
          <li style={styles["li"]}>No self-bots, scraping, or circumventing user blocks.</li>
          <li style={styles["li"]}>Respect rate limits and do not attempt to overload the service.</li>
          <li style={styles["li"]}>Do not attempt to access data you do not own.</li>
        </ul>

        <h2 style={styles["h2"]}>Age requirement</h2>
        <p style={styles["p"]}>
          You must meet Discord's minimum age requirement (13, or higher in some
          countries) to use the bot. All AI output is kept suitable for 13+ and
          NSFW content is never generated.
        </p>

        <h2 style={styles["h2"]}>Moderation fairness</h2>
        <p style={styles["p"]}>
          Moderation actions are applied consistently. No paid advantage affects
          moderation fairness. AI can suggest actions, but only code or human
          moderators take enforcement actions.
        </p>

        <h2 style={styles["h2"]}>Monetisation</h2>
        <p style={styles["p"]}>
          Premium features may be offered through Discord premium app
          subscriptions/SKUs or an external payment provider. Safety features are
          never paywalled, and there are no paid advantages in moderation fairness
          or real-money gambling.
        </p>

        <h2 style={styles["h2"]}>Data &amp; privacy</h2>
        <p style={styles["p"]}>
          Your use of the bot is also governed by our{" "}
          <a style={styles["a"]} href="/privacy">
            Privacy Policy
          </a>
          , which explains what we store, retention periods, and how to delete or
          export your data with /forget-me and /my-data.
        </p>

        <h2 style={styles["h2"]}>Availability &amp; changes</h2>
        <p style={styles["p"]}>
          The bot is provided "as is", without guarantees of uptime. We may update
          these terms as the bot evolves; continued use after changes constitutes
          acceptance.
        </p>

        <h2 style={styles["h2"]}>Contact</h2>
        <p style={styles["p"]}>
          For questions about these terms, contact the bot developer via the support
          address listed in the Discord Developer Portal listing for Track Modest.
        </p>
      </article>
    </div>
  );
}