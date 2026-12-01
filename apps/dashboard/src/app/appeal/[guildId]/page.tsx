/* global fetch */
"use client";

import React, { useState, useEffect } from "react";
import { useSession } from "next-auth/react";
import type { Session } from "next-auth";

interface ModestSession extends Session {
  user: Session["user"] & { id?: string; accessToken?: string };
}

export default function AppealPage({
  params,
}: {
  params: { guildId: string };
}) {
  const { data: session, status } = useSession();
  const [banCases, setBanCases] = useState<Array<{
    id: number;
    targetId: string;
    reason: string;
    type: string;
    createdAt: string;
  }>>([]);
  const [formAnswers, setFormAnswers] = useState<Record<string, string>>({});
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [questions, setQuestions] = useState<Array<{
    id: string;
    question: string;
    required: boolean;
  }>>([]);

  const guildId = params.guildId;
  const modestSession = session as ModestSession | undefined;

  useEffect(() => {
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

    load();
  }, [status, session, guildId]);

  async function load() {
    try {
      const res = await fetch(
        `/api/cases?guildId=${encodeURIComponent(guildId)}&targetId=${encodeURIComponent(modestSession!.user.id!)}&type=BAN`,
      );
      if (res.ok) {
        const data = (await res.json()) as { cases?: Array<{
          id: number;
          targetId: string;
          reason: string;
          type: string;
          createdAt: string;
        }> };
        setBanCases(data.cases ?? []);
      }
    } catch {
      // Ignore fetch errors
    }

    try {
      const res = await fetch(
        `/api/appeals/config?guildId=${encodeURIComponent(guildId)}`,
      );
      if (res.ok) {
        const data = (await res.json()) as { questions?: Array<{
          id: string;
          question: string;
          required: boolean;
        }> };
        setQuestions(data.questions ?? []);
      }
    } catch {
      // Ignore
    }
  }

  const handleAnswerChange = (id: string, value: string) => {
    setFormAnswers((prev) => ({ ...prev, [id]: value }));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setSubmitError(null);

    if (!modestSession?.user?.id) {
      setSubmitError("Not authenticated");
      setSubmitting(false);
      return;
    }

    const firstCase = banCases[0];
    if (!firstCase) {
      setSubmitError("No ban case to appeal");
      setSubmitting(false);
      return;
    }

    try {
      const res = await fetch("/api/appeals", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          guildId,
          caseId: firstCase.id,
          answers: formAnswers,
        }),
      });

      if (res.ok) {
        if (
          typeof globalThis !== "undefined" &&
          (globalThis as unknown as { location?: { href: string } }).location
        ) {
          (globalThis as unknown as { location: { href: string } }).location.href =
            `/appeal/${guildId}/submitted`;
        }
      } else {
        const err = (await res.json()) as { error?: string };
        setSubmitError(err.error || "Failed to submit appeal");
      }
    } catch {
      setSubmitError("Failed to submit appeal");
    } finally {
      setSubmitting(false);
    }
  };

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
            Please sign in with Discord to view and submit appeals.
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
      <div style={styles["card"]}>
        <h1 style={styles["heading"]}>Appeal a Ban</h1>
        <p style={styles["sub"]}>
          Server: <b>{guildId}</b>
        </p>

        {banCases.length === 0 ? (
          <p style={styles["info"]}>
            No ban cases found for your account in this server. You can only
            appeal bans that have been issued to you.
          </p>
        ) : (
          <>
            <h2 style={styles["subHeading"]}>Your ban cases</h2>
            <ul style={styles["list"]}>
              {banCases.map((c) => (
                <li key={c.id} style={styles["listItem"]}>
                  Case #{c.id} — {c.type} — {c.reason} (
                  {new Date(c.createdAt).toLocaleDateString()})
                </li>
              ))}
            </ul>

            <h2 style={styles["subHeading"]}>Appeal form</h2>
            <p style={styles["help"]}>
              Answer the questions below. Your responses will be reviewed by
              server staff.
            </p>

            <form onSubmit={handleSubmit} style={styles["form"]}>
              {questions.map((q) => (
                <div key={q.id} style={styles["question"]}>
                  <label style={styles["label"]}>
                    {q.question}{q.required ? " *" : ""}
                  </label>
                  {q.required ? (
                    <input
                      type="text"
                      name={q.id}
                      value={formAnswers[q.id] ?? ""}
                      onChange={(e) =>
                        handleAnswerChange(
                          q.id,
                          (e.target as unknown as { value: string }).value,
                        )}
                      required
                      style={styles["input"]}
                    />
                  ) : (
                    <textarea
                      name={q.id}
                      value={formAnswers[q.id] ?? ""}
                      onChange={(e) =>
                        handleAnswerChange(
                          q.id,
                          (e.target as unknown as { value: string }).value,
                        )}
                      style={styles["textarea"]}
                    />
                  )}
                </div>
              ))}

              {submitError && (
                <p style={styles["error"]}>{submitError}</p>
              )}

              <button
                type="submit"
                disabled={submitting}
                style={styles["submitButton"]}
              >
                {submitting ? "Submitting…" : "Submit Appeal"}
              </button>
            </form>
          </>
        )}
      </div>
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
    padding: 32,
    borderRadius: 12,
    boxShadow: "0 4px 6px rgba(0,0,0,0.05)",
    maxWidth: 600,
    width: "92%",
  },
  heading: {
    fontSize: 24,
    fontWeight: 600,
    margin: "0 0 12px 0",
    color: "#111827",
  },
  sub: {
    fontSize: 14,
    color: "#6b7280",
    margin: "0 0 20px 0",
    lineHeight: 1.5,
  },
  subHeading: {
    fontSize: 18,
    fontWeight: 600,
    margin: "24px 0 12px 0",
    color: "#111827",
  },
  info: {
    fontSize: 14,
    color: "#6b7280",
    margin: "16px 0",
  },
  list: {
    listStyle: "none",
    padding: 0,
    margin: "0 0 16px 0",
    border: "1px solid #e5e7eb",
    borderRadius: 8,
    background: "#f9fafb",
  },
  listItem: {
    padding: "12px 16px",
    borderBottom: "1px solid #e5e7eb",
    fontSize: 14,
    color: "#374151",
  },
  help: {
    fontSize: 14,
    color: "#6b7280",
    margin: "0 0 16px 0",
  },
  question: {
    marginBottom: 16,
  },
  label: {
    display: "block",
    fontSize: 14,
    fontWeight: 600,
    marginBottom: 6,
    color: "#111827",
  },
  input: {
    width: "100%",
    padding: 8,
    border: "1px solid #d1d5db",
    borderRadius: 6,
    fontSize: 14,
    boxSizing: "border-box",
  },
  textarea: {
    width: "100%",
    padding: 8,
    border: "1px solid #d1d5db",
    borderRadius: 6,
    fontSize: 14,
    boxSizing: "border-box",
    minHeight: 80,
  },
  error: {
    color: "#dc2626",
    fontSize: 14,
    marginBottom: 12,
  },
  form: {
    display: "contents",
  },
  submitButton: {
    background: "#5865f2",
    color: "#ffffff",
    border: "none",
    padding: 10,
    borderRadius: 6,
    fontSize: 16,
    fontWeight: 600,
    cursor: "pointer",
    width: "100%",
  },
};
