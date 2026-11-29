// §30.1 Profile card — 934×400 PNG via @napi-rs/canvas.
// Fonts bundled in packages/cards/fonts (Inter, Noto Sans) follow the welcome.ts/rankcard.ts pattern.
import { createCanvas, GlobalFonts, loadImage } from "@napi-rs/canvas";
import { existsSync } from "node:fs";
import { join } from "node:path";

export const WIDTH = 934;
export const HEIGHT = 400;

const FONT_DIR = join(import.meta.dirname, "fonts");

const FONT_REGULAR = join(FONT_DIR, "Inter-Regular.ttf");
const FONT_BOLD = join(FONT_DIR, "Inter-Bold.ttf");
const FONT_NOTO = join(FONT_DIR, "Noto Sans-Regular.ttf");

if (existsSync(FONT_REGULAR)) GlobalFonts.registerFromPath(FONT_REGULAR, "Inter");
if (existsSync(FONT_BOLD)) GlobalFonts.registerFromPath(FONT_BOLD, "Inter Bold");
if (existsSync(FONT_NOTO)) GlobalFonts.registerFromPath(FONT_NOTO, "Noto Sans");

const FAMILY = '"Inter", "Noto Sans", sans-serif';
const FAMILY_BOLD = '"Inter Bold", "Inter", "Noto Sans", sans-serif';

// Background colour presets per rep rank (§30.1: default per rank).
const RANK_BACKGROUNDS: Record<string, string> = {
  at_risk: "#451a1a",      // dark red tint
  newcomer: "#0f172a",     // slate
  member: "#1e293b",       // slate-700
  regular: "#111827",      // gray-900
  trusted: "#0f172a",      // slate with gold accents applied via frame
  legend: "#111827",       // legend frame + dark background
};

const DEFAULT_BACKGROUND = "#0f172a";
const LEGEND_FRAME = "#d4a017"; // gold
const ACCENT = "#3ba55d";

export interface CardBackground {
  kind: "color" | "image";
  value: string;
}

export interface ProfileCardData {
  avatarUrl: string;
  displayName: string;
  rankLabel: string; // e.g. "🌱 Newcomer"
  level: number;
  xp: number;
  xpForNext: number;
  coins: string; // pre-formatted with commas
  bondLevel: number;
  bondStreak: number;
  prestigeStars: number;
  hollowdeepDepth: number;
  badges: string[]; // top 6 badge icons
  background: CardBackground;
  isLegend: boolean;
}

export function resolveBackground(background: string | undefined): CardBackground {
  if (!background) return { kind: "color", value: DEFAULT_BACKGROUND };
  if (Object.prototype.hasOwnProperty.call(RANK_BACKGROUNDS, background)) {
    return { kind: "color", value: RANK_BACKGROUNDS[background]! };
  }
  return { kind: "image", value: background };
}

export function getBackgroundPresets(): readonly string[] {
  return Object.keys(RANK_BACKGROUNDS);
}

export function formatCoins(coins: bigint | number): string {
  const value = typeof coins === "bigint" ? coins : BigInt(coins);
  return value.toLocaleString("en-US");
}

export async function renderProfileCard(data: ProfileCardData): Promise<Buffer> {
  const canvas = createCanvas(WIDTH, HEIGHT);
  const ctx = canvas.getContext("2d");

  // ── Background ──
  const bg = data.background;
  if (bg.kind === "image") {
    try {
      const image = await loadImage(bg.value);
      ctx.drawImage(image, 0, 0, WIDTH, HEIGHT);
    } catch {
      ctx.fillStyle = DEFAULT_BACKGROUND;
      ctx.fillRect(0, 0, WIDTH, HEIGHT);
    }
  } else {
    const gradient = ctx.createLinearGradient(0, 0, WIDTH, HEIGHT);
    gradient.addColorStop(0, bg.value);
    gradient.addColorStop(1, "#020617");
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, WIDTH, HEIGHT);
  }

  // ── Legend-only frame ──
  if (data.isLegend) {
    ctx.strokeStyle = LEGEND_FRAME;
    ctx.lineWidth = 10;
    ctx.lineJoin = "round";
    ctx.strokeRect(8, 8, WIDTH - 16, HEIGHT - 16);
  }

  // ── Circular avatar ──
  const avatarRadius = 60;
  const avatarX = 110;
  const avatarY = HEIGHT / 2;
  ctx.save();
  ctx.beginPath();
  ctx.arc(avatarX, avatarY, avatarRadius, 0, Math.PI * 2);
  ctx.clip();
  try {
    const avatar = await loadImage(data.avatarUrl);
    const size = avatarRadius * 2;
    ctx.drawImage(avatar, avatarX - avatarRadius, avatarY - avatarRadius, size, size);
  } catch {
    ctx.fillStyle = "#94a3b8";
    const size = avatarRadius * 2;
    ctx.fillRect(avatarX - avatarRadius, avatarY - avatarRadius, size, size);
  }
  ctx.restore();

  // Avatar ring
  ctx.beginPath();
  ctx.arc(avatarX, avatarY, avatarRadius + 6, 0, Math.PI * 2);
  ctx.lineWidth = 8;
  ctx.strokeStyle = "#ffffff";
  ctx.stroke();

  // ── Text block ──
  const textX = avatarX + avatarRadius + 24; // 194

  ctx.fillStyle = "#ffffff";
  ctx.font = `bold 30px ${FAMILY_BOLD}`;
  ctx.textBaseline = "middle";
  ctx.fillText(escapeText(data.displayName), textX, 132);

  ctx.fillStyle = "#cbd5e1";
  ctx.font = `20px ${FAMILY}`;
  ctx.fillText(`${data.rankLabel}  •  Level ${data.level}`, textX, 176);

  // ── XP progress bar ──
  const barY = 262;
  const barHeight = 16;
  const barWidth = WIDTH - textX - 40;
  const progress = data.xpForNext > 0 ? Math.min(1, data.xp / data.xpForNext) : 0;

  ctx.fillStyle = "#1e293b";
  ctx.fillRect(textX, barY - barHeight / 2, barWidth, barHeight);
  ctx.fillStyle = ACCENT;
  ctx.fillRect(textX, barY - barHeight / 2, barWidth * progress, barHeight);
  ctx.strokeStyle = "#ffffff";
  ctx.lineWidth = 2;
  ctx.strokeRect(textX, barY - barHeight / 2, barWidth, barHeight);

  ctx.fillStyle = "#94a3b8";
  ctx.font = `14px ${FAMILY}`;
  ctx.fillText(`${data.xp.toLocaleString("en-US")} / ${data.xpForNext.toLocaleString("en-US")} XP`, textX, barY + barHeight + 22);

  // ── Right-hand stats panel ──
  const panelX = WIDTH - 300;
  ctx.fillStyle = "rgba(15, 23, 42, 0.55)";
  ctx.fillRect(panelX - 10, 90, 290, 270);

  ctx.fillStyle = "#ffffff";
  ctx.font = `bold 16px ${FAMILY_BOLD}`;
  ctx.fillText("Profile", panelX, 122);

  const statLine = (y: number, label: string, value: string): void => {
    ctx.fillStyle = "#94a3b8";
    ctx.font = `14px ${FAMILY}`;
    ctx.fillText(label, panelX, y);
    ctx.fillStyle = "#ffffff";
    ctx.font = `16px ${FAMILY_BOLD}`;
    ctx.fillText(value, panelX + 150, y);
  };

  statLine(154, "Coins", data.coins);
  statLine(184, "Nova Bond", `Lv.${data.bondLevel} · ${data.bondStreak} day streak 🔥`);
  statLine(214, "Shopkeeper", `★ ${data.prestigeStars}`);
  statLine(244, "Hollowdeep", `Depth ${data.hollowdeepDepth}`);

  // ── Top 6 badges ──
  ctx.fillStyle = "#94a3b8";
  ctx.font = `14px ${FAMILY}`;
  ctx.fillText("Badges", panelX, 286);

  const badgeStartY = 306;
  const badgeSize = 34;
  const badgeGap = 10;
  const visibleBadges = data.badges.slice(0, 6);
  for (let i = 0; i < visibleBadges.length; i++) {
    const x = panelX + i * (badgeSize + badgeGap);
    ctx.fillStyle = "#1e293b";
    ctx.fillRect(x, badgeStartY, badgeSize, badgeSize);
    ctx.strokeStyle = "#cbd5e1";
    ctx.lineWidth = 2;
    ctx.strokeRect(x, badgeStartY, badgeSize, badgeSize);
    ctx.fillStyle = "#ffffff";
    ctx.font = `22px ${FAMILY}`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(visibleBadges[i]!, x + badgeSize / 2, badgeStartY + badgeSize / 2);
  }
  ctx.textAlign = "start";
  ctx.textBaseline = "alphabetic";

  if (visibleBadges.length === 0) {
    ctx.fillStyle = "#94a3b8";
    ctx.font = `14px ${FAMILY}`;
    ctx.fillText("No badges yet", panelX, badgeStartY + badgeSize / 2);
  }

  return canvas.toBuffer("image/png");
}

function escapeText(text: string): string {
  return text.replace(/[&<>"']/g, (ch) => {
    const map: Record<string, string> = {
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;",
    };
    return map[ch] ?? ch;
  });
}
