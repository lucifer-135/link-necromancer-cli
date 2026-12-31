/**
 * Unit tests for extraction helpers: `isConnectionHintRel` in
 * src/extract/bare-url.ts and `followedByPlaceholder` in
 * src/extract/template.ts.
 */

import { describe, expect, it } from "vitest";
import { isConnectionHintRel } from "../src/extract/bare-url.js";
import { followedByPlaceholder } from "../src/extract/template.js";

describe("isConnectionHintRel", () => {
  it.each<[string, boolean]>([
    ["preconnect", true],
    ["dns-prefetch", true],
    ["PRECONNECT", true],
    ["preconnect stylesheet", true],
    ["stylesheet preconnect", true],
    ["  preconnect\tcrossorigin", true],
    ["stylesheet", false],
    ["preload", false],
    ["preconnected", false],
    ["", false],
  ])("%j -> %s", (rel, expected) => {
    expect(isConnectionHintRel(rel)).toBe(expected);
  });
});

describe("followedByPlaceholder", () => {
  it.each<[string, boolean]>([
    ["<version>/users", true],
    ["<your-org>", true],
    ["<repo.name>", true],
    ["<br>", false],
    ["<BR>", false],
    ["<a>", false],
    ["<hr>", false],
    ["<i>", false],
    ["<kbd>", false],
    ["<s>", false],
    ["<small>", false],
    ["<img>", false],
    ["<sub>", false],
    ["<u>", false],
    ["</a>", false],
    ["<br/>", false],
    ["<two words>", false],
    ["<1st>", false],
    [" <version>", false],
    ["", false],
  ])("%j -> %s", (textAfter, expected) => {
    expect(followedByPlaceholder(textAfter)).toBe(expected);
  });
});
