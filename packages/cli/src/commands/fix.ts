/**
 * `necro fix`: find fix candidates for each visible problem and apply the
 * confident ones, or print them as a unified diff with `--dry-run`.
 *
 * Core picks and guards every replacement (autoApply, `fix.minConfidence`,
 * no Vampire targets, no bare URLs, no links that run code) and the patcher
 * changes only the bytes of the URL. Files are read and written only through
 * the containment checks, never through a symbolic link.
 */

import { access, constants } from "node:fs/promises";
import {
  applyFixes,
  createResurrectCache,
  formatReport,
  resurrect,
  type Finding,
  type PatchIo,
  type Verdict,
} from "@link-necromancer/core";
import { RepoError, readContained, resolveInside } from "@link-necromancer/core/node";
import type { Command } from "../args.js";
import type { ExitCode } from "../main.js";
import { writeFileAtomic, writeReport } from "../output.js";
import { sanitizeTerminal } from "../pretty.js";
import { prepare, withFlags, type CommandContext } from "./prepare.js";
import { hiddenNote } from "./scan.js";

type FixCommand = Extract<Command, { name: "fix" }>;

const ACTIONABLE: ReadonlySet<Verdict> = new Set(["vampire", "ghost", "zombie", "wanderer"]);
const SAFE_MIN_CONFIDENCE = 0.9;

/** PatchIo confined to the scan root. */
export function containedIo(root: string): PatchIo {
  return {
    async readFile(file) {
      const read = await readContained(root, file);
      if (read.status !== "ok") throw new RepoError(`${JSON.stringify(file)} not read: ${read.reason}`, "INVALID_PATH");
      return read.content;
    },
    async writeFile(file, data) {
      const target = await resolveInside(root, file);
      await access(target, constants.W_OK);
      await writeFileAtomic(target, data);
    },
  };
}

/** Fills `fixes` from core `resurrect` for actionable findings that have none. */
export async function withFixes(findings: readonly Finding[], ctx: CommandContext, config: Parameters<typeof resurrect>[2]): Promise<Finding[]> {
  const cache = createResurrectCache();
  return Promise.all(
    findings.map(async (f) => {
      if (!ACTIONABLE.has(f.verdict) || f.fixes.length > 0) return f;
      const fixes = await resurrect(f, ctx.ports, config, { scheduler: ctx.scheduler, cache });
      return { ...f, fixes };
    }),
  );
}

function missingReplacements(findings: readonly Finding[]): string | undefined {
  const count = findings.filter((f) => ACTIONABLE.has(f.verdict) && f.fixes.length === 0).length;
  if (count === 0) return undefined;
  if (count === 1) return "1 link problem has no known replacement; run necro scan to see it.";
  return `${count} link problems have no known replacement; run necro scan to see them.`;
}

export async function fixCommand(cmd: FixCommand, ctx: CommandContext): Promise<ExitCode> {
  if (cmd.minConfidence !== undefined && cmd.minConfidence < SAFE_MIN_CONFIDENCE) {
    ctx.warn(
      `necro: warning: --min-confidence ${cmd.minConfidence} is below ${SAFE_MIN_CONFIDENCE}; less certain fixes will be written. Review the diff before committing.`,
    );
  }
  const p = await prepare({ paths: cmd.paths, seance: cmd.seance, baseline: cmd.baseline }, ctx);
  const config = withFlags(p.config, {});
  if (cmd.minConfidence !== undefined) config.fix.minConfidence = cmd.minConfidence;

  const note = hiddenNote(p.hiddenOccurrences);
  if (note !== undefined) ctx.warn(note);

  const findings = await withFixes(p.visible, ctx, config);
  const missing = missingReplacements(findings);
  const io = containedIo(ctx.root);

  if (cmd.dryRun) {
    const contents = new Map<string, Buffer>();
    for (const f of findings) {
      if (f.fixes.length === 0) continue;
      for (const o of f.occurrences) {
        if (!contents.has(o.file)) contents.set(o.file, await io.readFile(o.file));
      }
    }
    const patch = contents.size === 0 ? "" : formatReport(findings, "patch", config, contents);
    if (patch !== "") await writeReport(patch, { stdout: ctx.deps.stdout });
    else ctx.warn(missing ? `necro: the patch is empty: ${missing}` : "necro: nothing to fix: the patch is empty.");
    return 0;
  }

  const summary = await applyFixes(findings, config.fix, false, io);
  const n = summary.patchedFiles.length;
  const s = summary.skippedFixes;
  if (n === 0 && s === 0) {
    await writeReport(missing ? `No fix found. ${missing}\n` : "Nothing to fix.\n", { stdout: ctx.deps.stdout });
    return 0;
  }
  const lines = [`Patched ${n} ${n === 1 ? "file" : "files"}${n > 0 ? ":" : "."}`];
  for (const file of summary.patchedFiles) lines.push(`  ${sanitizeTerminal(file)}`);
  if (s > 0) {
    lines.push(`${s} ${s === 1 ? "fix" : "fixes"} skipped (below fix.minConfidence, not auto-applicable, or not safe to write).`);
  }
  await writeReport(`${lines.join("\n")}\n`, { stdout: ctx.deps.stdout });
  return 0;
}
