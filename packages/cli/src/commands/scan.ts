/**
 * `necro scan`: report every link problem; exit 1 when core `shouldFail`
 * says the visible findings meet the failure threshold.
 */

import { stat } from "node:fs/promises";
import path from "node:path";
import { formatReport, shouldFail } from "@link-necromancer/core";
import type { Command } from "../args.js";
import { CliError } from "../errors.js";
import type { ExitCode } from "../main.js";
import { writeReport } from "../output.js";
import { formatPretty, sanitizeTerminal, shouldColor } from "../pretty.js";
import { prepare, type CommandContext } from "./prepare.js";

type ScanCommand = Extract<Command, { name: "scan" }>;

/** Diagnostic for occurrences hidden by the baseline; empty when none. */
export function hiddenNote(hidden: number): string | undefined {
  if (hidden === 0) return undefined;
  return `necro: ${hidden} ${hidden === 1 ? "occurrence" : "occurrences"} hidden by the baseline (.necromancer/baseline.json); run with --no-baseline to show ${hidden === 1 ? "it" : "them"}.`;
}

export async function scanCommand(cmd: ScanCommand, ctx: CommandContext): Promise<ExitCode> {
  if (cmd.output !== undefined) {
    const outFile = path.resolve(ctx.root, cmd.output);
    const outDir = path.dirname(outFile);
    const exists = await stat(outDir).then((s) => s.isDirectory(), () => false);
    if (!exists) {
      throw new CliError(`--output: the folder "${path.dirname(cmd.output)}" does not exist`);
    }
    if (await stat(outFile).then((s) => s.isDirectory(), () => false)) {
      throw new CliError(`--output: "${cmd.output}" is a folder; give a file name`);
    }
  }

  const p = await prepare(
    {
      paths: cmd.paths,
      seance: cmd.seance,
      baseline: cmd.baseline,
      ...(cmd.changedSince !== undefined ? { changedSince: cmd.changedSince } : {}),
      ...(cmd.failOn !== undefined ? { failOn: cmd.failOn } : {}),
    },
    ctx,
  );

  if (p.files.length === 0) {
    ctx.warn(
      'necro: no file to scan. By default, necro reads Markdown, HTML, package.json and workflow files; see "include" in the config.',
    );
  }

  const { stdout, env } = ctx.deps;
  let text: string;
  if (cmd.format === "pretty") {
    const toTerminal = cmd.output === undefined;
    const columns = (stdout as { columns?: unknown }).columns;
    text = formatPretty(p.visible, {
      color: toTerminal && shouldColor(stdout, env),
      hidden: p.hiddenOccurrences,
      skippedSeance: p.result.skippedSeanceCount,
      fixesSearched: false,
      ...(toTerminal && stdout.isTTY === true && typeof columns === "number" ? { width: columns } : {}),
    });
  } else {
    text = formatReport(p.visible, cmd.format, p.config);
  }

  // The pretty report in the terminal ends with this note already; repeat it on stderr only where it is not shown.
  const reportHasNote = cmd.format === "pretty" && cmd.output === undefined;
  const note = hiddenNote(p.hiddenOccurrences);
  if (note !== undefined && !reportHasNote) ctx.warn(note);
  await writeReport(text, {
    stdout,
    ...(cmd.output !== undefined ? { file: path.resolve(ctx.root, cmd.output) } : {}),
  });
  if (cmd.output !== undefined) ctx.warn(`necro: report written to ${sanitizeTerminal(cmd.output)}`);
  return shouldFail(p.visible, p.config) ? 1 : 0;
}
