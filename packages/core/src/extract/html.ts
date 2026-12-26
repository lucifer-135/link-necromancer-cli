/**
 * HTML extractor for links, embedded resources and media.
 * `srcset` holds a list of addresses; each one is a hit of its own.
 * A `<script src>` is marked `execution: 'script-src'`: the page runs it.
 * A `<link rel="preconnect">` or `rel="dns-prefetch"` names a server, not a
 * page, and is not extracted (R2.12).
 *
 * Positions come from parse5's `sourceCodeLocationInfo`, which reports the
 * span of each whole attribute (`href="..."`); the value span inside the
 * quotes is derived from that slice of the source text.
 */

import { html as parse5Html, parse, parseFragment } from "parse5";
import type { DefaultTreeAdapterTypes } from "parse5";
import type { RawHit } from "./source.js";
import { collapseWhitespace } from "./source.js";
import { isConnectionHintRel } from "./bare-url.js";

type Node = DefaultTreeAdapterTypes.Node;
type Element = DefaultTreeAdapterTypes.Element;

const URL_ATTRS = new Map<string, string[]>([
  ["a", ["href"]],
  ["area", ["href"]],
  ["link", ["href"]],
  ["img", ["src"]],
  ["image", ["href"]],
  ["input", ["src"]],
  ["track", ["src"]],
  ["script", ["src"]],
  ["source", ["src"]],
  ["iframe", ["src"]],
  ["video", ["src", "poster"]],
  ["audio", ["src"]],
  ["embed", ["src"]],
  ["object", ["data"]],
]);

function isElement(node: Node): node is Element {
  return "tagName" in node;
}

function childrenOf(node: Node): Node[] {
  const kids: Node[] = "childNodes" in node ? [...node.childNodes] : [];
  if ("content" in node && node.content && "childNodes" in node.content) {
    kids.push(...node.content.childNodes);
  }
  return kids;
}

function textContent(node: Node): string {
  if (node.nodeName === "#text" && "value" in node) return node.value;
  return childrenOf(node).map(textContent).join("");
}

function isSpace(ch: string): boolean {
  return ch === " " || ch === "\t" || ch === "\n" || ch === "\r" || ch === "\f";
}

/** Locate the value inside an attribute slice like `href = "value"`. */
function valueSpan(attrSrc: string): { start: number; end: number } | undefined {
  const eq = attrSrc.indexOf("=");
  if (eq === -1) return undefined;
  let start = eq + 1;
  while (start < attrSrc.length && isSpace(attrSrc.charAt(start))) start++;
  let end = attrSrc.length;
  const q = attrSrc.charAt(start);
  if (q === '"' || q === "'") {
    start += 1;
    if (attrSrc.charAt(end - 1) === q) end -= 1;
  }
  // Browsers strip surrounding whitespace from URL attributes.
  while (start < end && isSpace(attrSrc.charAt(start))) start++;
  while (end > start && isSpace(attrSrc.charAt(end - 1))) end--;
  return { start, end };
}

const SRCSET_TAGS: ReadonlySet<string> = new Set(["img", "source"]);

/**
 * Spans of the addresses in a `srcset` value, found the way the HTML standard
 * does it: an address runs to the next whitespace, so a comma can be part of
 * it, and only commas at its end close the entry. Otherwise the entry ends at
 * the first comma after its size that is not inside parentheses.
 */
function srcsetSpans(value: string): { start: number; end: number }[] {
  const spans: { start: number; end: number }[] = [];
  let i = 0;
  while (i < value.length) {
    if (isSpace(value.charAt(i)) || value.charAt(i) === ",") {
      i++;
      continue;
    }
    const start = i;
    while (i < value.length && !isSpace(value.charAt(i))) i++;
    let end = i;
    while (value.charAt(end - 1) === ",") end--;
    spans.push({ start, end });
    if (end < i) continue;
    let inParens = false;
    while (i < value.length && (inParens || value.charAt(i) !== ",")) {
      if (value.charAt(i) === "(") inParens = true;
      else if (value.charAt(i) === ")") inParens = false;
      i++;
    }
  }
  return spans;
}

interface AttrUrl {
  /** Span inside the attribute's source text. */
  start: number;
  end: number;
  /** The address with character references resolved. */
  url: string;
}

function srcsetUrls(attrSrc: string, value: string): AttrUrl[] {
  const span = valueSpan(attrSrc);
  if (!span) return [];
  const raw = srcsetSpans(attrSrc.slice(span.start, span.end));
  const decoded = srcsetSpans(value);
  // A separator written as a character reference splits only the decoded value.
  // The two lists then do not belong together, and no byte range is certain.
  if (raw.length !== decoded.length) return [];
  return raw
    .map((r, i) => ({
      start: span.start + r.start,
      end: span.start + r.end,
      url: value.slice(decoded[i]!.start, decoded[i]!.end),
    }))
    .filter((u) => !/^data:/i.test(u.url));
}

function attrUrls(attrName: string, attrSrc: string, value: string): AttrUrl[] {
  if (attrName === "srcset") return srcsetUrls(attrSrc, value);
  const span = valueSpan(attrSrc);
  return span && span.end > span.start ? [{ ...span, url: value.trim() }] : [];
}

/**
 * Extract URL attributes from `html`. Returned indices are `offset + local`,
 * so callers can pass a substring of a larger document.
 */
export function extractHtml(html: string, offset = 0, asFragment = false): RawHit[] {
  const root: Node = asFragment
    ? parseFragment(html, { sourceCodeLocationInfo: true })
    : parse(html, { sourceCodeLocationInfo: true });
  const hits: RawHit[] = [];

  const visit = (node: Node): void => {
    if (isElement(node)) {
      const attrs = URL_ATTRS.get(node.tagName);
      const loc = node.sourceCodeLocation;
      // <link rel="preconnect"> and rel="dns-prefetch" name a server, not a page (R2.12).
      const rel = node.tagName === "link" ? node.attrs.find((a) => a.name === "rel") : undefined;
      const hint = rel !== undefined && isConnectionHintRel(rel.value);
      for (const attr of node.attrs) {
        const isSrcset = attr.name === "srcset" && SRCSET_TAGS.has(node.tagName);
        if ((!attrs?.includes(attr.name) && !isSrcset) || hint || !loc || attr.prefix) continue;
        if (node.tagName === "image" && node.namespaceURI !== parse5Html.NS.SVG) continue;
        if (node.tagName === "input") {
          const type = node.attrs.find((a) => a.name === "type");
          if (type?.value.toLowerCase() !== "image") continue;
        }
        const attrLoc = loc.attrs?.[attr.name];
        if (!attrLoc) continue;
        const attrSrc = html.slice(attrLoc.startOffset, attrLoc.endOffset);
        for (const span of attrUrls(attr.name, attrSrc, attr.value)) {
          const urlStart = attrLoc.startOffset + span.start;
          const urlEnd = attrLoc.startOffset + span.end;
          const isAnchor = node.tagName === "a";
          const startTag = loc.startTag ?? loc;
          const nodeEnd = isAnchor ? (loc.endTag?.endOffset ?? loc.endOffset) : loc.endOffset;
          const altAttr = node.attrs.find((a) => a.name === "alt");
          const linkText = isAnchor
            ? collapseWhitespace(textContent(node))
            : node.tagName === "img" || node.tagName === "area"
              ? (altAttr?.value ?? "")
              : "";
          hits.push({
            rawUrl: html.slice(urlStart, urlEnd),
            url: span.url,
            urlStart: offset + urlStart,
            urlEnd: offset + urlEnd,
            nodeStart: offset + loc.startOffset,
            nodeEnd: offset + nodeEnd,
            openTagEnd: isAnchor || node.tagName === "area" ? offset + startTag.endOffset - 1 : undefined,
            kind: attr.name === "href" && node.tagName !== "image" ? "html-href" : "html-src",
            linkText,
            ...(node.tagName === "script" ? { execution: "script-src" as const } : {}),
          });
        }
      }
    }
    for (const child of childrenOf(node)) visit(child);
  };

  visit(root);
  return hits;
}
