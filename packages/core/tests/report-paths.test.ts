/**
 * Tests for src/report/paths.ts: the path and URL forms that every report uses.
 */

import { describe, expect, it } from "vitest";
import { findingUrl, toPosixPath, toRelativeUri } from "../src/report/paths.js";

describe("toPosixPath", () => {
  it.each([
    [".\\docs\\guide.md", "docs/guide.md"],
    ["././docs//guide.md", "docs/guide.md"],
    ["../docs/guide.md", "../docs/guide.md"],
  ])("%s -> %s", (path, expected) => {
    expect(toPosixPath(path)).toBe(expected);
  });
});

describe("toRelativeUri", () => {
  it.each([
    ["docs/my guide.md", "docs/my%20guide.md"],
    ["docs/a#b?.md", "docs/a%23b%3F.md"],
    ["docs/100%.md", "docs/100%25.md"],
    ["docs/é.md", "docs/%C3%A9.md"],
  ])("%s -> %s", (path, expected) => {
    expect(toRelativeUri(path)).toBe(expected);
  });

  it("writes half of a character as U+FFFD instead of throwing", () => {
    expect(() => toRelativeUri("docs/a\uD800.md")).not.toThrow();
    expect(toRelativeUri("docs/a\uD800.md")).toBe("docs/a%EF%BF%BD.md");
  });
});

describe("findingUrl", () => {
  it("is the address alone without a fragment", () => {
    expect(findingUrl("https://example.org/a", undefined)).toBe("https://example.org/a");
  });

  it("adds the fragment after #", () => {
    expect(findingUrl("https://example.org/a", "top")).toBe("https://example.org/a#top");
  });

  it("keeps an empty fragment as a lone #", () => {
    expect(findingUrl("https://example.org/a", "")).toBe("https://example.org/a#");
  });
});
