/**
 * Tests for the functions in src/resurrect/github-rename.ts that read and
 * write GitHub addresses.
 */

import { describe, expect, it } from "vitest";
import { buildGitHubUrl, parseGitHubRepoUrl, repoKey } from "../src/resurrect/github-rename.js";

describe("parseGitHubRepoUrl", () => {
  it.each([
    ["https://github.com/octocat/Hello-World/blob/main/README.md?plain=1", ["blob", "main", "README.md"]],
    ["http://www.github.com/octocat/Hello-World", []],
    ["https://GitHub.com/octocat/Hello-World/", []],
  ])("reads the owner, repository and rest of the path from %s", (address, rest) => {
    expect(parseGitHubRepoUrl(address)).toMatchObject({ owner: "octocat", repo: "Hello-World", rest });
  });

  it.each([
    ["no repository", "https://github.com/octocat"],
    ["a page of GitHub", "https://github.com/features/actions"],
    ["a gist", "https://gist.github.com/octocat/abc"],
    ["another site", "https://example.org/octocat/Hello-World"],
    ["a name GitHub does not allow", "https://github.com/octocat/a%20b"],
    ["text that is not an address", "not an address"],
  ])("returns null for %s", (_reason, address) => {
    expect(parseGitHubRepoUrl(address)).toBeNull();
  });
});

describe("buildGitHubUrl", () => {
  it("keeps the rest of the path and the query", () => {
    expect(buildGitHubUrl("octocat", "Hello-World", ["blob", "main", "README.md"], "?plain=1")).toBe(
      "https://github.com/octocat/Hello-World/blob/main/README.md?plain=1",
    );
  });

  it("writes only the owner and repository when there is nothing else", () => {
    expect(buildGitHubUrl("octocat", "Hello-World", [])).toBe("https://github.com/octocat/Hello-World");
  });
});

describe("repoKey", () => {
  it("ignores upper and lower case", () => {
    expect(repoKey("OctoCat", "Hello-World")).toBe("octocat/hello-world");
  });
});
