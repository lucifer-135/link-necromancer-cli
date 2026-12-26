import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { TOOL_NAMES } from "../../src/tools/schemas.js";

describe("packages/mcp/README.md", () => {
  it("documents every tool exposed by the server", () => {
    const readme = readFileSync(new URL("../../README.md", import.meta.url), "utf8");
    for (const name of TOOL_NAMES) expect(readme).toContain(`\`${name}\``);
  });

  it("lists the error codes and limits", () => {
    const readme = readFileSync(new URL("../../README.md", import.meta.url), "utf8");
    for (const code of [
      "INVALID_ARGUMENTS",
      "INVALID_URL",
      "INVALID_DATE",
      "WORKSPACE_ROOT_UNKNOWN",
      "WORKSPACE_ROOT_INVALID",
      "PATH_OUTSIDE_WORKSPACE",
      "PATH_NOT_FOUND",
      "UNSUPPORTED_FILE",
      "LIMIT_EXCEEDED",
      "TIMEOUT",
      "INTERNAL_ERROR",
      "GIT_REF_INVALID",
      "FILE_CHANGED_DURING_SCAN",
      "GIT_SCAN_UNAVAILABLE",
    ]) {
      expect(readme).toContain(`\`${code}\``);
    }
    for (const limit of ["60 seconds", "90 seconds", "300 seconds", "5,000 entries"]) {
      expect(readme).toContain(limit);
    }
  });
});
