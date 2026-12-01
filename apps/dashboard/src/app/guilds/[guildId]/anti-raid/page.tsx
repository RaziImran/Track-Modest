import { checkGuildPermission } from "../../../../lib/permissions.js";
import { NextResponse } from "next/dist/server/web/spec-extension/response.js";
import type { CSSProperties } from "react";

interface AntiRaidPageProps {
  params: Promise<{ guildId: string }>;
}

export default async function AntiRaidPage({ params }: AntiRaidPageProps) {
  const { guildId } = await params;
  const check = await checkGuildPermission(guildId);

  if (!check.permitted) {
    if (check.errorResponse?.status === 401) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    return NextResponse.json({ error: "Not Found" }, { status: 404 });
  }

  // Verification settings default (placeholder until Prisma model wired)
  const verification = {
    enabled: false,
    method: "button",
    captchaDifficulty: "medium",
    quizQuestions: [],
    roleOnVerify: null,
    exemptRoles: [],
    accountAgeDays: 0,
    requireAvatar: false,
  };

  return (
    <div style={styles["page"]}>
      <div style={styles["header"]}>
        <h1 style={styles["heading"]}>Anti-Raid & Verification</h1>
        <p style={styles["sub"]}>Raid protection settings, captcha, quiz builder, and verification</p>
      </div>

      <div style={styles["grid"]}>
        {/* Raid Protection Settings */}
        <section style={styles["card"]}>
          <h2 style={styles["cardTitle"]}>Raid Protection</h2>
          <p style={styles["help"]}>
            Automatic protections that activate when join velocity exceeds thresholds.
          </p>

          <div style={styles["settingGroup"]}>
            <label style={styles["label"]}>Join Threshold (joins/minute)</label>
            <input
              type="number"
              style={styles["input"]}
              defaultValue="10"
              min="1"
              max="1000"
            />
            <p style={styles["settingHelp"]}>
              Trigger anti-raid mode when this many users join per minute.
            </p>
          </div>

          <div style={styles["settingGroup"]}>
            <label style={styles["label"]}>Anti-Raid Actions</label>
            <div style={styles["checkboxGrid"]}>
              <label style={styles["checkboxLabel"]}>
                <input type="checkbox" defaultChecked /> Lockdown new joins
              </label>
              <label style={styles["checkboxLabel"]}>
                <input type="checkbox" defaultChecked /> Enable verification gate
              </label>
              <label style={styles["checkboxLabel"]}>
                <input type="checkbox" /> Alert staff channel
              </label>
              <label style={styles["checkboxLabel"]}>
                <input type="checkbox" /> Log to mod log
              </label>
            </div>
          </div>

          <div style={styles["settingGroup"]}>
            <label style={styles["label"]}>Auto-Lockdown Duration</label>
            <select style={styles["select"]}>
              <option value="300">5 minutes</option>
              <option value="900" selected>15 minutes</option>
              <option value="1800">30 minutes</option>
              <option value="3600">1 hour</option>
              <option value="0">Until manually disabled</option>
            </select>
          </div>

          <div style={styles["settingGroup"]}>
            <label style={styles["label"]}>Exempt Roles</label>
            <input
              type="text"
              style={styles["input"]}
              placeholder="Role IDs (comma-separated)"
            />
            <p style={styles["settingHelp"]}>
              Users with these roles bypass anti-raid restrictions.
            </p>
          </div>
        </section>

        {/* Verification Settings */}
        <section style={styles["card"]}>
          <h2 style={styles["cardTitle"]}>Verification Gate</h2>
          <p style={styles["help"]}>
            Require new members to complete verification before accessing the server.
          </p>

          <div style={styles["settingGroup"]}>
            <label style={styles["switchLabel"]}>
              <input type="checkbox" defaultChecked={verification.enabled} />
              <span>Enable verification gate</span>
            </label>
          </div>

          <div style={styles["settingGroup"]}>
            <label style={styles["label"]}>Verification Method</label>
            <select style={styles["select"]} defaultValue={verification.method}>
              <option value="button">Button Click (simple)</option>
              <option value="captcha">Image Captcha</option>
              <option value="quiz">Custom Quiz</option>
            </select>
          </div>

          {verification.method === "captcha" && (
            <div style={styles["settingGroup"]}>
              <label style={styles["label"]}>Captcha Difficulty</label>
              <select style={styles["select"]} defaultValue={verification.captchaDifficulty}>
                <option value="easy">Easy (3 chars, low distortion)</option>
                <option value="medium">Medium (5 chars, medium distortion)</option>
                <option value="hard">Hard (6 chars, high distortion)</option>
              </select>
              <div style={styles["captchaPreview"]}>
                <p style={styles["previewLabel"]}>Preview:</p>
                <div style={styles["captchaImage"]}>
                  <span style={styles["captchaText"]}>X7K9M</span>
                </div>
                <p style={styles["previewNote"]}>
                  Example only — real captcha generates fresh each time.
                </p>
              </div>
            </div>
          )}

          {verification.method === "quiz" && (
            <div style={styles["quizBuilder"]}>
              <h3 style={styles["subHeading"]}>Quiz Builder</h3>
              <p style={styles["help"]}>
                Create multiple-choice questions. Members must answer correctly to verify.
              </p>
              <div style={styles["quizQuestions"]}>
                {verification.quizQuestions?.length > 0 ? (
                  verification.quizQuestions.map((q: any, i: number) => (
                    <div key={i} style={styles["quizQuestion"]}>
                      <input
                        type="text"
                        style={styles["quizInput"]}
                        placeholder="Question text"
                        defaultValue={q.question}
                      />
                      <input
                        type="text"
                        style={styles["quizInput"]}
                        placeholder="Correct answer"
                        defaultValue={q.answer}
                      />
                      <input
                        type="text"
                        style={styles["quizInput"]}
                        placeholder="Wrong answer 1"
                        defaultValue={q.wrong1}
                      />
                      <input
                        type="text"
                        style={styles["quizInput"]}
                        placeholder="Wrong answer 2"
                        defaultValue={q.wrong2}
                      />
                      <input
                        type="text"
                        style={styles["quizInput"]}
                        placeholder="Wrong answer 3"
                        defaultValue={q.wrong3}
                      />
                      <button style={styles["btnGhost"]}>Remove</button>
                    </div>
                  ))
                ) : (
                  <p style={styles["empty"]}>No questions added yet</p>
                )}
              </div>
              <button style={styles["btnSecondary"]}>+ Add Question</button>
            </div>
          )}

          <div style={styles["settingGroup"]}>
            <label style={styles["label"]}>Role on Successful Verification</label>
            <input
              type="text"
              style={styles["input"]}
              placeholder="Role ID"
              defaultValue={verification.roleOnVerify || ""}
            />
            <p style={styles["settingHelp"]}>
              Role to grant after verification. Leave empty to just remove unverified role.
            </p>
          </div>

          <div style={styles["settingGroup"]}>
            <label style={styles["label"]}>Exempt Roles</label>
            <input
              type="text"
              style={styles["input"]}
              placeholder="Role IDs (comma-separated)"
              defaultValue={verification.exemptRoles?.join(", ") || ""}
            />
          </div>

          <div style={styles["settingGroup"]}>
            <label style={styles["label"]}>Minimum Account Age (days)</label>
            <input
              type="number"
              style={styles["input"]}
              defaultValue={verification.accountAgeDays}
              min="0"
              max="365"
            />
            <p style={styles["settingHelp"]}>
              Accounts younger than this must verify. 0 = no requirement.
            </p>
          </div>

          <div style={styles["settingGroup"]}>
            <label style={styles["switchLabel"]}>
              <input
                type="checkbox"
                defaultChecked={verification.requireAvatar}
              />
              <span>Require profile avatar</span>
            </label>
          </div>
        </section>

        {/* Verification Stats */}
        <section style={styles["card"]}>
          <h2 style={styles["cardTitle"]}>Verification Statistics (30 days)</h2>
          <div style={styles["statsGrid"]}>
            <div style={styles["stat"]}>
              <span style={styles["statValue"]}>1,234</span>
              <span style={styles["statLabel"]}>Total Attempts</span>
            </div>
            <div style={styles["stat"]}>
              <span style={styles["statValue"]}>1,187</span>
              <span style={styles["statLabel"]}>Passed</span>
            </div>
            <div style={styles["stat"]}>
              <span style={styles["statValue"]}>47</span>
              <span style={styles["statLabel"]}>Failed</span>
            </div>
            <div style={styles["stat"]}>
              <span style={styles["statValue"]}>96.2%</span>
              <span style={styles["statLabel"]}>Pass Rate</span>
            </div>
          </div>
          <p style={{ ...styles["placeholder"], marginTop: 16 }}>
            Chart placeholder — verification attempts over time
          </p>
        </section>

        {/* Current Verification States */}
        <section style={styles["cardFull"]}>
          <h2 style={styles["cardTitle"]}>Pending Verifications</h2>
          <p style={styles["help"]}>
            Members currently in the verification process.
          </p>
          <div style={styles["placeholder"]}>
            <p>No pending verifications (would query VerificationState model)</p>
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
    marginBottom: 20,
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
    padding: "8px 12px",
    border: "1px solid #d1d5db",
    borderRadius: 6,
    fontSize: 14,
    boxSizing: "border-box",
  },
  select: {
    width: "100%",
    padding: "8px 12px",
    border: "1px solid #d1d5db",
    borderRadius: 6,
    fontSize: 14,
    background: "#ffffff",
    color: "#111827",
    boxSizing: "border-box",
  },
  settingHelp: {
    margin: "6px 0 0 0",
    fontSize: 12,
    color: "#6b7280",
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
  captchaPreview: {
    marginTop: 12,
    padding: 16,
    background: "#f9fafb",
    borderRadius: 8,
    border: "1px solid #e5e7eb",
  },
  previewLabel: {
    margin: "0 0 8px 0",
    fontSize: 13,
    fontWeight: 600,
    color: "#374151",
  },
  captchaImage: {
    background: "#ffffff",
    border: "1px solid #d1d5db",
    borderRadius: 6,
    padding: "16 32",
    display: "inline-block",
    marginBottom: 8,
  },
  captchaText: {
    fontFamily: "monospace",
    fontSize: 24,
    fontWeight: 700,
    letterSpacing: "0.3em",
    color: "#111827",
    userSelect: "none",
  },
  previewNote: {
    margin: 0,
    fontSize: 12,
    color: "#6b7280",
  },
  quizBuilder: {
    marginTop: 16,
    padding: 16,
    background: "#f0f9ff",
    border: "1px solid #bae6fd",
    borderRadius: 8,
  },
  subHeading: {
    fontSize: 15,
    fontWeight: 600,
    margin: "0 0 8px 0",
    color: "#111827",
  },
  quizQuestions: {
    display: "flex",
    flexDirection: "column",
    gap: 12,
  },
  quizQuestion: {
    display: "flex",
    flexWrap: "wrap",
    gap: 8,
    alignItems: "center",
  },
  quizInput: {
    flex: 1,
    minWidth: 150,
    padding: "8px 12px",
    border: "1px solid #bae6fd",
    borderRadius: 6,
    fontSize: 13,
  },
  statsGrid: {
    display: "grid",
    gridTemplateColumns: "repeat(4, 1fr)",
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
  placeholder: {
    color: "#9ca3af",
    fontSize: 14,
    textAlign: "center",
    padding: 20,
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