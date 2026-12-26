import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { ERROR_CODES } from "../../src/errors.js";
import { TOOL_NAMES } from "../../src/tools/schemas.js";

describe("packages/mcp/README.md", () => {
  it("documents every tool exposed by the server", () => {
    const readme = readFileSync(new URL("../../README.md", import.meta.url), "utf8");
    for (const name of TOOL_NAMES) expect(readme).toContain("`" + name + "`");
  });

  it("lists the error codes and limits", () => {
    const readme = readFileSync(new URL("../../README.md", import.meta.url), "utf8");
    for (const code of ERROR_CODES) {
      expect(readme).toContain("`" + code + "`");
    }
    for (const limit of [
      "60 seconds",
      "90 seconds",
      "300 seconds",
      "5,000 entries",
      "1,000 files",
      "500 different addresses",
      "100 findings",
      "5 places for each",
    ]) {
      expect(readme).toContain(limit);
    }
  });
});
