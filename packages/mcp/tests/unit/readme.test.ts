import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { TOOL_NAMES } from "../../src/tools/schemas.js";

describe("packages/mcp/README.md", () => {
  it("documents every tool exposed by the server", () => {
    const readme = readFileSync(new URL("../../README.md", import.meta.url), "utf8");
    for (const name of TOOL_NAMES) expect(readme).toContain(`\`${name}\``);
  });
});
