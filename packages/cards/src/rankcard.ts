// §16.4 Rank card — 800×400 PNG via @napi-rs/canvas.
// Fonts bundled in packages/cards/fonts (Inter, Noto Sans) follow the welcome.ts pattern.
import { createCanvas, GlobalFonts, loadImage } from "@napi-rs/canvas";
import { existsSync } from "node:fs";
import { join } from "node:path";

export const WIDTH = 800;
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

export interface RankCardData {
  username: string;
  level: number;
  xp: number;
  xpForNext: number;
  rank: number;
  avatarUrl: string;
}

export async function renderRankCard(data: RankCardData): Promise<Buffer> {
  const canvas = createCanvas(WIDTH, HEIGHT);
  const ctx = canvas.getContext("2d");

  // ── Background ──
  const gradient = ctx.createLinearGradient(0, 0, WIDTH, HEIGHT);
  gradient.addColorStop(0, "#0f172a");
  gradient.addColorStop(1, "#020617");
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, WIDTH, HEIGHT);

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

  // ── Text ──
  const textX = avatarX + avatarRadius + 24;

  ctx.fillStyle = "#ffffff";
  ctx.font = `bold 32px ${FAMILY_BOLD}`;
  ctx.textBaseline = "middle";
  ctx.fillText(escapeText(data.username), textX, HEIGHT * 0.34);

  ctx.fillStyle = "#cbd5e1";
  ctx.font = `20px ${FAMILY}`;
  ctx.fillText(`Level ${data.level}  •  Rank #${data.rank}`, textX, HEIGHT * 0.62);

  // ── XP progress bar ──
  const barY = HEIGHT * 0.78;
  const barHeight = 14;
  const barWidth = WIDTH - textX - 40;
  const progress = data.xpForNext > 0 ? Math.min(1, data.xp / data.xpForNext) : 0;

  ctx.fillStyle = "#1e293b";
  ctx.fillRect(textX, barY - barHeight / 2, barWidth, barHeight);
  ctx.fillStyle = "#3ba55d";
  ctx.fillRect(textX, barY - barHeight / 2, barWidth * progress, barHeight);

  ctx.fillStyle = "#94a3b8";
  ctx.font = `14px ${FAMILY}`;
  ctx.fillText(`${data.xp} / ${data.xpForNext} XP`, textX, barY + barHeight + 20);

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
