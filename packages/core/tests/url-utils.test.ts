import { describe, expect, it, vi } from "vitest";
import {
  isAcceptableTarget,
  isSiteRoot,
  knownTakeoverDate,
  parseHttpUrl,
  stripFragment,
  withFindingFragment,
} from "../src/resurrect/url-utils.js";
import type { ResurrectContext, TargetCheck } from "../src/resurrect/types.js";
import type { Finding, Occurrence } from "../src/types.js";

const ORIGINAL = "https://docs.example.org/guide/start";

function makeOccurrence(url: string, linkedAt?: Date): Occurrence {
  return {
    url,
    rawUrl: url,
    canonicalUrl: url,
    fragment: undefined,
    file: "docs/README.md",
    line: 1,
    col: 1,
    byteRange: { start: 0, end: url.length },
    nodeRange: { start: 0, end: url.length },
    kind: "inline-link",
    linkText: "link",
    linkedAt,
  };
}

function makeFinding(p: Partial<Finding> & { linkedAt?: Date } = {}): Finding {
  const url = p.canonicalUrl ?? ORIGINAL;
  const { linkedAt, ...rest } = p;
  return {
    canonicalUrl: url,
    fragment: undefined,
    occurrences: [makeOccurrence(url, linkedAt)],
    verdict: "ghost",
    reasonCode: "http-404",
    confidence: 0.95,
    unverified: false,
    evidence: { httpStatus: 404 },
    fixes: [],
    candidates: [],
    reRegistrationSignal: false,
    ...rest,
  };
}

function check(verdict: TargetCheck["verdict"], url: string): TargetCheck {
  return {
    verdict,
    reasonCode: verdict === "alive" ? "ok" : "http-404",
    finalUrl: url,
    redirectChain: [],
  };
}

function makeContext(finding: Finding, verdict: TargetCheck["verdict"] = "alive", vampires: string[] = []) {
  const verify = vi.fn(async (url: string) => check(verdict, url));
  const ctx = { finding, vampireDomains: new Set(vampires), verify } as unknown as ResurrectContext;
  return { ctx, verify };
}

describe("parseHttpUrl", () => {
  it.each(["http://example.org/a", "https://example.org/a"])("accepts %s", (raw) => {
    expect(parseHttpUrl(raw)?.toString()).toBe(raw);
  });

  it("resolves a relative address with a base", () => {
    expect(parseHttpUrl("../b?c=1", "https://example.org/x/y/z")?.toString()).toBe("https://example.org/x/b?c=1");
  });

  it.each(["mailto:me@example.org", "not an address"])("gives null for %j", (raw) => {
    expect(parseHttpUrl(raw)).toBeNull();
  });
});

describe("isSiteRoot", () => {
  it.each(["https://example.org", "https://example.org/"])("is true for %s", (url) => {
    expect(isSiteRoot(url)).toBe(true);
  });

  it.each(["https://example.org/a", "https://example.org/?q=1"])("is false for %s", (url) => {
    expect(isSiteRoot(url)).toBe(false);
  });
});

describe("stripFragment", () => {
  it.each([
    ["https://example.org/a#part", "https://example.org/a"],
    ["https://example.org/a", "https://example.org/a"],
    ["https://example.org/a#", "https://example.org/a"],
  ])("%s -> %s", (url, expected) => {
    expect(stripFragment(url)).toBe(expected);
  });
});

describe("withFindingFragment", () => {
  it("adds the fragment of the finding", () => {
    const finding = makeFinding({ fragment: "install" });
    expect(withFindingFragment("https://example.org/b", finding)).toBe("https://example.org/b#install");
  });

  it("leaves an address that has its own fragment alone", () => {
    const finding = makeFinding({ fragment: "install" });
    expect(withFindingFragment("https://example.org/b#setup", finding)).toBe("https://example.org/b#setup");
  });

  it("leaves the address alone when the reason is fragment-missing", () => {
    const finding = makeFinding({ fragment: "install", reasonCode: "fragment-missing" });
    expect(withFindingFragment("https://example.org/b", finding)).toBe("https://example.org/b");
  });
});

describe("knownTakeoverDate", () => {
  const registered = new Date("2023-06-01T00:00:00Z");

  it("gives the registration date when it is after the link date", () => {
    const finding = makeFinding({
      linkedAt: new Date("2020-01-01T00:00:00Z"),
      evidence: { httpStatus: 404, rdapRegistrationDate: registered },
    });
    expect(knownTakeoverDate(finding)).toEqual(registered);
  });

  it("gives the registration date when the link date is unknown", () => {
    const finding = makeFinding({ evidence: { httpStatus: 404, rdapRegistrationDate: registered } });
    expect(knownTakeoverDate(finding)).toEqual(registered);
  });

  it("gives undefined when the registration date is before the link date", () => {
    const finding = makeFinding({
      linkedAt: new Date("2024-01-01T00:00:00Z"),
      evidence: { httpStatus: 404, rdapRegistrationDate: registered },
    });
    expect(knownTakeoverDate(finding)).toBeUndefined();
  });
});

describe("isAcceptableTarget", () => {
  it("accepts an address that is verified as alive", async () => {
    const { ctx, verify } = makeContext(makeFinding());
    await expect(isAcceptableTarget(ctx, "https://docs.example.org/v2/guide/start")).resolves.toBe(true);
    expect(verify).toHaveBeenCalledWith("https://docs.example.org/v2/guide/start");
  });

  it("refuses the original address without verifying it", async () => {
    const { ctx, verify } = makeContext(makeFinding());
    await expect(isAcceptableTarget(ctx, ORIGINAL)).resolves.toBe(false);
    expect(verify).not.toHaveBeenCalled();
  });

  it("refuses a home page in place of a deep link without verifying it", async () => {
    const { ctx, verify } = makeContext(makeFinding());
    await expect(isAcceptableTarget(ctx, "https://docs.example.org/")).resolves.toBe(false);
    expect(verify).not.toHaveBeenCalled();
  });

  it("refuses a domain in vampireDomains without verifying it", async () => {
    const { ctx, verify } = makeContext(makeFinding(), "alive", ["example.net"]);
    await expect(isAcceptableTarget(ctx, "https://www.example.net/guide/start")).resolves.toBe(false);
    expect(verify).not.toHaveBeenCalled();
  });

  it("refuses an address that is not alive", async () => {
    const { ctx, verify } = makeContext(makeFinding(), "ghost");
    await expect(isAcceptableTarget(ctx, "https://docs.example.org/v2/guide/start")).resolves.toBe(false);
    expect(verify).toHaveBeenCalledOnce();
  });
});
