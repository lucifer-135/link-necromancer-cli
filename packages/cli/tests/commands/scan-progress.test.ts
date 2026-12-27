/** The progress line that `necro scan` draws on a terminal's stderr. */

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createContext, progressLine, PROGRESS_INTERVAL_MS } from "../../src/commands/prepare.js";
import { scanCommand } from "../../src/commands/scan.js";
import { LOREM, fakePorts, harness, html, removeDir, sink, tempDir, writeFiles } from "../helpers.js";

const ALIVE = "https://docs.acme-tools.dev/guide";
const GONE = "https://docs.acme-tools.dev/old";
const pages = { [ALIVE]: html("Guide", LOREM) };
const CLEAR = "\r\x1b[2K";

let root: string;
beforeEach(async () => {
  root = await tempDir();
  await writeFiles(root, { "docs/a.md": `# Docs\n\n[guide](${ALIVE})\n\n[old](${GONE})\n` });
});
afterEach(async () => {
  await removeDir(root);
});

async function scanWith(stderrIsTTY: boolean, format: "pretty" | "json" | "sarif" | "markdown" = "pretty") {
  const h = harness(root, fakePorts({ pages }), { stderr: sink(stderrIsTTY) });
  const ctx = await createContext(h.deps);
  const code = await scanCommand({ name: "scan", paths: [], format, seance: false, baseline: true }, ctx);
  return { code, out: h.stdout.text(), err: (h.deps.stderr as ReturnType<typeof sink>).text() };
}

describe("necro scan progress", () => {
  it("shows a progress line on a terminal and removes it before the report", async () => {
    const { err } = await scanWith(true);
    expect(err).toContain(`${CLEAR}Checked 1 link`);
    expect(err.slice(err.lastIndexOf(CLEAR) + CLEAR.length)).not.toContain("Checked");
  });

  it("prints no progress text when stderr is not a terminal", async () => {
    const { err } = await scanWith(false);
    expect(err).not.toContain("Checked");
    expect(err).not.toContain("\x1b[");
  });

  it.each(["pretty", "json", "sarif", "markdown"] as const)("writes the same %s report on stdout either way", async (format) => {
    const tty = await scanWith(true, format);
    const plain = await scanWith(false, format);
    expect(tty.out).toBe(plain.out);
    expect(tty.code).toBe(plain.code);
  });
});

describe("progressLine", () => {
  it("counts every link but redraws at most every interval", () => {
    const err = sink(true);
    let t = 0;
    const p = progressLine(err, () => t);
    p.tick();
    p.tick();
    p.tick();
    t += PROGRESS_INTERVAL_MS;
    p.tick();
    expect(err.text()).toBe(`${CLEAR}Checked 1 link${CLEAR}Checked 4 links`);
    p.done();
    expect(err.text().endsWith(CLEAR)).toBe(true);
  });

  it("puts a warning on a line of its own", () => {
    const err = sink(true);
    const p = progressLine(err, () => 0);
    p.tick();
    p.warn('necro: skipped "a.md": it looks binary');
    expect(err.text()).toBe(`${CLEAR}Checked 1 link${CLEAR}necro: skipped "a.md": it looks binary\n`);
  });

  it("writes nothing on done when nothing was drawn", () => {
    const err = sink(true);
    progressLine(err).done();
    expect(err.text()).toBe("");
  });
});
