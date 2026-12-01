/* global fetch */
"use client";

import React, { useState, useEffect } from "react";
import { useSession } from "next-auth/react";
import type { Session } from "next-auth";

interface ModestSession extends Session {
  user: Session["user"] & { id?: string; accessToken?: string };
}

export default function ModerationPage({
  params,
}: {
  params?: { guildId?: string };
}) {
  const { data: session, status } = useSession();
  const modestSession = session as ModestSession | undefined;
  const [guildId, setGuildId] = useState<string>("");
  const [pendingAppeals, setPendingAppeals] = useState<Array<{
    id: number;
    userId: string;
    caseId: number;
    answers: Record<string, string>;
    createdAt: string;
  }>>([]);
  const [deciding, setDeciding] = useState<Set<number>>(new Set());
  const [decisionMessage, setDecisionMessage] = useState<string | null>(null);

  useEffect(() => {
    const gid = params?.guildId ?? "";
    setGuildId(gid);
    if (status === "unauthenticated") {
      if (
        typeof globalThis !== "undefined" &&
        (globalThis as unknown as { location?: { href: string } }).location
      ) {
        (globalThis as unknown as { location: { href: string } }).location.href =
          "/sign-in";
      }
      return;
    }
    if (!modestSession?.user?.id) return;
    loadAppeals(gid);
  }, [status, session, params?.guildId]);

  async function loadAppeals(gid: string) {
    if (!gid) return;
    try {
      const res = await fetch(
        `/api/appeals?guildId=${encodeURIComponent(gid)}`,
      );
      if (res.ok) {
        const data = (await res.json()) as { appeals?: Array<{
          id: number;
          userId: string;
          caseId: number;
          answers: Record<string, string>;
          status: string;
          createdAt: string;
        }> };
        const pending = (data.appeals ?? []).filter(
          (a) => a.status === "PENDING",
        );
        setPendingAppeals(pending);
      }
    } catch {
      // Ignore
    }
  }

  async function decide(
    appealId: number,
    type: "approve" | "deny" | "discuss",
  ) {
    if (!guildId) return;
    setDeciding((prev) => new Set(prev).add(appealId));
    try {
      const res = await fetch(`/api/appeals/${appealId}/decision`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ decision: type, note: "" }),
      });
      if (res.ok) {
        setDecisionMessage(`Appeal #${appealId} ${type}d.`);
        await loadAppeals(guildId);
      } else {
        const err = (await res.json()) as { error?: string };
        setDecisionMessage(`Failed: ${err.error}`);
      }
    } catch {
      setDecisionMessage("Failed to process decision.");
    } finally {
      setDeciding((prev) => {
        const n = new Set(prev);
        n.delete(appealId);
        return n;
      });
    }
  }

  if (status === "loading") {
    return (
      <div style={styles["page"]}>
        <div style={styles["card"]}>
          <h1 style={styles["heading"]}>Loading…</h1>
        </div>
      </div>
    );
  }

  if (!modestSession?.user?.id) {
    return (
      <div style={styles["page"]}>
        <div style={styles["card"]}>
          <h1 style={styles["heading"]}>Sign in required</h1>
          <p style={styles["sub"]}>
            Please sign in with Discord to access moderation tools.
          </p>
          <a href="/sign-in" style={styles["button"]}>
            Sign in with Discord
          </a>
        </div>
      </div>
    );
  }

  return (
    <div style={styles["page"]}>
      <div style={styles["container"]}>
        <h1 style={styles["heading"]}>Moderation</h1>
        <p style={styles["sub"]}>
          Guild: <b>{guildId || "—"}</b>
        </p>

        <section style={styles["section"]}>
          <h2 style={styles["subHeading"]}>Appeals Review</h2>
          <p style={styles["help"]}>
            Review pending ban appeals and decide: Approve (unban), Deny, or
            Discuss.
          </p>

          {pendingAppeals.length === 0 ? (
            <p style={styles["info"]}>No pending appeals.</p>
          ) : (
            <table style={styles["table"]}>
              <thead>
                <tr>
                  <th style={styles["th"]}>Appeal</th>
                  <th style={styles["th"]}>User</th>
                  <th style={styles["th"]}>Case</th>
                  <th style={styles["th"]}>Submitted</th>
                  <th style={styles["th"]}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {pendingAppeals.map((a) => (
                  <tr key={a.id} style={styles["tr"]}>
                    <td style={styles["td"]}>#{a.id}</td>
                    <td style={styles["td"]}>{a.userId}</td>
                    <td style={styles["td"]}>#{a.caseId}</td>
                    <td style={styles["td"]}>
                      {new Date(a.createdAt).toLocaleString()}
                    </td>
                    <td style={styles["td"]}>
                      <div style={styles["buttonGroup"]}>
                        {deciding.has(a.id) ? (
                          <span style={styles["loading"]}>…</span>
                        ) : (
                          <>
                            <button
                              onClick={() => decide(a.id, "approve")}
                              style={styles["btnApprove"]}
                              disabled={deciding.has(a.id)}
                            >
                              Approve (unban)
                            </button>
                            <button
                              onClick={() => decide(a.id, "deny")}
                              style={styles["btnDeny"]}
                              disabled={deciding.has(a.id)}
                            >
                              Deny
                            </button>
                            <button
                              onClick={() => decide(a.id, "discuss")}
                              style={styles["btnDiscuss"]}
                              disabled={deciding.has(a.id)}
                            >
                              Discuss
                            </button>
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}

          {decisionMessage && <p style={styles["info"]}>{decisionMessage}</p>}
        </section>
      </div>
    </div>
  );
}

const styles: Record<string, React.CSSProperties> = {
  page: {
    fontFamily:
      "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif",
    padding: 24,
    background: "#f3f4f6",
    minHeight: "100vh",
  },
  container: {
    maxWidth: 1000,
    margin: "0 auto",
  },
  heading: {
    fontSize: 28,
    fontWeight: 600,
    margin: "0 0 8px 0",
    color: "#111827",
  },
  sub: {
    fontSize: 14,
    color: "#6b7280",
    margin: "0 0 24px 0",
  },
  section: {
    background: "#ffffff",
    padding: 24,
    borderRadius: 12,
    boxShadow: "0 1px 3px rgba(0,0,0,0.1)",
  },
  subHeading: {
    fontSize: 20,
    fontWeight: 600,
    margin: "0 0 12px 0",
    color: "#111827",
  },
  help: {
    fontSize: 14,
    color: "#6b7280",
    margin: "0 0 16px 0",
  },
  info: {
    fontSize: 14,
    color: "#6b7280",
    margin: "16px 0",
  },
  table: {
    width: "100%",
    borderCollapse: "collapse",
  },
  th: {
    textAlign: "left",
    padding: "10px 12px",
    borderBottom: "2px solid #e5e7eb",
    fontSize: 13,
    fontWeight: 600,
    color: "#374151",
  },
  tr: {
    borderBottom: "1px solid #e5e7eb",
  },
  td: {
    padding: "12px",
    fontSize: 14,
    color: "#374151",
  },
  buttonGroup: {
    display: "flex",
    gap: 8,
  },
  btnApprove: {
    background: "#3BA55D",
    color: "#ffffff",
    border: "none",
    padding: "6px 12px",
    borderRadius: 6,
    fontSize: 13,
    fontWeight: 600,
    cursor: "pointer",
  },
  btnDeny: {
    background: "#ED4245",
    color: "#ffffff",
    border: "none",
    padding: "6px 12px",
    borderRadius: 6,
    fontSize: 13,
    fontWeight: 600,
    cursor: "pointer",
  },
  btnDiscuss: {
    background: "#FAA61A",
    color: "#ffffff",
    border: "none",
    padding: "6px 12px",
    borderRadius: 6,
    fontSize: 13,
    fontWeight: 600,
    cursor: "pointer",
  },
  loading: {
    fontSize: 13,
    color: "#6b7280",
  },
};
