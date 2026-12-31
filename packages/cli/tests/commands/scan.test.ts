import { execFileSync } from "node:child_process";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { formatReport, resolveConfig } from "@link-necromancer/core";
import { BASELINE_PATH, createGit, fingerprint, serializeBaseline } from "@link-necromancer/core/node";
import { createContext } from "../../src/commands/prepare.js";
import { scanCommand } from "../../src/commands/scan.js";
import { LOREM, fakePorts, harness, html, removeDir, sink, tempDir, writeFiles, type Harness } from "../helpers.js";

const ALIVE = "https://docs.acme-tools.dev/guide";
const GONE = "https://docs.acme-tools.dev/old";
const pages = { [ALIVE]: html("Guide", LOREM) };

let root: string;
beforeEach(async () => {
  root = await tempDir();
  await writeFiles(root, { "docs/a.md": `# Docs\n\n[guide](${ALIVE})\n\n[old](${GONE})\n` });
});
afterEach(async () => {
  await removeDir(root);
});

type ScanCmd = Parameters<typeof scanCommand>[0];
function cmd(extra: Partial<ScanCmd> = {}): ScanCmd {
  return { name: "scan", paths: [], format: "pretty", seance: false, baseline: true, ...extra };
}

async function runScan(extra: Partial<ScanCmd>, h: Harness = harness(root, fakePorts({ pages }))) {
  const ctx = await createContext(h.deps);
  const code = await scanCommand(cmd(extra), ctx);
  return { code, out: h.stdout.text(), err: h.stderr.text() };
}

describe("scan", () => {
  it("prints the pretty report by default", async () => {
    const { code, out } = await runScan({});
    expect(code).toBe(0);
    expect(out).toContain("Link Necromancer:");
    expect(out).toContain("GHOST");
    expect(out).toContain("docs/a.md:5:");
    expect(out).not.toContain("\u001b[");
  });

  it("colours pretty output only on a TTY without NO_COLOR", async () => {
    const tty = sink(true);
    const h = harness(root, fakePorts({ pages }), { stdout: tty });
    h.stdout = tty;
    expect((await runScan({}, h)).out).toContain("\u001b[");

    const noColor = sink(true);
    const h2 = harness(root, fakePorts({ pages }), { stdout: noColor, env: { NO_COLOR: "1" } });
    h2.stdout = noColor;
    expect((await runScan({}, h2)).out).not.toContain("\u001b[");
  });

  it.each(["json", "sarif", "markdown"] as const)("formats %s with core formatReport", async (format) => {
    const { code, out } = await runScan({ format });
    expect(code).toBe(0);
    if (format !== "markdown") expect(() => JSON.parse(out) as unknown).not.toThrow();
    // Same bytes as core produces for the same findings.
    const h = harness(root, fakePorts({ pages }));
    const ctx = await createContext(h.deps);
    const { prepare } = await import("../../src/commands/prepare.js");
    const p = await prepare({ paths: [], seance: false, baseline: true }, ctx);
    const expected = formatReport(p.visible, format, p.config);
    const normalize = (s: string): string => s.replace(/"durationMs":\s*\d+/g, "").replace(/\d{4}-\d{2}-\d{2}T[\d:.]+Z/g, "");
    expect(normalize(out)).toBe(normalize(expected));
  });

  it("json output carries file:line for each occurrence", async () => {
    const { out, err } = await runScan({ format: "json" });
    expect(out).toContain("docs/a.md");
    expect(out).toContain(GONE);
    expect(err).not.toContain("report written");
  });

  it("--output writes the report to a file without colour", async () => {
    const tty = sink(true);
    const h = harness(root, fakePorts({ pages }), { stdout: tty });
    h.stdout = tty;
    const { out, err } = await runScan({ output: "report.txt" }, h);
    expect(out).toBe("");
    expect(err).toContain("necro: report written to report.txt");
    const written = await readFile(join(root, "report.txt"), "utf8");
    expect(written).toContain("Link Necromancer:");
    expect(written).not.toContain("\u001b[");
  });

  it("--output fails before scanning when the parent folder does not exist", async () => {
    const ports = fakePorts({ pages });
    const h = harness(root, ports);
    const ctx = await createContext(h.deps);
    await expect(scanCommand(cmd({ output: "reports/out.json" }), ctx)).rejects.toThrow(
      '--output: the folder "reports" does not exist',
    );
    expect(ports.requests).toHaveLength(0);
  });

  it.each(["docs", "docs/", "."])("--output fails before scanning when it names a folder: %s", async (output) => {
    const ports = fakePorts({ pages });
    const ctx = await createContext(harness(root, ports).deps);
    await expect(scanCommand(cmd({ output }), ctx)).rejects.toThrow(
      `--output: "${output}" is a folder; give a file name`,
    );
    expect(ports.requests).toHaveLength(0);
  });

  it("--output replaces an existing file", async () => {
    await writeFiles(root, { "report.txt": "old report" });
    await runScan({ output: "report.txt" });
    const written = await readFile(join(root, "report.txt"), "utf8");
    expect(written).toContain("Link Necromancer:");
    expect(written).not.toContain("old report");
  });

  it("reports the hidden count on stderr; machine formats hold only visible findings", async () => {
    await writeFiles(root, { [BASELINE_PATH]: serializeBaseline([fingerprint("docs/a.md", GONE, "http-404")]) });
    const { out, err } = await runScan({ format: "json" });
    expect(err).toContain("1 occurrence hidden by the baseline");
    expect(out).not.toContain(GONE);
  });

  it("prints the hidden count once: in the pretty report, or on stderr when the report goes to a file", async () => {
    await writeFiles(root, { [BASELINE_PATH]: serializeBaseline([fingerprint("docs/a.md", GONE, "http-404")]) });
    const inTerminal = await runScan({});
    expect(inTerminal.out).toContain("1 occurrence hidden by the baseline");
    expect(inTerminal.err).not.toContain("hidden by the baseline");
    const toFile = await runScan({ output: "report.txt" });
    expect(toFile.err).toContain("1 occurrence hidden by the baseline");
    expect(await readFile(join(root, "report.txt"), "utf8")).toContain("1 occurrence hidden by the baseline");
  });

  it("exit code follows shouldFail on the visible findings", async () => {
    expect((await runScan({})).code).toBe(0);
    expect((await runScan({ failOn: "ghost" })).code).toBe(1);
    expect((await runScan({ failOn: "none" })).code).toBe(0);
    await writeFiles(root, { [BASELINE_PATH]: serializeBaseline([fingerprint("docs/a.md", GONE, "http-404")]) });
    expect((await runScan({ failOn: "ghost" })).code).toBe(0);
    expect((await runScan({ failOn: "ghost", baseline: false })).code).toBe(1);
    expect(resolveConfig({}).failOn).toBe("vampire");
  });

  describe("no file to scan", () => {
    const NO_FILE = "necro: no file to scan.";
    let other: string;
    beforeEach(async () => {
      other = await tempDir();
    });
    afterEach(async () => {
      await removeDir(other);
    });

    it("says so on stderr for a folder without a file it reads, and changes neither stdout nor the exit code", async () => {
      await writeFiles(other, { "notes.txt": `${GONE}\n` });
      const pretty = await runScan({}, harness(other, fakePorts({ pages })));
      expect(pretty.err).toContain(NO_FILE);
      expect(pretty.out).toContain("No link problems found.");
      expect(pretty.out).not.toContain(NO_FILE);
      expect(pretty.code).toBe(0);
      const json = await runScan({ format: "json" }, harness(other, fakePorts({ pages })));
      expect(json.err).toContain(NO_FILE);
      expect(JSON.parse(json.out)).toEqual([]);
    });

    it("says so when include matches nothing", async () => {
      await writeFiles(root, { "necromancer.config.json": JSON.stringify({ include: ["handbook/**/*.md"] }) });
      expect((await runScan({})).err).toContain(NO_FILE);
    });

    it("stays quiet when a file was scanned and has no link", async () => {
      await writeFiles(other, { "README.md": "# No link here\n" });
      const { out, err } = await runScan({}, harness(other, fakePorts({ pages })));
      expect(out).toContain("No link problems found.");
      expect(err).toBe("");
    });

    it("stays quiet when --changed-since leaves no changed line", async () => {
      const git = (...args: string[]) =>
        execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@example.com", "-c", "commit.gpgsign=false", ...args], { cwd: root });
      git("init", "-q");
      git("add", ".");
      git("commit", "-q", "-m", "docs");
      const { out, err } = await runScan({ changedSince: "HEAD" }, harness(root, fakePorts({ pages }), { git: createGit(root) }));
      expect(out).toContain("No link problems found.");
      expect(err).not.toContain(NO_FILE);
    });
  });

  it("uses failOn from the config when no flag is given", async () => {
    await writeFiles(root, { "necromancer.config.json": JSON.stringify({ failOn: "ghost" }) });
    expect((await runScan({})).code).toBe(1);
  });

  it("lists a link whose connection was dropped under COULD NOT DECIDE, not NOT CHECKED", async () => {
    const dropped = "https://docs.acme-tools.dev/dropped";
    await writeFiles(root, { "docs/a.md": `[dropped](${dropped})\n` });
    const base = fakePorts({ pages });
    const ports = {
      ...base,
      http: {
        async fetch() {
          throw Object.assign(new Error("read ECONNRESET"), { code: "ECONNRESET" });
        },
      },
    };
    const { code, out } = await runScan({}, harness(root, ports));
    expect(code).toBe(0);
    expect(out).toContain("COULD NOT DECIDE (1):");
    expect(out).toContain("The request failed before the site answered.");
    expect(out).toContain("none; check again later or by hand");
    expect(out).not.toContain("NOT CHECKED");
    expect(out).not.toContain("Not checked");
    expect(out).not.toContain("this link was not checked");
  });
});
