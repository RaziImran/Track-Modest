// §18.3 Safe regex compilation — uses `re2` when available (ReDoS-safe), with a
// guarded native RegExp fallback when the optional native module is not installed.
// Pure: NO discord.js imports. The RE2 module is loaded lazily and cached.
import { createRequire } from "node:module";

export interface CompiledMatcher {
  test(text: string): boolean;
}

let re2Loaded = false;
let re2Ctor: (new (pattern: string, flags?: string) => { test(t: string): boolean }) | null = null;

function loadRE2(): typeof re2Ctor {
  if (re2Loaded) return re2Ctor;
  re2Loaded = true;
  try {
    const require = createRequire(import.meta.url);
    const mod = require("re2") as unknown;
    re2Ctor = (mod as { default?: typeof re2Ctor }).default ?? (mod as typeof re2Ctor);
  } catch {
    re2Ctor = null;
  }
  return re2Ctor;
}

/** True when the ReDoS-safe RE2 engine is available. */
export function isRe2Available(): boolean {
  return loadRE2() !== null;
}

/**
 * Compile a pattern into a matcher. Prefers RE2 (linear-time, ReDoS-safe).
 * Returns null when the pattern is invalid or too long to compile safely.
 */
export function compileRegex(pattern: string, flags?: string): CompiledMatcher | null {
  if (pattern.length > 1000) return null;
  const RE2 = loadRE2();
  try {
    if (RE2) {
      const re = new RE2(pattern, flags);
      return { test: (text: string): boolean => re.test(text) };
    }
    // Fallback: native RegExp (RE2 not installed). Patterns are length-guarded.
    const re = new RegExp(pattern, flags);
    return { test: (text: string): boolean => re.test(text) };
  } catch {
    return null;
  }
}