import { readFileSync, readdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

type TranslationValue = string | { [key: string]: TranslationValue };
type TranslationParams = Record<string, unknown>;

const englishDirectory = resolve(dirname(fileURLToPath(import.meta.url)), "../locales/en");
const resources = Object.fromEntries(
  readdirSync(englishDirectory)
    .filter((file) => file.endsWith(".json") && file !== "index.json")
    .map((file) => [
      file.slice(0, -5),
      JSON.parse(readFileSync(resolve(englishDirectory, file), "utf8")) as TranslationValue,
    ]),
) as Record<string, TranslationValue>;

/** Resolve an English locale key such as `moderation:ban:error:hierarchy`. */
export function translate(key: string, params: TranslationParams = {}): string {
  const [namespace, ...segments] = key.split(":");
  if (!namespace) return key;
  let value: TranslationValue | undefined = resources[namespace];

  for (const segment of segments.flatMap((part) => part.split("."))) {
    if (!value || typeof value === "string") break;
    value = value[segment];
  }

  if (typeof value !== "string") return key;
  return value.replace(/\{\{?\s*([^{}\s]+)\s*\}?\}/g, (match, name: string) =>
    Object.prototype.hasOwnProperty.call(params, name) ? String(params[name]) : match,
  );
}
