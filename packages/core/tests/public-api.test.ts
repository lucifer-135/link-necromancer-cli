/**
 * Exports of the package entries: the public API and the names that the CLI,
 * the Action, the MCP server and the web app use.
 */

import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import * as core from "../src/index.js";
import * as testing from "../src/testing.js";
import * as node from "../src/node/index.js";

const RUNTIME_EXPORTS = [
  // public API
  "scan",
  "extractUrls",
  "checkUrl",
  "checkUrls",
  "runSeance",
  "applySeance",
  "resurrect",
  "applyFixes",
  "formatReport",
  "shouldFail",
  "NecroError",
  // used by the CLI and the Action
  "DiskCache",
  "InMemoryCache",
  "Scheduler",
  "validateConfig",
  // used by the MCP server
  "resolveConfig",
  "createHttpClient",
  // used by the web app
  "createDnsResolver",
  "createRdapClient",
  "createWaybackClient",
  "createGitHubClient",
  "guardedFetch",
  "extractMainText",
  "VERDICT_PRECEDENCE",
  "compareVerdicts",
  // links.lock and links that run code
  "NO_HISTORY_SENTENCE",
  "sanitizeTitle",
  "parseLock",
  "serializeLock",
  "mergeLock",
  "updateLock",
  "checkLock",
  "sketchText",
  "estimateJaccard",
  "LockError",
  "findCodeRuns",
  "findWorkflowUses",
  "githubOwnerOf",
  "isValidOwner",
  "GITHUB_ROUTE_NAMES",
  // this task
  "createResurrectCache",
  "createTargetVerifier",
  "compileWildcard",
] as const;

describe("public API", () => {
  it.each(RUNTIME_EXPORTS)("exports %s", (name) => {
    expect(core).toHaveProperty(name);
  });

  it("./testing exports the mock ports", () => {
    for (const name of [
      "makeMockHttpClient",
      "makeMockDnsResolver",
      "makeMockRdapClient",
      "makeMockWaybackClient",
      "makeMockGitHubClient",
      "makeMockBlameProvider",
    ]) {
      expect(testing).toHaveProperty(name);
    }
  });

  it("./node exports createNodePorts", () => {
    expect(node).toHaveProperty("createNodePorts");
  });

  it("package.json maps ., ./pure, ./node and ./testing to built files", () => {
    const pkg = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8")) as {
      exports: Record<string, { types: string; import: string }>;
    };
    expect(pkg.exports).toEqual({
      ".": { types: "./dist/index.d.ts", import: "./dist/index.js" },
      "./pure": { types: "./dist/pure.d.ts", import: "./dist/pure.js" },
      "./node": { types: "./dist/node/index.d.ts", import: "./dist/node/index.js" },
      "./testing": { types: "./dist/testing.d.ts", import: "./dist/testing.js" },
    });
  });
});
