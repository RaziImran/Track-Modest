// §16.1 Welcome image card — 1024×450 PNG via @napi-rs/canvas.
// Drawn by the join handler; fonts bundled in packages/cards/fonts (Inter, Noto Sans).
import { createCanvas, GlobalFonts, loadImage } from "@napi-rs/canvas";
import { existsSync } from "node:fs";
import { join } from "node:path";

export const WIDTH = 1024;
export const HEIGHT = 450;

const FONT_DIR = join(import.meta.dirname, "fonts");

const FONT_REGULAR = join(FONT_DIR, "Inter-Regular.ttf");
const FONT_BOLD = join(FONT_DIR, "Inter-Bold.ttf");
const FONT_NOTO = join(FONT_DIR, "Noto Sans-Regular.ttf");

if (existsSync(FONT_REGULAR)) GlobalFonts.registerFromPath(FONT_REGULAR, "Inter");
if (existsSync(FONT_BOLD)) GlobalFonts.registerFromPath(FONT_BOLD, "Inter Bold");
if (existsSync(FONT_NOTO)) GlobalFonts.registerFromPath(FONT_NOTO, "Noto Sans");

const FAMILY = '"Inter", "Noto Sans", sans-serif';
const FAMILY_BOLD = '"Inter Bold", "Inter", "Noto Sans", sans-serif';

const AVATAR_RADIUS = 110;
const AVATAR_CENTER_X = 180;
const AVATAR_CENTER_Y = HEIGHT / 2;

const PRESET_BACKGROUNDS: Record<string, string> = {
  default: "#0f172a",
  slate: "#1e293b",
  deep: "#111827",
};

const DEFAULT_BACKGROUND = "#0f172a";

export interface WelcomeCardOptions {
  background: string; // preset key or image URL
  avatarUrl: string; // user.displayAvatarURL({ size: 256, extension: "png" })
  username: string;
  memberCount: number;
}

export interface CardBackground {
  kind: "color" | "image";
  value: string;
}

export function resolveBackground(background: string | undefined): CardBackground {
  if (!background) return { kind: "color", value: DEFAULT_BACKGROUND };
  if (Object.prototype.hasOwnProperty.call(PRESET_BACKGROUNDS, background)) {
    return { kind: "color", value: PRESET_BACKGROUNDS[background]! };
  }
  return { kind: "image", value: background };
}

export function getBackgroundPresets(): readonly string[] {
  return Object.keys(PRESET_BACKGROUNDS);
}

export function formatCardMemberCount(count: number): string {
  return Math.max(0, Math.trunc(count)).toLocaleString("en-US");
}

export async function generateWelcomeCard(options: WelcomeCardOptions): Promise<Buffer> {
  const canvas = createCanvas(WIDTH, HEIGHT);
  const ctx = canvas.getContext("2d");

  // ── Background ──
  const bg = resolveBackground(options.background);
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

  // ── Circular avatar ──
  ctx.save();
  ctx.beginPath();
  ctx.arc(AVATAR_CENTER_X, AVATAR_CENTER_Y, AVATAR_RADIUS, 0, Math.PI * 2);
  ctx.clip();
  try {
    const avatar = await loadImage(options.avatarUrl);
    const size = AVATAR_RADIUS * 2;
    ctx.drawImage(
      avatar,
      AVATAR_CENTER_X - AVATAR_RADIUS,
      AVATAR_CENTER_Y - AVATAR_RADIUS,
      size,
      size,
    );
  } catch {
    ctx.fillStyle = "#94a3b8";
    const size = AVATAR_RADIUS * 2;
    ctx.fillRect(
      AVATAR_CENTER_X - AVATAR_RADIUS,
      AVATAR_CENTER_Y - AVATAR_RADIUS,
      size,
      size,
    );
  }
  ctx.restore();

  // Avatar ring
  ctx.beginPath();
  ctx.arc(AVATAR_CENTER_X, AVATAR_CENTER_Y, AVATAR_RADIUS + 6, 0, Math.PI * 2);
  ctx.lineWidth = 8;
  ctx.strokeStyle = "#ffffff";
  ctx.stroke();

  // ── Text ──
  const welcomeText = `Welcome, ${escapeText(options.username)}!`;
  const countText = `Member #${formatCardMemberCount(options.memberCount)}`;

  ctx.fillStyle = "#ffffff";
  ctx.font = `bold 52px ${FAMILY_BOLD}`;
  ctx.textBaseline = "middle";
  ctx.fillText(welcomeText, AVATAR_CENTER_X + AVATAR_RADIUS + 40, HEIGHT * 0.38);

  ctx.font = `30px ${FAMILY}`;
  ctx.fillStyle = "#cbd5e1";
  ctx.fillText(countText, AVATAR_CENTER_X + AVATAR_RADIUS + 40, HEIGHT * 0.62);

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
