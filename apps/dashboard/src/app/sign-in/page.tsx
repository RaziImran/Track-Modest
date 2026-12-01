"use client";

import React from "react";
import { useState } from "react";
import { signIn } from "next-auth/react";
import type { FormEvent } from "react";

export default function SignInPage() {
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    const result = await signIn("discord", {
      redirect: false,
      callbackUrl: "/",
    });
    if (result?.error) {
      setError("Failed to sign in with Discord. Please try again.");
    }
  };

  return (
    <div style={styles["page"]}>
      <main style={styles["card"]}>
        <h1 style={styles["heading"]}>Track Modest Dashboard</h1>
        <p style={styles["sub"]}>
          Sign in with Discord to manage your servers. You must have the
          <b>Manage Server</b> permission (or be a bot admin) in a guild where
          the bot is present.
        </p>
        {error && <p style={styles["error"]}>{error}</p>}
        <form onSubmit={handleSubmit} style={styles["form"]}>
          <button type="submit" style={styles["button"]}>
            Continue with Discord
          </button>
        </form>
      </main>
    </div>
  );
}

const styles: Record<string, React.CSSProperties> = {
  page: {
    minHeight: "100vh",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    background: "#f3f4f6",
    fontFamily:
      "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif",
  },
  card: {
    background: "#ffffff",
    padding: 40,
    borderRadius: 12,
    boxShadow: "0 4px 6px rgba(0,0,0,0.05)",
    maxWidth: 420,
    width: "90%",
  },
  heading: {
    fontSize: 24,
    fontWeight: 600,
    margin: "0 0 8px 0",
    color: "#111827",
  },
  sub: {
    fontSize: 14,
    color: "#6b7280",
    margin: "0 0 24px 0",
    lineHeight: 1.5,
  },
  error: {
    color: "#dc2626",
    fontSize: 14,
    marginBottom: 16,
  },
  form: {
    display: "flex",
    flexDirection: "column",
    gap: 12,
  },
  button: {
    background: "#5865f2",
    color: "#ffffff",
    border: "none",
    padding: 10,
    borderRadius: 6,
    fontSize: 16,
    fontWeight: 600,
    cursor: "pointer",
  },
};
