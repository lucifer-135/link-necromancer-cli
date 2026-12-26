/**
 * A page that could not be compared because the Wayback Machine did not
 * answer: every report says so, and the verdict stays what the other checks
 * decided.
 */

import { describe, expect, it } from "vitest";
import { checkUrls } from "../src/check/index.js";
import { ARCHIVE_UNAVAILABLE_SENTENCE } from "../src/history.js";
import type { CdxCapture } from "../src/ports/wayback.js";
import { formatMarkdown } from "../src/report/markdown.js";
import { archiveUnavailableSentence, findingNotes } from "../src/report/summary.js";
import type { Finding } from "../src/types.js";
import { fakeNet, html, redirect } from "./support/fake-net.js";

const LINK = "https://acme.dev/guide/intro";
const HOME = "https://acme.dev/";
const LINKED_AT = new Date("2020-06-01T00:00:00Z");
const TEXT = Array.from({ length: 60 }, (_, i) => `word${i}`).join(" ");
const HOME_PAGE = `<html><head><title>Home</title></head><body><article><p>${TEXT}</p></article></body></html>`;

async function check(cdx: () => Promise<CdxCapture[]>, linkedAt?: Date): Promise<Finding> {
  const net = fakeNet({ routes: { [LINK]: redirect(301, HOME), [HOME]: html(HOME_PAGE) }, cdx });
  const [finding] = await checkUrls([{ url: LINK, ...(linkedAt ? { linkedAt } : {}) }], {}, net.ports);
  return finding!;
}

const refused = async (): Promise<CdxCapture[]> => {
  throw Object.assign(new Error("connect ECONNREFUSED"), { code: "ECONNREFUSED" });
};

describe("archive unavailable", () => {
  it("is recorded in the evidence and leaves the verdict alone", async () => {
    const finding = await check(refused, LINKED_AT);
    expect(`${finding.verdict}/${finding.reasonCode}`).toBe("zombie/redirect-to-root");
    expect(finding.evidence.seance).toBeUndefined();
    expect(finding.evidence.seanceNotRun).toBe("archive-unavailable");
  });

  it("is said in the notes that the Markdown and SARIF reports use", async () => {
    const finding = await check(refused, LINKED_AT);
    expect(archiveUnavailableSentence(finding)).toBe(ARCHIVE_UNAVAILABLE_SENTENCE);
    expect(findingNotes(finding)).toContain(ARCHIVE_UNAVAILABLE_SENTENCE);
    expect(formatMarkdown([finding])).toContain(ARCHIVE_UNAVAILABLE_SENTENCE);
  });

  it("is not claimed when the archive answered without a capture", async () => {
    const finding = await check(async () => [], LINKED_AT);
    expect(finding.evidence).not.toHaveProperty("seanceNotRun");
    expect(findingNotes(finding)).not.toContain(ARCHIVE_UNAVAILABLE_SENTENCE);
  });

  it("is not claimed when no date was given, so no comparison was due", async () => {
    expect((await check(refused)).evidence).not.toHaveProperty("seanceNotRun");
  });
});
