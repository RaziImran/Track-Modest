// §23 File & attachment understanding — pure service logic (no discord.js imports).
// Detects supported file kinds from Discord attachment metadata, validates size and
// magic bytes (never trust the extension), flags dangerous types, wraps untrusted
// content for prompt-injection defence, and chunks replies for the Show more button.

export type FileKind = "image" | "pdf" | "text" | "audio" | "video" | "office";

export type RejectReason = "dangerous" | "unsupported" | "oversize";

export interface FileAttachmentMeta {
  name: string;
  contentType?: string | null;
  size: number;
}

export interface DetectOk {
  ok: true;
  kind: FileKind;
  maxSize: number;
  mimeType: string;
  extension: string;
  premium: boolean;
}

export interface DetectErr {
  ok: false;
  reason: RejectReason;
  maxSize?: number;
}

export type DetectResult = DetectOk | DetectErr;

export interface ChunkResult {
  /** First reply chunk, always ≤ maxChars. */
  first: string;
  /** Remainder revealed by the Show more button, empty when nothing more to show. */
  rest: string;
  /** True when there is a rest chunk worth a Show more button. */
  hasMore: boolean;
  /** True when content exceeded showMoreMax and was clipped. */
  truncated: boolean;
}

const MB = 1024 * 1024;

/** Maximum upload size per kind (§23.2). */
export const KIND_MAX_SIZE: Record<FileKind, number> = {
  image: 10 * MB,
  pdf: 20 * MB,
  text: 1 * MB,
  audio: 20 * MB,
  video: 50 * MB,
  office: 10 * MB,
};

/** Kinds that require a premium subscription (§23.2). */
const PREMIUM_KINDS: ReadonlySet<FileKind> = new Set<FileKind>(["video", "office"]);

/** Extension → kind. */
const EXT_KIND: Record<string, FileKind> = {
  png: "image",
  jpg: "image",
  jpeg: "image",
  webp: "image",
  gif: "image",
  pdf: "pdf",
  txt: "text",
  md: "text",
  csv: "text",
  json: "text",
  log: "text",
  js: "text",
  ts: "text",
  py: "text",
  java: "text",
  c: "text",
  cpp: "text",
  cs: "text",
  go: "text",
  rs: "text",
  html: "text",
  css: "text",
  sql: "text",
  yaml: "text",
  xml: "text",
  mp3: "audio",
  wav: "audio",
  ogg: "audio",
  m4a: "audio",
  mp4: "video",
  webm: "video",
  docx: "office",
  xlsx: "office",
  pptx: "office",
};

/** Extension → canonical MIME type sent to Gemini. */
const EXT_MIME: Record<string, string> = {
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  webp: "image/webp",
  gif: "image/gif",
  pdf: "application/pdf",
  txt: "text/plain",
  md: "text/plain",
  csv: "text/plain",
  json: "text/plain",
  log: "text/plain",
  js: "text/plain",
  ts: "text/plain",
  py: "text/plain",
  java: "text/plain",
  c: "text/plain",
  cpp: "text/plain",
  cs: "text/plain",
  go: "text/plain",
  rs: "text/plain",
  html: "text/plain",
  css: "text/plain",
  sql: "text/plain",
  yaml: "text/plain",
  xml: "text/plain",
  mp3: "audio/mpeg",
  wav: "audio/wav",
  ogg: "audio/ogg",
  m4a: "audio/mp4",
  mp4: "video/mp4",
  webm: "video/webm",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
};

/** ContentType → kind fallback when the extension is missing or unrecognised. */
const CONTENT_TYPE_KIND: Record<string, FileKind> = {
  "image/png": "image",
  "image/jpeg": "image",
  "image/webp": "image",
  "image/gif": "image",
  "application/pdf": "pdf",
  "text/plain": "text",
  "audio/mpeg": "audio",
  "audio/wav": "audio",
  "audio/ogg": "audio",
  "audio/mp4": "audio",
  "video/mp4": "video",
  "video/webm": "video",
};

/** Default MIME per kind when neither extension nor contentType is conclusive. */
const KIND_DEFAULT_MIME: Record<FileKind, string> = {
  image: "image/png",
  pdf: "application/pdf",
  text: "text/plain",
  audio: "audio/mpeg",
  video: "video/mp4",
  office: "application/octet-stream",
};

/** Dangerous file types (§23.4) that can carry malware. */
const DANGEROUS_EXTENSIONS: ReadonlySet<string> = new Set<string>([
  "exe",
  "scr",
  "bat",
  "cmd",
  "msi",
  "js",
  "vbs",
  "ps1",
  "jar",
  "apk",
  "docm",
  "xlsm",
  "lnk",
  "iso",
]);

/** Lower-case extension without the dot, or "" when there is none. */
export function getExtension(filename: string): string {
  const base = filename.split(/[\\/]/).pop() ?? filename;
  const dot = base.lastIndexOf(".");
  if (dot <= 0 || dot === base.length - 1) return "";
  return base.slice(dot + 1).toLowerCase();
}

/** True when the filename has a dangerous extension (§23.4). */
export function isDangerousExtension(filename: string): boolean {
  return DANGEROUS_EXTENSIONS.has(getExtension(filename));
}

/** True when the kind requires a premium subscription. */
export function isPremiumKind(kind: FileKind): boolean {
  return PREMIUM_KINDS.has(kind);
}

/** Check an upload size against the per-kind maximum. */
export function validateSize(size: number, kind: FileKind): boolean {
  return size >= 0 && size <= KIND_MAX_SIZE[kind];
}

function kindFromContentType(contentType?: string | null): FileKind | undefined {
  if (!contentType) return undefined;
  const normalized = contentType.split(";")[0]?.trim().toLowerCase() ?? "";
  return CONTENT_TYPE_KIND[normalized];
}

/**
 * Detect the file kind from Discord attachment metadata (extension first, then
 * contentType). Rejects dangerous and unsupported types and oversize uploads.
 */
export function detectFileType(meta: FileAttachmentMeta): DetectResult {
  const extension = getExtension(meta.name);
  if (DANGEROUS_EXTENSIONS.has(extension)) {
    return { ok: false, reason: "dangerous" };
  }

  const kind = EXT_KIND[extension] ?? kindFromContentType(meta.contentType);
  if (!kind) {
    return { ok: false, reason: "unsupported" };
  }

  const maxSize = KIND_MAX_SIZE[kind];
  if (meta.size > maxSize) {
    return { ok: false, reason: "oversize", maxSize };
  }

  const mimeType = EXT_MIME[extension] ?? meta.contentType ?? KIND_DEFAULT_MIME[kind];
  return {
    ok: true,
    kind,
    maxSize,
    mimeType,
    extension,
    premium: PREMIUM_KINDS.has(kind),
  };
}

// ───────────────────────────── magic bytes (§23.3) ─────────────────────────────

function startsWith(bytes: Uint8Array, signature: number[]): boolean {
  if (bytes.length < signature.length) return false;
  for (let i = 0; i < signature.length; i++) {
    if (bytes[i] !== signature[i]) return false;
  }
  return true;
}

function matchesAny(bytes: Uint8Array, signatures: number[][]): boolean {
  return signatures.some((sig) => startsWith(bytes, sig));
}

const IMAGE_SIGNATURES: number[][] = [
  [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a], // PNG
  [0xff, 0xd8, 0xff], // JPEG
  [0x47, 0x49, 0x46, 0x38], // GIF8
];

function isWebp(bytes: Uint8Array): boolean {
  // "RIFF" .... "WEBP"
  return (
    startsWith(bytes, [0x52, 0x49, 0x46, 0x46]) &&
    bytes.length >= 12 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  );
}

function isMp3(bytes: Uint8Array): boolean {
  if (startsWith(bytes, [0x49, 0x44, 0x33])) return true; // "ID3"
  // Frame sync: 0xFF followed by 0xE0-masked bits.
  return bytes.length >= 2 && bytes[0] === 0xff && (bytes[1] ?? 0) >= 0xe0;
}

function isWav(bytes: Uint8Array): boolean {
  return (
    startsWith(bytes, [0x52, 0x49, 0x46, 0x46]) &&
    bytes.length >= 12 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x41 &&
    bytes[10] === 0x56 &&
    bytes[11] === 0x45
  );
}

function isIsoBmff(bytes: Uint8Array): boolean {
  // ...."ftyp" at offset 4 (covers m4a, mp4, and other ISO base media).
  return (
    bytes.length >= 8 &&
    bytes[4] === 0x66 &&
    bytes[5] === 0x74 &&
    bytes[6] === 0x79 &&
    bytes[7] === 0x70
  );
}

/**
 * Verify the file signature ("magic bytes") matches the expected kind after
 * download — never trust the extension. Text/code files carry no signature and
 * are always accepted.
 */
export function validateMagicBytes(buffer: Uint8Array, expectedKind: FileKind): boolean {
  switch (expectedKind) {
    case "text":
      return true;
    case "image":
      return matchesAny(buffer, IMAGE_SIGNATURES) || isWebp(buffer);
    case "pdf":
      return startsWith(buffer, [0x25, 0x50, 0x44, 0x46]); // "%PDF"
    case "audio":
      return (
        matchesAny(buffer, [[0x4f, 0x67, 0x67, 0x53]]) || // "OggS"
        isMp3(buffer) ||
        isWav(buffer) ||
        isIsoBmff(buffer)
      );
    case "video":
      return (
        startsWith(buffer, [0x1a, 0x45, 0xdf, 0xa3]) || // EBML (webm/mkv)
        isIsoBmff(buffer) // mp4
      );
    case "office":
      // docx/xlsx/pptx are ZIP containers.
      return matchesAny(buffer, [
        [0x50, 0x4b, 0x03, 0x04],
        [0x50, 0x4b, 0x05, 0x06],
        [0x50, 0x4b, 0x07, 0x08],
      ]);
    default:
      return false;
  }
}

// ───────────────────────────── untrusted wrapping (§23.4) ─────────────────────────────

/** Wrap file content in <untrusted> tags (prompt-injection defence). */
export function wrapUntrusted(text: string): string {
  return `<untrusted>\n${text}\n</untrusted>`;
}

// ───────────────────────────── reply chunking (§23.3 step 7) ─────────────────────────────

function splitAt(text: string, maxChars: number): { head: string; tail: string } {
  if (text.length <= maxChars) return { head: text, tail: "" };
  let idx = text.lastIndexOf(" ", maxChars);
  if (idx <= 0) idx = maxChars;
  return { head: text.slice(0, idx), tail: text.slice(idx).trimStart() };
}

/**
 * Split a reply so the first message stays within `maxChars` (default 1500) and
 * the Show more remainder fits within `showMoreMax` (default 4000) including the
 * first chunk.
 */
export function chunkReply(text: string, maxChars = 1500, showMoreMax = 4000): ChunkResult {
  if (text.length <= maxChars) {
    return { first: text, rest: "", hasMore: false, truncated: false };
  }

  const { head, tail } = splitAt(text, maxChars);
  const restBudget = Math.max(0, showMoreMax - head.length);

  if (tail.length <= restBudget) {
    return { first: head, rest: tail, hasMore: tail.length > 0, truncated: false };
  }

  const rest = tail.slice(0, restBudget);
  return { first: head, rest, hasMore: rest.length > 0, truncated: true };
}