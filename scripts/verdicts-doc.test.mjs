import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const read = (rel) => fs.readFileSync(path.join(root, rel), "utf8");

/** String members of `export type <name> = | "a" | "b";` in a TypeScript source file. */
function unionMembers(source, name) {
  // A comment inside the union can hold a semicolon, which would end the match early.
  const stripped = source
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/\/\/.*$/gm, "");
  const m = new RegExp(`export type ${name} =([\\s\\S]*?);`).exec(stripped);
  if (!m) throw new Error(`verdicts.ts has no export type ${name}`);
  return [...m[1].matchAll(/"([^"]+)"/g)].map((match) => match[1]);
}

const verdictsSource = read("packages/core/src/verdicts.ts");
const doc = read("docs/verdicts.md");

describe("docs/verdicts.md", () => {
  it.each(unionMembers(verdictsSource, "Verdict"))("documents verdict %s", (verdict) => {
    expect(doc).toContain(`\`${verdict}\``);
  });

  it.each(unionMembers(verdictsSource, "Verdict"))(
    "has a heading for verdict %s, which SARIF rules link to",
    (verdict) => {
      expect(doc).toMatch(new RegExp(`^### ${verdict}$`, "m"));
    },
  );

  it.each(unionMembers(verdictsSource, "ReasonCode"))(
    "documents reason code %s",
    (code) => {
      expect(doc).toContain(`\`${code}\``);
    },
  );
});
