/** Files whose links cannot be read must never look like files without links. */

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { run } from "../src/main.js";
import { fakePorts, harness, removeDir, tempDir, writeFiles } from "./helpers.js";

const GONE = "https://docs.acme-tools.dev/old";
const DEEP = `${">".repeat(10_000)} x\n\n[gone](${GONE})\n`;

let root: string;
beforeEach(async () => {
  root = await tempDir();
});
afterEach(async () => {
  await removeDir(root);
});

async function necro(args: string[]) {
  const h = harness(root, fakePorts({}));
  const code = await run(args, h.deps);
  return { code, out: h.stdout.text(), err: h.stderr.text() };
}

describe("files whose links cannot be read", () => {
  it("warns for a named unsupported file but not when scanning its folder", async () => {
    await writeFiles(root, { "docs/notes.yaml": "key: value" });
    const named = await necro(["scan", "docs/notes.yaml", "--no-seance"]);
    expect(named.code).toBe(0);
    expect(named.err).toContain('necro: skipped "docs/notes.yaml": its type is not scanned');
    const folder = await necro(["scan", "docs", "--no-seance"]);
    expect(folder.code).toBe(0);
    expect(folder.err).not.toContain("notes.yaml");
  });

  it("warns for a named file that exclude leaves out but not when scanning its folder", async () => {
    await writeFiles(root, {
      "notes.md": `[docs](${GONE})\n`,
      "necromancer.config.json": '{ "exclude": ["notes.md"] }\n',
    });
    const named = await necro(["scan", "notes.md", "--no-seance"]);
    expect(named.code).toBe(0);
    expect(named.err).toContain('necro: skipped "notes.md": it matches a pattern in "exclude"');
    expect(named.out).not.toContain(GONE);
    const folder = await necro(["scan", "--no-seance"]);
    expect(folder.code).toBe(0);
    expect(folder.err).not.toContain("notes.md");
  });

  it("scan reports a dead link in a file that is nested too deeply for the parser", async () => {
    await writeFiles(root, { "deep.md": DEEP });
    const { code, out } = await necro(["scan", "--no-seance", "--fail-on", "ghost"]);
    expect(out).toContain(`deep.md:3:8  ${GONE}`);
    expect(code).toBe(1);
  });

  it("lock --check lists the link of such a file as missing", async () => {
    await writeFiles(root, { "deep.md": DEEP });
    const { code, out } = await necro(["lock", "--check"]);
    expect(out).toContain(`missing: ${GONE} (deep.md:3)`);
    expect(code).toBe(1);
  });

  it.each([["scan", ["scan", "--no-seance"]], ["fix", ["fix", "--dry-run", "--no-seance"]], ["lock", ["lock", "--check"]]])(
    "%s says that it skipped a UTF-16 file",
    async (_name, args) => {
      await writeFiles(root, { "wide.md": Buffer.from(`\ufeff[gone](${GONE})\n`, "utf16le") });
      const { err } = await necro(args);
      expect(err).toContain('necro: skipped "wide.md": it looks binary');
    },
  );
});
