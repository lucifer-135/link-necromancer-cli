/**
 * Tests for the GitHub address helpers in src/resurrect/github-rename.ts.
 */

import { describe, expect, it } from "vitest";
import { buildGitHubUrl, parseGitHubRepoUrl, repoKey } from "../src/resurrect/github-rename.js";

describe("parseGitHubRepoUrl", () => {
  it.each([
    ["https://github.com/octocat/Hello-World/blob/main/README.md?plain=1", ["blob", "main", "README.md"]],
    ["http://www.github.com/octocat/Hello-World", []],
    ["https://GitHub.com/octocat/Hello-World/", []],
  ])("reads the owner, the repository and the rest of %s", (raw, rest) => {
    const parsed = parseGitHubRepoUrl(raw);
    expect(parsed).not.toBeNull();
    expect(parsed!.owner).toBe("octocat");
    expect(parsed!.repo).toBe("Hello-World");
    expect(parsed!.rest).toEqual(rest);
  });

  it.each([
    "https://github.com/octocat",
    "https://github.com/features/actions",
    "https://gist.github.com/octocat/abc",
    "https://example.org/octocat/Hello-World",
    "https://github.com/octocat/a%20b",
    "not an address",
  ])("gives null for %s", (raw) => {
    expect(parseGitHubRepoUrl(raw)).toBeNull();
  });
});

describe("buildGitHubUrl", () => {
  it("keeps the rest of the path and the query", () => {
    expect(buildGitHubUrl("octocat", "Hello-World", ["blob", "main", "README.md"], "?plain=1")).toBe(
      "https://github.com/octocat/Hello-World/blob/main/README.md?plain=1",
    );
  });

  it("builds the repository address when there is no rest", () => {
    expect(buildGitHubUrl("octocat", "Hello-World", [])).toBe("https://github.com/octocat/Hello-World");
  });
});

describe("repoKey", () => {
  it("ignores upper and lower case", () => {
    expect(repoKey("OctoCat", "Hello-World")).toBe("octocat/hello-world");
  });
});
