/**
 * The command context (root, git, config, ports, cache, scheduler) and the
 * preparation shared by `scan`, `fix` and `baseline`:
 * config → files → line filter → scan → baseline.
 *
 * The config and every file the CLI reads from the repository go through
 * core's containment checks: regular files inside the root, never through a
 * symbolic link. The config, the baseline and `links.lock` are data only.
 */

import { lstat } from "node:fs/promises";
import { homedir } from "node:os";
import path from "node:path";
import {
  LOCK_LIMITS,
  LockError,
  NecroError,
  Scheduler,
  createLockReference,
  parseLock,
  scan,
  type Cache,
  type Finding,
  type LockFile,
  type Ports,
  type Runtime,
  type ScanResult,
} from "@link-necromancer/core";
import {
  BASELINE_PATH,
  CONFIG_FILE_NAME,
  MAX_CONFIG_BYTES,
  RepoError,
  applyBaseline,
  changedLines,
  createGit,
  createNodePorts,
  isWorkTree,
  parseBaseline,
  parseConfigText,
  readContained,
  resolveCommit,
  resolveInside,
  selectFiles,
  type Git,
  type SkipReason,
  type SurfaceConfig,
} from "@link-necromancer/core/node";
import type { FailOn } from "../args.js";
import { openResultCache } from "../cache-dir.js";
import type { CliDeps } from "../main.js";
import { sanitizeTerminal } from "../pretty.js";

export const LOCK_FILE = "links.lock";

export interface CommandContext {
  /** Scan_Root: the canonical form of the working directory. */
  root: string;
  deps: CliDeps;
  ports: Ports;
  cache: Cache;
  git: Git | null;
  /** One scheduler for the whole run, shared by the ports and every core call. */
  scheduler: Scheduler;
  /** The config file (or the defaults), before command-line flags. */
  config: SurfaceConfig;
  now(): Date;
  warn(msg: string): void;
}

export interface Prepared {
  config: SurfaceConfig;
  files: string[];
  result: ScanResult;
  visible: Finding[];
  hiddenOccurrences: number;
}

export interface PrepareOptions {
  paths: string[];
  /** Show a progress line on stderr while the links are checked, when stderr is a terminal. */
  progress?: boolean;
  changedSince?: string;
  seance: boolean;
  failOn?: FailOn;
  baseline: boolean;
}

/** Writes one sanitised diagnostic line to stderr. */
export function writeDiagnostic(stderr: NodeJS.WritableStream, msg: string): void {
  stderr.write(`${sanitizeTerminal(msg)}\n`);
}

/** True when `rel` exists under root (as anything, including a symbolic link). */
async function exists(root: string, rel: string): Promise<boolean> {
  try {
    await lstat(path.join(root, rel));
    return true;
  } catch {
    return false;
  }
}

const SKIP_TEXT: Record<SkipReason, string> = {
  "outside-root": "it resolves outside the scan root",
  symlink: "it is a symbolic link",
  "symlinked-directory": "it is inside a symbolically linked directory",
  "not-regular-file": "it is not a regular file",
  "unsupported-type": "its type is not scanned",
  "too-large": "it is too large",
  binary: "it looks binary",
  unreadable: "it could not be read",
  excluded: 'it matches a pattern in "exclude"',
};

/**
 * Reads `rel` when it exists; `undefined` when it does not. A file that
 * exists but is refused (symlink, outside root, too large) is an error.
 */
export async function readRepoFile(
  root: string,
  rel: string,
  maxBytes: number,
  fail: (why: string) => Error,
): Promise<Buffer | undefined> {
  if (!(await exists(root, rel))) return undefined;
  const read = await readContained(root, rel, { maxBytes, rejectBinary: false });
  if (read.status !== "ok") throw fail(SKIP_TEXT[read.reason]);
  return read.content;
}

async function loadConfig(root: string, warn: (msg: string) => void): Promise<SurfaceConfig> {
  const bytes = await readRepoFile(
    root,
    CONFIG_FILE_NAME,
    MAX_CONFIG_BYTES,
    (why) => new NecroError(`${CONFIG_FILE_NAME}: not read because ${why}`, "INVALID_CONFIG"),
  );
  const { config, warnings } = parseConfigText(bytes === undefined ? "{}" : bytes.toString("utf8"), CONFIG_FILE_NAME);
  for (const w of warnings) warn(`necro: warning: ${w}`);
  return config;
}

/** os.homedir(), or undefined when the system cannot name one. */
function userHome(): string | undefined {
  try {
    return homedir();
  } catch {
    return undefined;
  }
}

export async function createContext(deps: CliDeps): Promise<CommandContext> {
  const warn = (msg: string): void => writeDiagnostic(deps.stderr, msg);
  let root: string;
  try {
    root = await resolveInside(deps.cwd, ".");
  } catch {
    throw new RepoError("the current directory does not exist", "NOT_FOUND");
  }
  const config = await loadConfig(root, warn);

  let git: Git | null;
  if (deps.git !== undefined) {
    git = deps.git;
  } else {
    const candidate = createGit(root);
    git = (await isWorkTree(candidate)) ? candidate : null;
  }

  const scheduler = new Scheduler({
    globalConcurrency: config.concurrency.global,
    perHostConcurrency: config.concurrency.perHost,
  });
  const token = deps.env.GITHUB_TOKEN;
  const ports =
    deps.ports ??
    createNodePorts({ ...(token !== undefined && token !== "" ? { githubToken: token } : {}), git, scheduler });
  const cache =
    deps.cache ??
    (await openResultCache(
      root,
      { platform: deps.platform ?? process.platform, env: deps.env, homedir: deps.homedir ?? userHome() },
      warn,
    ));
  const now = deps.now ?? (() => new Date());
  return { root, deps, ports, cache, git, scheduler, config, now, warn };
}

/** Config with command-line flags applied over the file's values. */
export function withFlags(config: SurfaceConfig, flags: { seance?: boolean; failOn?: FailOn }): SurfaceConfig {
  return {
    ...config,
    seance: { ...config.seance, ...(flags.seance === false ? { enabled: false } : {}) },
    fix: { ...config.fix },
    concurrency: { ...config.concurrency },
    ...(flags.failOn !== undefined ? { failOn: flags.failOn } : {}),
  };
}

/** Resolves the `--changed-since` ref; the error names the option and the ref, as a CI log may not show them. */
async function resolveCommitNamed(git: Git, ref: string): Promise<string> {
  try {
    return await resolveCommit(git, ref);
  } catch (err) {
    if (err instanceof RepoError) throw new RepoError(`--changed-since ${JSON.stringify(ref)}: ${err.message}`, err.code);
    throw err;
  }
}

const HTTP_ADDRESS = /^https?:\/\//i;

/**
 * Each path argument must exist inside the root; the error names it. An
 * http(s) address is refused before it is looked up, with a pointer to
 * `necro check`, as it would otherwise read as a file name (or, on Windows,
 * as a bad drive letter).
 */
async function checkPathArgs(root: string, paths: readonly string[]): Promise<void> {
  for (const p of paths) {
    if (HTTP_ADDRESS.test(p)) {
      throw new RepoError(
        `${JSON.stringify(p)} is an address, not a file. To check one address, run: necro check ${p}`,
        "INVALID_PATH",
      );
    }
    try {
      await resolveInside(root, p);
    } catch (err) {
      if (err instanceof RepoError) throw new RepoError(`${JSON.stringify(p)}: ${err.message}`, err.code);
      throw err;
    }
  }
}

/** Candidate files for `paths` (default `.`), reporting skipped files as warnings. */
export async function selectCandidates(ctx: CommandContext, paths: readonly string[], config: SurfaceConfig): Promise<string[]> {
  await checkPathArgs(ctx.root, paths);
  const files = await selectFiles(ctx.root, paths, { include: config.include, exclude: config.exclude }, ctx.git, {
    onSkip: (file, reason) => warnUnread(ctx, file, SKIP_TEXT[reason]),
  });
  // Every command reads its files from here, so each says once why it found nothing to read.
  if (files.length === 0) ctx.warn(NO_FILE_TO_SCAN);
  return files;
}

const NO_FILE_TO_SCAN =
  'necro: no file to scan. By default, necro reads Markdown, HTML, package.json and workflow files; see "include" in the config.';

/** Warns that the links of `file` were not read. */
function warnUnread(ctx: CommandContext, file: string, why: string): void {
  ctx.warn(`necro: skipped ${JSON.stringify(file)}: ${why}`);
}

/**
 * Bytes of a selected file, or undefined after a warning when it cannot be
 * read as text.
 */
export async function readSelected(ctx: CommandContext, file: string): Promise<Buffer | undefined> {
  const read = await readContained(ctx.root, file);
  if (read.status === "ok") return read.content;
  warnUnread(ctx, file, SKIP_TEXT[read.reason]);
  return undefined;
}

/** Reads a file to scan through the containment checks; the error says why it is refused. */
export function containedReader(root: string): (abs: string) => Promise<Buffer> {
  return async (abs) => {
    const rel = path.relative(root, abs);
    const read = await readContained(root, rel);
    if (read.status !== "ok") throw new RepoError(SKIP_TEXT[read.reason], "INVALID_PATH");
    return read.content;
  };
}

/** Parsed `links.lock`, or null when there is none. Throws LockError for a bad file. */
export async function loadLock(ctx: CommandContext): Promise<{ lock: LockFile | null; bytes: Buffer | null }> {
  const bytes = await readRepoFile(
    ctx.root,
    LOCK_FILE,
    LOCK_LIMITS.maxBytes,
    (why) => new LockError(`not read because ${why}`, "$", why === SKIP_TEXT["too-large"] ? "size" : "file"),
  );
  if (bytes === undefined) return { lock: null, bytes: null };
  return { lock: parseLock(bytes, ctx.now()), bytes };
}

/** Runtime for core calls: the run's cache and scheduler, the root, and the lock reference. */
export async function runtimeFor(ctx: CommandContext): Promise<Runtime> {
  const { lock } = await loadLock(ctx);
  return {
    cache: ctx.cache,
    scheduler: ctx.scheduler,
    rootDir: ctx.root,
    readFile: containedReader(ctx.root),
    onUnreadFile: (file, error) => warnUnread(ctx, file, error instanceof Error ? error.message : String(error)),
    ...(lock !== null ? { lockReference: createLockReference(lock) } : {}),
  };
}

async function loadBaseline(root: string): Promise<Set<string> | undefined> {
  const bytes = await readRepoFile(
    root,
    BASELINE_PATH,
    16 * 1024 * 1024,
    (why) => new RepoError(`${BASELINE_PATH} not read because ${why}`, "BAD_BASELINE"),
  );
  if (bytes === undefined) return undefined;
  try {
    return parseBaseline(bytes.toString("utf8"));
  } catch (err) {
    if (err instanceof RepoError) throw new RepoError(`${BASELINE_PATH}: ${err.message}`, err.code);
    throw err;
  }
}

/** Clears the current terminal line and returns the cursor to its start. */
const CLEAR_LINE = "\r\x1b[2K";
/** Fewest milliseconds between two updates of the progress line. */
export const PROGRESS_INTERVAL_MS = 250;

export interface ProgressLine {
  /** Counts one decided link and redraws the line, at most every PROGRESS_INTERVAL_MS. */
  tick(): void;
  /** Prints a warning on a line of its own; the progress line is drawn again on the next tick. */
  warn(msg: string): void;
  /** Removes the progress line. */
  done(): void;
}

/**
 * One line on stderr, `Checked 120 links`, updated in place while a scan
 * runs. Core gives no total, so there is no percentage.
 */
export function progressLine(stderr: NodeJS.WritableStream, clock: () => number = Date.now): ProgressLine {
  let count = 0;
  let shown = false;
  let last = Number.NEGATIVE_INFINITY;
  const clear = (): void => {
    if (shown) stderr.write(CLEAR_LINE);
    shown = false;
  };
  return {
    tick() {
      count++;
      const t = clock();
      if (t - last < PROGRESS_INTERVAL_MS) return;
      last = t;
      stderr.write(`${CLEAR_LINE}Checked ${count.toLocaleString("en-US")} ${count === 1 ? "link" : "links"}`);
      shown = true;
    },
    warn(msg) {
      clear();
      writeDiagnostic(stderr, msg);
    },
    done: clear,
  };
}

export async function prepare(opts: PrepareOptions, ctx: CommandContext): Promise<Prepared> {
  const config = withFlags(ctx.config, {
    seance: opts.seance,
    ...(opts.failOn !== undefined ? { failOn: opts.failOn } : {}),
  });

  // Everything that can be refused offline is checked before any request.
  const files = await selectCandidates(ctx, opts.paths, config);
  let lineFilter: Set<string> | undefined;
  if (opts.changedSince !== undefined) {
    if (ctx.git === null) throw new RepoError("--changed-since needs a git work tree", "NOT_A_REPO");
    const sha = await resolveCommitNamed(ctx.git, opts.changedSince);
    lineFilter = await changedLines(ctx.git, sha, "worktree");
  }
  const baseline = opts.baseline ? await loadBaseline(ctx.root) : undefined;
  // The progress line goes to a terminal only; CI logs and redirected stderr stay as they were.
  const progress = opts.progress === true && ctx.deps.stderr.isTTY === true ? progressLine(ctx.deps.stderr) : undefined;
  const scanCtx: CommandContext = progress === undefined ? ctx : { ...ctx, warn: progress.warn };
  const runtime = await runtimeFor(scanCtx);
  if (progress !== undefined) runtime.onFinding = () => progress.tick();

  let result: ScanResult;
  try {
    result = await scan(files, config, ctx.ports, runtime, lineFilter);
  } finally {
    progress?.done();
  }
  const { visible, hiddenOccurrences } =
    baseline === undefined ? { visible: result.findings, hiddenOccurrences: 0 } : applyBaseline(result.findings, baseline);
  return { config, files, result, visible, hiddenOccurrences };
}
