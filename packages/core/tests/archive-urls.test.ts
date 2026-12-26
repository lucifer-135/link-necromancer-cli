import { describe, expect, it } from "vitest";
import {
  headerValue,
  isValidTimestamp,
  snapshotUrl,
  toCdxTimestamp,
  unwrapArchiveUrl,
} from "../src/resurrect/archive.js";

describe("unwrapArchiveUrl", () => {
  it.each([
    ["https://web.archive.org/web/20200101000000/https://example.org/a", "https://example.org/a"],
    ["https://web.archive.org/web/20200101000000id_/https://example.org/a?b=1", "https://example.org/a?b=1"],
    ["https://web.archive.org/web/2020/http://example.org/a", "http://example.org/a"],
  ])("%s -> %s", (archived, original) => {
    expect(unwrapArchiveUrl(new URL(archived))).toBe(original);
  });

  it.each([
    "https://archive.example.org/web/20200101000000/https://example.org/a",
    "https://web.archive.org/save/https://example.org/a",
    "https://web.archive.org/web/2020*/https://example.org/a",
    "https://web.archive.org/web/20200101000000/ftp://example.org/a",
  ])("gives null for %s", (url) => {
    expect(unwrapArchiveUrl(new URL(url))).toBeNull();
  });
});

describe("isValidTimestamp", () => {
  it("accepts 14 digits", () => {
    expect(isValidTimestamp("20200102030405")).toBe(true);
  });

  it.each(["2020", "20200102030405x"])("refuses %j", (ts) => {
    expect(isValidTimestamp(ts)).toBe(false);
  });
});

describe("toCdxTimestamp", () => {
  it("writes the date in UTC", () => {
    expect(toCdxTimestamp(new Date("2020-01-02T03:04:05.678Z"))).toBe("20200102030405");
  });
});

describe("snapshotUrl", () => {
  it("puts the timestamp and the address together", () => {
    expect(snapshotUrl("20200102030405", "https://example.org/a")).toBe(
      "https://web.archive.org/web/20200102030405/https://example.org/a",
    );
  });

  it("keeps the query of the address", () => {
    expect(snapshotUrl("20200102030405", "https://example.org/a?b=1&c=2")).toBe(
      "https://web.archive.org/web/20200102030405/https://example.org/a?b=1&c=2",
    );
  });
});

describe("headerValue", () => {
  const headers = { "Content-Type": "text/html", "x-archive-src": "crawl.warc.gz" };

  it.each(["content-type", "CONTENT-TYPE", "Content-Type"])("finds %j in any case", (name) => {
    expect(headerValue(headers, name)).toBe("text/html");
  });

  it("finds a lower-case header by a mixed-case name", () => {
    expect(headerValue(headers, "X-Archive-Src")).toBe("crawl.warc.gz");
  });

  it("gives undefined when the header is missing", () => {
    expect(headerValue(headers, "location")).toBeUndefined();
  });
});
