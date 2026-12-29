/**
 * Tests for src/extract/ — extractUrls and the per-file-type handlers.
 *
 * Every test also checks the core byte-range invariant: the bytes of the
 * input Buffer at `byteRange` decode to exactly `rawUrl`.
 */

import { describe, it, expect } from "vitest";
import { extractUrls, extractUrlsWithSkipped, toPosixPath } from "../src/extract/index.js";
import { makeMockBlameProvider } from "../src/ports/mocks/blame.js";
import type { BlameProvider } from "../src/ports/blame.js";
import type { Occurrence } from "../src/types.js";
import type { NecroConfig } from "../src/config.js";
import { isDocumentOccurrence } from "../src/check/service-origin.js";
import { normalizeUrl } from "../src/normalize/index.js";
import { hasTemplateText } from "../src/extract/template.js";
import * as fc from "fast-check";

const noBlame = makeMockBlameProvider(null);
const cfg: NecroConfig = {};

function bytesAt(buf: Buffer, r: { start: number; end: number }): string {
  return buf.subarray(r.start, r.end).toString("utf8");
}

function assertRanges(buf: Buffer, occs: Occurrence[]): void {
  for (const o of occs) {
    expect(bytesAt(buf, o.byteRange)).toBe(o.rawUrl);
    expect(o.nodeRange.start).toBeLessThanOrEqual(o.byteRange.start);
    expect(o.nodeRange.end).toBeGreaterThanOrEqual(o.byteRange.end);
  }
}

async function md(
  text: string,
  file = "docs/readme.md",
): Promise<{ buf: Buffer; occs: Occurrence[] }> {
  const buf = Buffer.from(text, "utf8");
  const occs = await extractUrls(buf, file, noBlame, cfg);
  assertRanges(buf, occs);
  return { buf, occs };
}

describe("markdown extraction", () => {
  it("extracts an inline link with byteRange, nodeRange, kind and linkText", async () => {
    const text = "See [the docs](https://example.org/docs) now.\n";
    const { buf, occs } = await md(text);
    expect(occs).toHaveLength(1);
    const o = occs[0];
    expect(o.kind).toBe("inline-link");
    expect(o.rawUrl).toBe("https://example.org/docs");
    expect(o.url).toBe("https://example.org/docs");
    expect(o.canonicalUrl).toBe("https://example.org/docs");
    expect(o.fragment).toBeUndefined();
    expect(o.linkText).toBe("the docs");
    expect(o.file).toBe("docs/readme.md");
    expect(o.line).toBe(1);
    expect(o.col).toBe(16);
    expect(bytesAt(buf, o.nodeRange)).toBe("[the docs](https://example.org/docs)");
    expect(o.openTagEnd).toBeUndefined();
    expect(o.linkedAt).toBeUndefined();
  });

  it("extracts images, autolinks, GFM literal URLs and reference definitions", async () => {
    const text = [
      "![logo](https://img.example.org/logo.png)",
      "",
      "Auto <https://auto.example.org/a> and bare https://lit.example.org/b here.",
      "",
      "Use [ref link][r].",
      "",
      '[r]: https://ref.example.org/c "Title"',
      "",
    ].join("\n");
    const { buf, occs } = await md(text);
    const byKind = Object.fromEntries(occs.map((o) => [o.rawUrl, o]));

    const img = byKind["https://img.example.org/logo.png"];
    expect(img.kind).toBe("image");
    expect(img.linkText).toBe("logo");
    expect(bytesAt(buf, img.nodeRange)).toBe("![logo](https://img.example.org/logo.png)");

    const auto = byKind["https://auto.example.org/a"];
    expect(auto.kind).toBe("autolink");
    expect(bytesAt(buf, auto.nodeRange)).toBe("<https://auto.example.org/a>");
    expect(auto.line).toBe(3);

    const lit = byKind["https://lit.example.org/b"];
    expect(lit.kind).toBe("autolink");
    expect(bytesAt(buf, lit.nodeRange)).toBe("https://lit.example.org/b");

    const def = byKind["https://ref.example.org/c"];
    expect(def.kind).toBe("inline-link");
    expect(def.linkText).toBe("r");
    expect(def.line).toBe(7);
    expect(bytesAt(buf, def.nodeRange)).toBe('[r]: https://ref.example.org/c "Title"');
    expect(occs).toHaveLength(4);
  });

  it("ignores URLs in fenced code blocks, indented code and inline code", async () => {
    const text = [
      "Text `https://inline-code.example.org/x` text.",
      "",
      "```",
      "https://fenced.example.org/y [a](https://fenced.example.org/z)",
      "```",
      "",
      "    https://indented.example.org/w",
      "",
      "~~~md",
      "<https://tilde.example.org/v>",
      "~~~",
      "",
      "[real](https://real.example.org/)",
      "",
    ].join("\n");
    const { occs } = await md(text);
    expect(occs.map((o) => o.rawUrl)).toEqual(["https://real.example.org/"]);
  });

  it("keeps balanced parentheses in URLs and stops at the closing paren", async () => {
    const text =
      "[Foo](https://en.wikipedia.org/wiki/Foo_(bar)) and (see https://en.wikipedia.org/wiki/Baz_(qux)).\n";
    const { occs } = await md(text);
    expect(occs.map((o) => o.rawUrl)).toEqual([
      "https://en.wikipedia.org/wiki/Foo_(bar)",
      "https://en.wikipedia.org/wiki/Baz_(qux)",
    ]);
  });

  it("records rawUrl as written for backslash escapes and HTML entities", async () => {
    const text =
      "[a](https://example.org/a\\_b?x=1&amp;y=2) [b](<https://example.org/with space>)\n";
    const { occs } = await md(text);
    expect(occs).toHaveLength(2);
    expect(occs[0].rawUrl).toBe("https://example.org/a\\_b?x=1&amp;y=2");
    expect(occs[0].url).toBe("https://example.org/a_b?x=1&y=2");
    expect(occs[1].rawUrl).toBe("https://example.org/with space");
    expect(occs[1].url).toBe("https://example.org/with space");
    expect(occs[1].canonicalUrl).toBe("https://example.org/with%20space");
  });

  it("keeps %25 escapes so the URL is checked at the address as written", async () => {
    const text =
      "[pct](https://en.wikipedia.org/wiki/100%25) and [twice](https://example.org/a%2520b)\n";
    const { occs } = await md(text);
    expect(occs).toHaveLength(2);
    expect(occs[0].url).toBe("https://en.wikipedia.org/wiki/100%25");
    expect(occs[0].canonicalUrl).toBe("https://en.wikipedia.org/wiki/100%25");
    expect(occs[1].url).toBe("https://example.org/a%2520b");
    expect(occs[1].canonicalUrl).toBe("https://example.org/a%2520b");
  });

  it("keeps percent escapes in bare URLs and HTML attributes", async () => {
    const html = '<a href="https://example.org/a%2520b">x</a>';
    const h = await extractUrls(Buffer.from(html), "i.html", noBlame, cfg);
    expect(h[0].canonicalUrl).toBe("https://example.org/a%2520b");
    const t = await extractUrls(
      Buffer.from("see https://en.wikipedia.org/wiki/100%25\n"),
      "notes.txt",
      noBlame,
      cfg,
    );
    expect(t[0].url).toBe("https://en.wikipedia.org/wiki/100%25");
    expect(t[0].canonicalUrl).toBe("https://en.wikipedia.org/wiki/100%25");
  });

  it("property: canonicalUrl equals normalizeUrl of the URL as written", async () => {
    // Entity references are decoded by Markdown, so the written text would not be the URL.
    const entity = /&(?:#[0-9]+|#[xX][0-9a-fA-F]+|[A-Za-z][A-Za-z0-9]*);/;
    // Addresses with template text are not extracted at all.
    const urls = fc
      .webUrl({ withQueryParameters: true, withFragments: true })
      .filter((u) => !entity.test(u) && !hasTemplateText(u));
    await fc.assert(
      fc.asyncProperty(urls, async (url) => {
        let expected: string;
        try {
          expected = normalizeUrl(url);
        } catch {
          fc.pre(false);
          return;
        }
        const { occs } = await md(`See [link](<${url}>) here.\n`);
        expect(occs).toHaveLength(1);
        expect(occs[0].rawUrl).toBe(url);
        expect(occs[0].canonicalUrl).toBe(expected);
      }),
      { numRuns: 200 },
    );
  });

  it("handles several links on one line with correct columns", async () => {
    const text =
      "[a](https://a.example.org/1) [b](https://b.example.org/2) <https://c.example.org/3>\n";
    const { occs } = await md(text);
    expect(occs.map((o) => [o.rawUrl, o.line, o.col])).toEqual([
      ["https://a.example.org/1", 1, 5],
      ["https://b.example.org/2", 1, 34],
      ["https://c.example.org/3", 1, 60],
    ]);
  });

  it("handles a nested image inside a link", async () => {
    const text = "[![badge](https://img.example.org/b.svg)](https://ci.example.org/build)\n";
    const { buf, occs } = await md(text);
    expect(occs.map((o) => o.kind)).toEqual(["image", "inline-link"]);
    expect(occs[1].rawUrl).toBe("https://ci.example.org/build");
    expect(occs[1].linkText).toBe("badge");
    expect(bytesAt(buf, occs[1].nodeRange)).toBe(text.trimEnd());
    expect(occs[0].rawUrl).toBe("https://img.example.org/b.svg");
  });

  it("preserves byte offsets with a UTF-8 BOM, CRLF and non-ASCII text", async () => {
    const text =
      "\uFEFF# Ünïcødé 標題\r\n\r\nLíne [日本語のリンク](https://例え.jp/パス?q=ü) and [😀](https://emoji.example.org/x)\r\n";
    const buf = Buffer.from(text, "utf8");
    expect(buf.subarray(0, 3)).toEqual(Buffer.from([0xef, 0xbb, 0xbf]));
    const occs = await extractUrls(buf, "a.md", noBlame, cfg);
    assertRanges(buf, occs);
    expect(occs).toHaveLength(2);
    expect(occs[0].rawUrl).toBe("https://例え.jp/パス?q=ü");
    expect(occs[0].linkText).toBe("日本語のリンク");
    expect(occs[0].line).toBe(3);
    expect(occs[0].col).toBe(16);
    expect(occs[0].canonicalUrl.startsWith("https://xn--")).toBe(true);
    expect(occs[1].linkText).toBe("😀");
    expect(occs[1].line).toBe(3);
  });

  it("does not count the BOM as a column on line 1", async () => {
    const { occs } = await md("\uFEFF<https://a.example.org/>\n");
    expect(occs[0].col).toBe(2);
  });

  it("extracts fragments separately from the canonical URL", async () => {
    const { occs } = await md("[x](https://Example.ORG:443/page#Section-2)\n");
    expect(occs[0].canonicalUrl).toBe("https://example.org/page");
    expect(occs[0].fragment).toBe("Section-2");
  });

  it("extracts href and src from raw HTML inside Markdown as HTML kinds", async () => {
    const text = '<p align="center">\n  <a href="https://html.example.org/a">Home</a>\n</p>\n';
    const { buf, occs } = await md(text);
    expect(occs).toHaveLength(1);
    expect(occs[0].kind).toBe("html-href");
    expect(occs[0].linkText).toBe("Home");
    expect(bytesAt(buf, occs[0].nodeRange)).toBe('<a href="https://html.example.org/a">Home</a>');
  });

  it.each([
    ["See <a href=https://html.example.org/a>the page</a> now.", "https://html.example.org/a", "html-href"],
    ["<a href=https://html.example.org/a>the page</a>", "https://html.example.org/a", "html-href"],
    ["See <a\nhref= https://html.example.org/a>the page</a> now.", "https://html.example.org/a", "html-href"],
    ['See <a title="x > y" href=https://html.example.org/a>the page</a> now.', "https://html.example.org/a", "html-href"],
    ["See <img src=https://html.example.org/a.png> now.", "https://html.example.org/a.png", "html-src"],
    ["See <img src=https://html.example.org/a.png alt=Logo> now.", "https://html.example.org/a.png", "html-src"],
  ])("reads the attribute without quotes in %j", async (text, url, kind) => {
    const { occs } = await md(text);
    expect(occs.map((o) => [o.rawUrl, o.kind])).toEqual([[url, kind]]);
  });

  it("reads each address once in a tag with two attributes without quotes", async () => {
    const { occs } = await md(
      "<a href=https://html.example.org/a title=https://html.example.org/b>https://html.example.org/c</a>",
    );
    expect(occs.map((o) => [o.rawUrl, o.kind])).toEqual([
      ["https://html.example.org/a", "html-href"],
      ["https://html.example.org/b", "bare-url"],
      ["https://html.example.org/c", "bare-url"],
    ]);
  });

  it("does not report a connection hint without quotes", async () => {
    const { occs } = await md("See <link rel=preconnect href=https://html.example.org> now.");
    expect(occs).toEqual([]);
  });

  // GitHub shows these as text with a link that includes the `>`, because they are not HTML tags.
  it.each([
    ["See https://html.example.org/a>b now.", "https://html.example.org/a>b"],
    ["See \\<a href=https://html.example.org/a>the page now.", "https://html.example.org/a>the"],
    ["See <a, href=https://html.example.org/a>the page now.", "https://html.example.org/a>the"],
    ["See <a href=https://html.example.org/a?x=1>the page</a> now.", "https://html.example.org/a?x=1>the"],
  ])("reads the address outside a tag in %j as a plain address", async (text, url) => {
    const { occs } = await md(text);
    expect(occs.map((o) => [o.rawUrl, o.kind])).toEqual([[url, "autolink"]]);
  });

  it("falls back to bare-url for URLs Markdown does not link", async () => {
    const text = "<!-- moved to https://comment.example.org/x -->\n";
    const { occs } = await md(text);
    expect(occs).toHaveLength(1);
    expect(occs[0].kind).toBe("bare-url");
    expect(occs[0].rawUrl).toBe("https://comment.example.org/x");
  });

  it("does not report relative links or bare anchors", async () => {
    const { occs } = await md("[a](./other.md) [b](#top) [c](/abs/path)\n");
    expect(occs).toEqual([]);
  });

  it("parses MDX files including JSX attribute URLs", async () => {
    const text =
      'import X from "./x.js"\n\n# Title\n\n<Card href="https://mdx.example.org/card" />\n\n[link](https://mdx.example.org/link)\n';
    const { occs } = await md(text, "docs/page.mdx");
    expect(occs.map((o) => [o.rawUrl, o.kind])).toEqual([
      ["https://mdx.example.org/card", "bare-url"],
      ["https://mdx.example.org/link", "inline-link"],
    ]);
  });
});

describe("html extraction: srcset", () => {
  const S = "https://example.org/s.png";
  const L = "https://example.org/l.png";
  const table: [string, string, string[]][] = [
    ["pixel densities", `<img srcset="${S} 1x, ${L} 2x">`, [S, L]],
    ["widths on <source>", `<picture><source srcset='${S} 320w,${L} 640w'></picture>`, [S, L]],
    ["no size", `<img srcset="${S}, ${L}">`, [S, L]],
    ["an unquoted value", `<img srcset=${S}>`, [S]],
    ["line breaks and stray commas", `<img srcset="\n  ${S} 1x,\n\t, ${L} 2x,\n">`, [S, L]],
    ["a comma inside an address", `<img srcset="https://example.org/w_1,h_2/a.png 1x, ${L} 2x">`, ["https://example.org/w_1,h_2/a.png", L]],
    ["a comma without a space, which HTML reads as one address", `<img srcset="${S},${L} 2x">`, [`${S},${L}`]],
    ["a comma inside parentheses", `<img srcset="${S} f(1,2) 1x, ${L} 2x">`, [S, L]],
    ["&amp; in an address", `<img srcset="${S}?a=1&amp;b=2 1x, ${L} 2x">`, [`${S}?a=1&amp;b=2`, L]],
    ["data: addresses", `<img srcset="data:image/png;base64,AA== 1x, ${S} 2x, DATA:image/gif;base64,BB==, ${L} 3x">`, [S, L]],
    ["a separator written as a character reference", `<img srcset="${S}&#32;1x&#44;&#32;${L}&#32;2x">`, []],
    ["other elements", `<video srcset="${S} 1x"></video>`, []],
    ["an empty list", '<img srcset=" , ">', []],
  ];

  it.each(table)("reads %s", async (_name, element, expected) => {
    const buf = Buffer.from(`<p>你好</p>${element}`);
    const occs = await extractUrls(buf, "page.html", noBlame, cfg);
    assertRanges(buf, occs);
    expect(occs.map((o) => o.rawUrl)).toEqual(expected);
    expect(occs.map((o) => o.url)).toEqual(expected.map((u) => u.replace("&amp;", "&")));
    expect(occs.every((o) => o.kind === "html-src")).toBe(true);
  });

  it("keeps src and the alt text of the same element", async () => {
    const buf = Buffer.from(`<img alt="Logo" src="https://example.org/a.png" srcset="${S} 1x, ${L} 2x">`);
    const occs = await extractUrls(buf, "page.htm", noBlame, cfg);
    assertRanges(buf, occs);
    expect(occs.map((o) => [o.rawUrl, o.linkText])).toEqual([
      ["https://example.org/a.png", "Logo"],
      [S, "Logo"],
      [L, "Logo"],
    ]);
  });

  it.each([
    `<img src="https://example.org/a.png" srcset="${S} 1x, ${L} 2x">\n`,
    `Text <img src="https://example.org/a.png" srcset="${S} 1x, ${L} 2x"> inline.\n`,
  ])("finds each address once in Markdown: %s", async (text) => {
    const { occs } = await md(text);
    expect(occs.map((o) => o.rawUrl)).toEqual(["https://example.org/a.png", S, L]);
  });
});

describe("html extraction", () => {
  it.each([
    ["iframe", "src"],
    ["track", "src"],
    ["input", "src"],
    ["image", "href"],
    ["video", "src"],
    ["video", "poster"],
    ["audio", "src"],
    ["embed", "src"],
    ["object", "data"],
    ["area", "href"],
  ])("extracts the URL bytes for <%s %s>", async (tag, attr) => {
    const url = "https://example.org/café?x=1&amp;y=2";
    const type = tag === "input" ? ' type="ImAgE"' : "";
    const element = `<${tag} ${attr} = '${url}'${type}></${tag}>`;
    const buf = Buffer.from(`<p>你好</p>${tag === "image" ? `<svg>${element}</svg>` : element}`);
    const occs = await extractUrls(buf, "page.html", noBlame, cfg);
    expect(occs).toHaveLength(1);
    assertRanges(buf, occs);
    expect(occs[0].rawUrl).toBe(url);
    expect(occs[0].url).toBe("https://example.org/café?x=1&y=2");
    expect(occs[0].kind).toBe(tag === "area" ? "html-href" : "html-src");
    expect(isDocumentOccurrence(occs[0])).toBe(tag === "area");
    expect(occs[0].execution).toBeUndefined();
  });

  it("ignores non-image inputs and namespaced SVG attributes", async () => {
    const buf = Buffer.from(
      '<input type="text" src="https://example.org/text">' +
        '<input src="https://example.org/default">' +
        '<math><image href="https://example.org/math"/></math>' +
        '<svg><image xlink:href="https://example.org/legacy"/></svg>',
    );
    expect(await extractUrls(buf, "page.htm", noBlame, cfg)).toEqual([]);
  });

  it("counts each embedded media URL once in Markdown", async () => {
    const { occs } = await md(
      '<video><track src="https://example.org/subs.vtt"></video>\n' +
        '<input type="image" src="https://example.org/button.png">\n' +
        '<svg><image href="https://example.org/picture.png"/></svg>\n',
    );
    expect(occs.map((o) => o.rawUrl)).toEqual([
      "https://example.org/subs.vtt",
      "https://example.org/button.png",
      "https://example.org/picture.png",
    ]);
  });

  it("keeps both video URLs in source order", async () => {
    const buf = Buffer.from(
      '<video poster="https://example.org/cover.jpg" src=https://example.org/movie.mp4></video>',
    );
    const occs = await extractUrls(buf, "page.htm", noBlame, cfg);
    assertRanges(buf, occs);
    expect(occs.map((o) => o.rawUrl)).toEqual([
      "https://example.org/cover.jpg",
      "https://example.org/movie.mp4",
    ]);
  });

  const html = [
    "<!DOCTYPE html>",
    "<html><head>",
    '  <link rel="stylesheet" href="https://cdn.example.org/s.css">',
    "  <script src='https://cdn.example.org/app.js'></script>",
    "</head><body>",
    '  <A HREF="https://example.org/?a=1&amp;b=2" class="x">Read <b>more</b></A>',
    '  <img alt="Logo" src=https://img.example.org/logo.png>',
    '  <video><source src="https://media.example.org/v.mp4"></video>',
    '  <a href="mailto:someone@example.org">mail</a>',
    '  <a href="/relative">rel</a>',
    "</body></html>",
    "",
  ].join("\n");

  it("extracts href/src on a, img, link, script and source with exact ranges", async () => {
    const buf = Buffer.from(html, "utf8");
    const occs = await extractUrls(buf, "site/index.html", noBlame, cfg);
    assertRanges(buf, occs);
    expect(occs.map((o) => [o.rawUrl, o.kind])).toEqual([
      ["https://cdn.example.org/s.css", "html-href"],
      ["https://cdn.example.org/app.js", "html-src"],
      ["https://example.org/?a=1&amp;b=2", "html-href"],
      ["https://img.example.org/logo.png", "html-src"],
      ["https://media.example.org/v.mp4", "html-src"],
    ]);
  });

  it("records nodeRange over the full <a> element and openTagEnd at its '>'", async () => {
    const buf = Buffer.from(html, "utf8");
    const occs = await extractUrls(buf, "site/index.html", noBlame, cfg);
    const a = occs[2];
    expect(a.url).toBe("https://example.org/?a=1&b=2");
    expect(a.linkText).toBe("Read more");
    expect(a.line).toBe(6);
    expect(bytesAt(buf, a.nodeRange)).toBe(
      '<A HREF="https://example.org/?a=1&amp;b=2" class="x">Read <b>more</b></A>',
    );
    expect(a.openTagEnd).toBeDefined();
    expect(buf[a.openTagEnd as number]).toBe(">".charCodeAt(0));
    expect(buf.subarray(a.nodeRange.start, (a.openTagEnd as number) + 1).toString()).toBe(
      '<A HREF="https://example.org/?a=1&amp;b=2" class="x">',
    );

    const img = occs[3];
    expect(img.linkText).toBe("Logo");
    expect(img.openTagEnd).toBeUndefined();
    const link = occs[0];
    expect(link.openTagEnd).toBeUndefined();
  });

  it("keeps byte offsets correct for HTML with BOM, CRLF and multi-byte text", async () => {
    const text =
      '\uFEFF<p>Grüße — 你好</p>\r\n<p><a href="https://example.org/ß">Straße</a></p>\r\n';
    const buf = Buffer.from(text, "utf8");
    const occs = await extractUrls(buf, "x.htm", noBlame, cfg);
    assertRanges(buf, occs);
    expect(occs).toHaveLength(1);
    expect(occs[0].line).toBe(2);
    expect(occs[0].col).toBe(13);
    expect(buf[occs[0].openTagEnd as number]).toBe(0x3e);
    expect(bytesAt(buf, occs[0].nodeRange)).toBe('<a href="https://example.org/ß">Straße</a>');
  });
});

describe("package.json extraction", () => {
  it("extracts homepage, repository.url, bugs.url and every funding form", async () => {
    const pkg = `{
  "name": "demo",
  "description": "see https://not-a-field.example.org",
  "homepage": "https:\\/\\/home.example.org",
  "repository": { "type": "git", "url": "https://github.com/o/r" },
  "bugs": { "url": "https://github.com/o/r/issues" },
  "funding": [
    "https://fund.example.org/a",
    { "type": "x", "url": "https://fund.example.org/b" }
  ]
}
`;
    const buf = Buffer.from(pkg, "utf8");
    const occs = await extractUrls(buf, "package.json", noBlame, cfg);
    assertRanges(buf, occs);
    expect(occs.map((o) => [o.linkText, o.rawUrl, o.url])).toEqual([
      ["homepage", "https:\\/\\/home.example.org", "https://home.example.org"],
      ["repository.url", "https://github.com/o/r", "https://github.com/o/r"],
      ["bugs.url", "https://github.com/o/r/issues", "https://github.com/o/r/issues"],
      ["funding[0]", "https://fund.example.org/a", "https://fund.example.org/a"],
      ["funding[1].url", "https://fund.example.org/b", "https://fund.example.org/b"],
    ]);
    for (const o of occs) {
      expect(o.kind).toBe("pkg-field");
      expect(bytesAt(buf, o.nodeRange)).toBe(`"${o.rawUrl}"`);
    }
  });

  it("extracts person URLs from object and string entries", async () => {
    const pkg = `{
  "author": { "name": "Alice", "url": "https://alice.example.org" },
  "contributors": [
    "Bob <bob@example.org> (https://bob.example.org)",
    { "name": "Carol" },
    { "name": "Dave", "url": "https://dave.example.org" }
  ],
  "maintainers": [
    { "name": "Eve", "url": "https://eve.example.org" },
    "Zoë (http://example.org/zoe)",
    "Ada <ada@example.org>",
    "Pat (https://example.org/pat) extra"
  ]
}
`;
    const buf = Buffer.from(pkg, "utf8");
    const occs = await extractUrls(buf, "package.json", noBlame, cfg);
    assertRanges(buf, occs);
    expect(occs.map((o) => [o.linkText, o.rawUrl, o.url])).toEqual([
      ["author.url", "https://alice.example.org", "https://alice.example.org"],
      ["contributors[0]", "https://bob.example.org", "https://bob.example.org"],
      ["contributors[2].url", "https://dave.example.org", "https://dave.example.org"],
      ["maintainers[0].url", "https://eve.example.org", "https://eve.example.org"],
      ["maintainers[1]", "http://example.org/zoe", "http://example.org/zoe"],
    ]);
    for (const o of occs) {
      expect(o.kind).toBe("pkg-field");
      const token = bytesAt(buf, o.nodeRange);
      if (o.linkText.endsWith(".url")) expect(token).toBe(`"${o.rawUrl}"`);
      else expect(token).toContain(`(${o.rawUrl})"`);
    }
  });

  it("extracts a string author and skips non-array contributors or maintainers", async () => {
    const pkg = `{
  "author": "Alice <alice@example.org> (https://alice.example.org)",
  "contributors": { "name": "Bob", "url": "https://bob.example.org" },
  "maintainers": "Carol (https://carol.example.org)"
}
`;
    const buf = Buffer.from(pkg, "utf8");
    const occs = await extractUrls(buf, "package.json", noBlame, cfg);
    assertRanges(buf, occs);
    expect(occs.map((o) => [o.linkText, o.rawUrl])).toEqual([["author", "https://alice.example.org"]]);
  });

  it("uses source positions for escaped person names and URLs", async () => {
    const buf = Buffer.from(String.raw`{"author":"A\u0064a (https:\/\/example.org\/ada)"}`);
    const occs = await extractUrls(buf, "package.json", noBlame, cfg);
    assertRanges(buf, occs);
    expect(occs.map((o) => [o.rawUrl, o.url])).toEqual([
      [String.raw`https:\/\/example.org\/ada`, "https://example.org/ada"],
    ]);
  });

  it("keeps balanced parentheses inside person URLs and excludes the outer pair", async () => {
    const buf = Buffer.from(String.raw`{
      "author": "Zoë (editor) (https://example.org/Tool_(JS))",
      "contributors": ["Ada (https:\/\/example.org\/docs(a(b))?lang=en)"],
      "maintainers": ["Sam (https://example.org/one) (https://example.org/two(x))  "]
    }`);
    const occs = await extractUrls(buf, "package.json", noBlame, cfg);
    assertRanges(buf, occs);
    expect(occs.map((o) => [o.linkText, o.rawUrl, o.url])).toEqual([
      ["author", "https://example.org/Tool_(JS)", "https://example.org/Tool_(JS)"],
      [
        "contributors[0]",
        String.raw`https:\/\/example.org\/docs(a(b))?lang=en`,
        "https://example.org/docs(a(b))?lang=en",
      ],
      ["maintainers[0]", "https://example.org/two(x)", "https://example.org/two(x)"],
    ]);
  });

  it("skips incomplete or non-final parenthesized person URLs", async () => {
    const buf = Buffer.from(JSON.stringify({
      contributors: [
        "Ada (https://example.org/Tool_(JS)",
        "Bob (https://example.org/Tool_(JS)))",
        "Pat (https://example.org/Tool_(JS)) extra",
        "Jo (https://example.org/Tool_(JS) with spaces)",
      ],
    }));
    expect(await extractUrls(buf, "package.json", noBlame, cfg)).toEqual([]);
  });

  it("accepts funding as a single string or a single object", async () => {
    const a = await extractUrls(
      Buffer.from('{"funding": "https://f.example.org/s"}'),
      "pkgs/x/package.json",
      noBlame,
      cfg,
    );
    expect(a.map((o) => o.rawUrl)).toEqual(["https://f.example.org/s"]);
    const b = await extractUrls(
      Buffer.from('{"funding": {"url": "https://f.example.org/o"}}'),
      "package.json",
      noBlame,
      cfg,
    );
    expect(b.map((o) => [o.linkText, o.rawUrl])).toEqual([
      ["funding.url", "https://f.example.org/o"],
    ]);
  });

  it.each([
    ["owner/repo", "repository", "https://github.com/octocat/this-repo-is-gone", '"octocat/this-repo-is-gone"'],
    ["github:owner/repo", "repository", "https://github.com/octocat/this-repo-is-gone", '"github:octocat/this-repo-is-gone"'],
    ["owner/repo as url", "repository.url", "https://github.com/octocat/hello.world", '{ "type": "git", "url": "octocat/hello.world" }'],
    ["github:owner/repo as url", "repository.url", "https://github.com/octocat/repo_1", '{ "url": "github:octocat/repo_1" }'],
  ])("checks the short form %s of repository as a GitHub address", async (_name, linkText, url, value) => {
    const buf = Buffer.from(`{\n  "name": "demo",\n  "repository": ${value}\n}\n`, "utf8");
    const res = await extractUrlsWithSkipped(buf, "package.json", noBlame, cfg);
    assertRanges(buf, res.occurrences);
    expect(res.skipped).toEqual([]);
    expect(res.occurrences.map((o) => [o.linkText, o.url, o.canonicalUrl, o.kind])).toEqual([
      [linkText, url, url, "pkg-field"],
    ]);
    const raw = /"((?:github:)?octocat\/[^"]+)"/.exec(value)![1];
    expect(res.occurrences[0]!.rawUrl).toBe(raw);
  });

  it.each([
    ["gist:11081aaa281", ["gist:11081aaa281"]],
    ["gitlab:owner/repo", ["gitlab:owner/repo"]],
    ["bitbucket:owner/repo", ["bitbucket:owner/repo"]],
    ["git+ssh://git@github.com/owner/repo.git", ["git+ssh://git@github.com/owner/repo.git"]],
    ["owner/repo/extra", []],
    ["features/repo", []],
    ["just-a-name", []],
  ])("leaves the repository value %s as it is", async (value, expected) => {
    const pkg = `{ "repository": "${value}" }\n`;
    const buf = Buffer.from(pkg, "utf8");
    const res = await extractUrlsWithSkipped(buf, "package.json", noBlame, cfg);
    const urls = [...res.occurrences, ...res.skipped.flatMap((f) => f.occurrences)].map((o) => o.url);
    expect(urls).toEqual(expected);
  });

  it("does not read the short form in homepage, bugs or funding", async () => {
    const pkg = `{
  "homepage": "octocat/site",
  "bugs": "octocat/issues",
  "funding": "github:octocat/fund"
}
`;
    const buf = Buffer.from(pkg, "utf8");
    const res = await extractUrlsWithSkipped(buf, "package.json", noBlame, cfg);
    expect(res.occurrences.some((o) => o.url.startsWith("https://github.com/"))).toBe(false);
  });

  it("checks the https part of a git+https repository URL", async () => {
    const pkg = `{
  "repository": { "type": "git", "url": "git+https://github.com/owner/repo.git" },
  "bugs": "git+http://bugs.example.org/x"
}
`;
    const buf = Buffer.from(pkg, "utf8");
    const res = await extractUrlsWithSkipped(buf, "package.json", noBlame, cfg);
    assertRanges(buf, res.occurrences);
    expect(res.skipped).toEqual([]);
    expect(res.occurrences.map((o) => [o.linkText, o.rawUrl, o.url, o.canonicalUrl])).toEqual([
      [
        "repository.url",
        "https://github.com/owner/repo.git",
        "https://github.com/owner/repo.git",
        "https://github.com/owner/repo.git",
      ],
      [
        "bugs",
        "http://bugs.example.org/x",
        "http://bugs.example.org/x",
        "http://bugs.example.org/x",
      ],
    ]);
    const repo = res.occurrences[0];
    expect(repo.kind).toBe("pkg-field");
    expect(bytesAt(buf, repo.nodeRange)).toBe('"git+https://github.com/owner/repo.git"');
    expect(bytesAt(buf, { start: repo.byteRange.start - 4, end: repo.byteRange.start })).toBe(
      "git+",
    );
    expect(repo.col).toBe(46);
  });

  it("still skips other git+ schemes in package.json", async () => {
    const buf = Buffer.from('{"repository": "git+ssh://git@github.com/o/r.git"}');
    const res = await extractUrlsWithSkipped(buf, "package.json", noBlame, cfg);
    expect(res.occurrences).toEqual([]);
    expect(res.skipped.map((f) => f.occurrences[0].rawUrl)).toEqual([
      "git+ssh://git@github.com/o/r.git",
    ]);
  });

  it("checks dependencies installed from an address and marks them as code that runs", async () => {
    const pkg = `{
  "name": "demo",
  "dependencies": {
    "a": "https://example.org/no-such-package.tgz",
    "b": "git+https://git.example.org/o/gone.git#v1.0.0",
    "range": "^1.2.0",
    "ws": "workspace:*",
    "local": "file:../x",
    "alias": "npm:other@1",
    "short": "github:o/r"
  },
  "devDependencies": { "c": "http://example.org/c.tgz" },
  "optionalDependencies": { "d": "git+http://git.example.org/o/d.git" },
  "peerDependencies": { "e": "https://example.org/e.tgz" }
}
`;
    const buf = Buffer.from(pkg, "utf8");
    const res = await extractUrlsWithSkipped(buf, "package.json", noBlame, cfg);
    assertRanges(buf, res.occurrences);
    expect(res.occurrences.map((o) => [o.linkText, o.rawUrl, o.url, o.fragment, o.execution])).toEqual([
      ["dependencies.a", "https://example.org/no-such-package.tgz", "https://example.org/no-such-package.tgz", undefined, "package-install"],
      ["dependencies.b", "https://git.example.org/o/gone.git#v1.0.0", "https://git.example.org/o/gone.git", undefined, "package-install"],
      ["devDependencies.c", "http://example.org/c.tgz", "http://example.org/c.tgz", undefined, "package-install"],
      ["optionalDependencies.d", "http://git.example.org/o/d.git", "http://git.example.org/o/d.git", undefined, "package-install"],
    ]);
    for (const o of res.occurrences) expect(o.kind).toBe("pkg-field");
    expect(bytesAt(buf, res.occurrences[1].nodeRange)).toBe('"git+https://git.example.org/o/gone.git#v1.0.0"');
  });

  it("falls back to the bare-url regex when package.json is not valid JSON", async () => {
    const buf = Buffer.from('{ "homepage": "https://broken.example.org", ');
    const occs = await extractUrls(buf, "package.json", noBlame, cfg);
    expect(occs.map((o) => [o.rawUrl, o.kind])).toEqual([
      ["https://broken.example.org", "bare-url"],
    ]);
  });
});

describe("AsciiDoc extraction", () => {
  it.each([
    ["https://example.com/page[Docs]", "https://example.com/page"],
    ["https://example.com/page[Read the docs]", "https://example.com/page"],
    ["link:https://example.com/page[Docs]", "https://example.com/page"],
    ["image::https://example.com/a.png[Alt text]", "https://example.com/a.png"],
    ["https://[2001:db8::1]/page[Docs]", "https://[2001:db8::1]/page"],
  ])("stops before the label in %s", async (link, url) => {
    const { occs } = await md(`See → ${link} for details.`, "guide.adoc");
    expect(occs.map((o) => [o.rawUrl, o.kind])).toEqual([[url, "bare-url"]]);
  });

  it.each(["guide.asciidoc", "GUIDE.ASCIIDOC"])("reads %s as AsciiDoc", async (file) => {
    const { occs } = await md("See https://example.com/page[the guide] for details.", file);
    expect(occs.map((o) => [o.rawUrl, o.kind])).toEqual([["https://example.com/page", "bare-url"]]);
  });

  it("ends an address at the next table cell", async () => {
    const text = [
      "|===",
      "|Site |Notes",
      "|https://example.com/a|Home page",
      "|https://example.com/b|https://example.com/c",
      "a|https://example.com/d[Docs]|x",
      "|===",
    ];
    for (const newline of ["\n", "\r\n"]) {
      const { occs } = await md(text.join(newline), "guide.adoc");
      expect(occs.map((o) => o.rawUrl)).toEqual([
        "https://example.com/a",
        "https://example.com/b",
        "https://example.com/c",
        "https://example.com/d",
      ]);
    }
  });

  it.each([
    "s|https://example.com/a|https://example.com/b|",
    "|===\n|a |b\n|===\n\ncat list.txt \\\n| sed 's|https://example.com/a|https://example.com/b|'",
  ])("still leaves out the sed command in %j", async (text) => {
    const { occs } = await md(text, "guide.adoc");
    expect(occs).toEqual([]);
  });

  it("keeps brackets in plain text URLs", async () => {
    const url = "https://example.com/page[Docs]";
    const { occs } = await md(url, "guide.txt");
    expect(occs.map((o) => o.rawUrl)).toEqual([url]);
  });
});

describe("bare-url extraction", () => {
  it("extracts URLs from other text files and trims trailing punctuation", async () => {
    const text =
      "# comment: https://a.example.org/x.\r\nurl=(https://b.example.org/wiki/Foo_(bar)), 'https://c.example.org/q?a=1';\r\nnot xhttps://d.example.org\r\n";
    const buf = Buffer.from(text, "utf8");
    const occs = await extractUrls(buf, "src/main.py", noBlame, cfg);
    assertRanges(buf, occs);
    expect(occs.map((o) => [o.rawUrl, o.line])).toEqual([
      ["https://a.example.org/x", 1],
      ["https://b.example.org/wiki/Foo_(bar)", 2],
      ["https://c.example.org/q?a=1", 2],
    ]);
    for (const o of occs) {
      expect(o.kind).toBe("bare-url");
      expect(o.nodeRange).toEqual(o.byteRange);
      expect(o.linkText).toBe("");
    }
  });

  it.each([
    ["https://example.org/fs.html。", ["https://example.org/fs.html"]],
    ["「https://example.org/path.html」を見る", ["https://example.org/path.html"]],
    [
      "https://example.org/a、https://example.org/b",
      ["https://example.org/a", "https://example.org/b"],
    ],
    ["https://example.org/a「説明」", ["https://example.org/a"]],
    ["https://example.org/a『説明』", ["https://example.org/a"]],
    ["『https://example.org/a』を読む", ["https://example.org/a"]],
    ["https://example.org/a“说明”", ["https://example.org/a"]],
    ["“https://example.org/a”后文", ["https://example.org/a"]],
    ["https://example.org/wiki/日本", ["https://example.org/wiki/日本"]],
    ["https://example.org/%E3%80%82", ["https://example.org/%E3%80%82"]],
  ] as const)("finds the plain text URLs in %s", async (text, expected) => {
    const buf = Buffer.from(text, "utf8");
    const occs = await extractUrls(buf, "notes.txt", noBlame, cfg);
    assertRanges(buf, occs);
    expect(occs.map((o) => o.rawUrl)).toEqual(expected);
  });

  it("keeps the full stop in a Markdown autolink", async () => {
    const { occs } = await md("https://example.org/fs.html。");
    expect(occs.map((o) => o.rawUrl)).toEqual(["https://example.org/fs.html。"]);
  });

  it("returns nothing for binary content", async () => {
    const buf = Buffer.concat([Buffer.from("https://bin.example.org "), Buffer.from([0, 1, 2, 3])]);
    expect(await extractUrls(buf, "img.png", noBlame, cfg)).toEqual([]);
  });
});

describe("ignoreUrls and non-http schemes", () => {
  const text =
    "[a](https://keep.example.org/) [b](https://internal.corp.example/x) [m](mailto:me@example.org) [f](ftp://files.example.org/f)\n";
  const buf = Buffer.from(text, "utf8");
  const config: NecroConfig = { ignoreUrls: ["https://*.corp.example/*"] };

  it("suppresses ignored URLs and non-http schemes from extractUrls output", async () => {
    const occs = await extractUrls(buf, "a.md", noBlame, config);
    expect(occs.map((o) => o.rawUrl)).toEqual(["https://keep.example.org/"]);
  });

  it("records them as unknown/skipped findings without any network check", async () => {
    const res = await extractUrlsWithSkipped(buf, "a.md", noBlame, config);
    expect(res.occurrences.map((o) => o.rawUrl)).toEqual(["https://keep.example.org/"]);
    expect(res.skipped.map((f) => [f.verdict, f.reasonCode, f.confidence])).toEqual([
      ["unknown", "skipped", 0],
      ["unknown", "skipped", 0],
      ["unknown", "skipped", 0],
    ]);
    const raws = res.skipped.map((f) => f.occurrences[0].rawUrl);
    expect(raws).toEqual([
      "https://internal.corp.example/x",
      "mailto:me@example.org",
      "ftp://files.example.org/f",
    ]);
    for (const f of res.skipped) {
      expect(f.fixes).toEqual([]);
      expect(f.candidates).toEqual([{ verdict: "unknown", reasonCode: "skipped", confidence: 0 }]);
      expect(f.evidence).toEqual({});
      expect(f.unverified).toBe(false);
      expect(f.reRegistrationSignal).toBe(false);
    }
  });

  it("treats regex syntax in an ignoreUrls entry as literal wildcard text", async () => {
    const occs = await extractUrls(buf, "a.md", noBlame, { ignoreUrls: ["(unclosed", "corp\\.example"] });
    expect(occs.map((o) => o.rawUrl)).toEqual(["https://keep.example.org/", "https://internal.corp.example/x"]);
  });
});

describe("blame and file paths", () => {
  it("calls blame.getLinkedAt(file, line) and fills linkedAt", async () => {
    const calls: Array<[string, number]> = [];
    const d = new Date("2020-05-01T00:00:00Z");
    const blame: BlameProvider = {
      async getLinkedAt(file: string, line: number) {
        calls.push([file, line]);
        return line === 3 ? d : null;
      },
    };
    const text = "[a](https://a.example.org/)\n\n[b](https://b.example.org/)\n";
    const occs = await extractUrls(Buffer.from(text), ".\\docs\\x.md", blame, cfg);
    expect(occs.map((o) => o.file)).toEqual(["docs/x.md", "docs/x.md"]);
    expect(occs[0].linkedAt).toBeUndefined();
    expect(occs[1].linkedAt).toEqual(d);
    expect(calls.sort()).toEqual([
      ["docs/x.md", 1],
      ["docs/x.md", 3],
    ]);
  });

  it("normalises paths to POSIX with no leading ./", () => {
    expect(toPosixPath("docs\\guide\\a.md")).toBe("docs/guide/a.md");
    expect(toPosixPath("./a/../b/c.md")).toBe("b/c.md");
    expect(toPosixPath("a.md")).toBe("a.md");
  });
});

describe("extractUrls reStructuredText", () => {
  it.each([
    ["`inline <https://inline.example.org/>`_", "https://inline.example.org/"],
    [".. _target: https://target.example.org/", "https://target.example.org/"],
    [".. image:: https://img.example.org/x.png", "https://img.example.org/x.png"],
    [".. figure:: https://fig.example.org/x.png", "https://fig.example.org/x.png"],
    ["`https://standalone.example.org/`_", "https://standalone.example.org/"],
  ])("extracts %s as a bare-url", async (text, url) => {
    const { occs } = await md(`${text}\n`, "doc.rst");
    expect(occs.map((o) => [o.rawUrl, o.kind])).toEqual([[url, "bare-url"]]);
  });
});

describe("a file that is nested too deeply for its parser", () => {
  const depth = 10_000;
  const link = "https://acme.dev/hidden";

  it.each([
    ["quotes.md", `${">".repeat(depth)} x\n\n[hidden](${link})\n`],
    ["quotes.mdx", `${">".repeat(depth)} x\n\n[hidden](${link})\n`],
    ["deep.html", `${"<b>".repeat(depth)}x${"</b>".repeat(depth)}<a href="${link}">hidden</a>\n`],
  ])("still gives the links of %s, as bare addresses", async (file, text) => {
    const { occs } = await md(text, file);
    expect(occs.map((o) => [o.canonicalUrl, o.kind])).toEqual([[link, "bare-url"]]);
  });
});

describe("an image inside a link", () => {
  it.each([
    ["an inline link", "[![build](https://ci.acme.dev/b.svg)](https://ci.acme.dev/)\n"],
    ["a reference link", "[![build](https://ci.acme.dev/b.svg)][ci]\n\n[ci]: https://ci.acme.dev/\n"],
    ["emphasis in a link", "[**![build](https://ci.acme.dev/b.svg)**](https://ci.acme.dev/)\n"],
  ])("is marked in %s", async (_name, text) => {
    const { occs } = await md(text);
    expect(occs.map((o) => [o.canonicalUrl, o.insideLink])).toEqual([
      ["https://ci.acme.dev/b.svg", true],
      ["https://ci.acme.dev/", undefined],
    ]);
  });

  it("is not marked outside a link", async () => {
    const { occs } = await md("![build](https://ci.acme.dev/b.svg)\n");
    expect(occs[0]!.insideLink).toBeUndefined();
  });
});
