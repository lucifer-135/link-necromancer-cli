/**
 * Parser for `necromancer.config.json`.
 *
 * The config is data from a repository that may be untrusted. It is parsed
 * with `JSON.parse` only; this module never loads code. Every key is
 * optional; missing keys take the core defaults. `$schema` is ignored and
 * other unknown keys give warnings and are dropped. Values are checked by
 * core `validateConfig`, which throws `NecroError('INVALID_CONFIG')` naming
 * the key.
 */

import {
  NecroError,
  resolveConfig,
  validateConfig,
  type NecroConfig,
  type ResolvedNecroConfig,
} from "../config.js";

export const CONFIG_FILE_NAME = "necromancer.config.json";
/** Larger config files are rejected. */
export const MAX_CONFIG_BYTES = 64 * 1024;

export const DEFAULT_INCLUDE: readonly string[] = Object.freeze([
  "**/*.{md,markdown,mdx,html,htm}",
  "**/package.json",
  // Workflow files hold `uses:` lines, which run code (unbreakable-links R7.1).
  ".github/workflows/*.{yml,yaml}",
  // Composite actions hold the same `uses:` lines.
  "**/action.{yml,yaml}",
]);
export const DEFAULT_EXCLUDE: readonly string[] = Object.freeze(["**/node_modules/**", "**/.git/**", ".necromancer/**"]);

/** failOn values that make sense for CI; core also accepts `alive` and `unknown`, which never fail. */
const FAIL_ON = ["vampire", "ghost", "zombie", "wanderer", "none"];

/** Keys known to core `validateConfig`, by object path. */
const KNOWN_KEYS: Readonly<Record<string, readonly string[]>> = {
  "": [
    "$schema",
    "ignoreUrls",
    "include",
    "exclude",
    "seance",
    "fix",
    "failOnMinConfidence",
    "format",
    "concurrency",
    "timeoutMs",
    "failOn",
  ],
  seance: ["enabled", "driftThreshold", "maxLinks"],
  fix: ["minConfidence", "pinDrift", "style"],
  concurrency: ["global", "perHost"],
};

/** Left in place so core rejects them; never copied by assignment. */
const PROTOTYPE_KEYS = new Set(["__proto__", "constructor", "prototype"]);

export interface SurfaceConfig extends ResolvedNecroConfig {
  include: string[];
  exclude: string[];
}

function isObject(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

function editDistance(key: string, candidate: string): number {
  let row = Array.from({ length: candidate.length + 1 }, (_, j) => j);
  for (let i = 0; i < key.length; i++) {
    const next = [i + 1];
    for (let j = 0; j < candidate.length; j++) {
      const substitution = row[j] + (key[i] === candidate[j] ? 0 : 1);
      next.push(Math.min(row[j + 1] + 1, next[j] + 1, substitution));
    }
    row = next;
  }
  return row[candidate.length];
}

/** Suggest only a unique nearest key, within two edits (one for short keys). */
function suggestKey(key: string, known: readonly string[]): string | undefined {
  if (key.length > 40) return undefined;
  const limit = key.length <= 3 ? 1 : 2;
  let best = limit + 1;
  let suggestion: string | undefined;
  for (const candidate of known) {
    if (Math.abs(candidate.length - key.length) > limit) continue;
    const distance = editDistance(key, candidate);
    if (distance < best) {
      best = distance;
      suggestion = candidate;
    } else if (distance === best) {
      suggestion = undefined;
    }
  }
  return suggestion;
}

/**
 * Copies `obj` keeping known keys (and prototype keys, as own properties, so
 * core can reject them). Unknown keys become warnings.
 */
function stripUnknown(obj: Record<string, unknown>, at: string, warn: (key: string, suggestion?: string) => void): Record<string, unknown> {
  const known = Object.hasOwn(KNOWN_KEYS, at) ? KNOWN_KEYS[at] : [];
  const out: Record<string, unknown> = {};
  for (const key of Object.keys(obj)) {
    if (!known.includes(key) && !PROTOTYPE_KEYS.has(key)) {
      const prefix = at === "" ? "" : `${at}.`;
      const suggestion = suggestKey(key, known);
      warn(prefix + key, suggestion && prefix + suggestion);
      continue;
    }
    const value = obj[key];
    const copy = at === "" && key !== "" && Object.hasOwn(KNOWN_KEYS, key) && isObject(value) ? stripUnknown(value, key, warn) : value;
    Object.defineProperty(out, key, { value: copy, enumerable: true, writable: true, configurable: true });
  }
  return out;
}

function invalid(source: string, message: string): never {
  throw new NecroError(`${source}: ${message}`.slice(0, 400), "INVALID_CONFIG");
}

/**
 * Parses config text. `source` names the file in messages and warnings.
 * Returns the fully resolved config plus `include` and `exclude`.
 */
export function parseConfigText(text: string, source: string): { config: SurfaceConfig; warnings: string[] } {
  if (Buffer.byteLength(text, "utf8") > MAX_CONFIG_BYTES) {
    invalid(source, `file is larger than ${MAX_CONFIG_BYTES} bytes`);
  }
  let json: unknown;
  try {
    json = JSON.parse(text.startsWith("\uFEFF") ? text.slice(1) : text);
  } catch (err) {
    invalid(source, `not valid JSON (${err instanceof Error ? err.message : String(err)})`);
  }
  if (!isObject(json)) invalid(source, "config must be a JSON object");

  const warnings: string[] = [];
  const stripped = stripUnknown(json, "", (key, suggestion) => {
    const hint = suggestion ? ` (did you mean "${suggestion}"?)` : "";
    warnings.push(`${source}: unknown key "${key}" ignored${hint}`);
  });
  if (stripped.failOn !== undefined && !FAIL_ON.includes(stripped.failOn as string)) {
    invalid(source, `failOn: must be one of ${FAIL_ON.join(", ")}`);
  }

  let validated: NecroConfig;
  try {
    validated = validateConfig(stripped);
  } catch (err) {
    if (err instanceof NecroError) invalid(source, err.message);
    throw err;
  }
  return {
    config: {
      ...resolveConfig(validated),
      include: validated.include ?? [...DEFAULT_INCLUDE],
      exclude: validated.exclude ?? [...DEFAULT_EXCLUDE],
    },
    warnings,
  };
}
