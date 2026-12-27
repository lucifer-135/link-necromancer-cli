/**
 * package.json extractor: `homepage`, `repository`(.url), `bugs`(.url),
 * person URLs in `author`, `contributors[]` and `maintainers[]` (a `url` field
 * or a trailing `(https://…)` in a string), and every `funding` URL (string,
 * `{ url }` object, or an array of those).
 * A `git+https://` or `git+http://` value is reported without its `git+`
 * prefix, which stays outside the URL's byte range.
 *
 * A `repository` written in npm's short form, `owner/repo` or
 * `github:owner/repo`, is checked as `https://github.com/owner/repo`. The
 * byte range covers the whole text between the quotes, so a fix replaces it
 * with a full address.
 *
 * A dependency in `dependencies`, `devDependencies` or `optionalDependencies`
 * whose value is an http(s) or `git+http(s)` address is reported too, with
 * `execution: "package-install"`: `npm install` downloads it and can run its
 * scripts. The part after `#` names a git branch, tag or commit, not a section
 * of a page, so it is left out of the checked URL.
 *
 * `JSON.parse` gives no positions, so a small JSON reader records the source
 * span of every string token. Throws `SyntaxError` on invalid JSON; the caller
 * then falls back to the bare-URL regex.
 */

import { isOwnerName } from "../exec/github-owner.js";
import type { RawHit } from "./source.js";

type JsonNode =
  | { type: "string"; value: string; start: number; end: number }
  | { type: "object"; entries: Array<{ key: string; value: JsonNode }> }
  | { type: "array"; items: JsonNode[] }
  | { type: "other" };

class JsonReader {
  private i = 0;

  constructor(private readonly s: string) {}

  read(): JsonNode {
    const v = this.value();
    this.ws();
    if (this.i !== this.s.length) this.fail();
    return v;
  }

  private fail(): never {
    throw new SyntaxError(`Invalid JSON at character ${this.i}`);
  }

  private ws(): void {
    while (this.i < this.s.length && " \t\r\n".includes(this.s.charAt(this.i))) {
      this.i++;
    }
  }

  private value(): JsonNode {
    this.ws();
    const c = this.s.charAt(this.i);
    if (c === "{") return this.object();
    if (c === "[") return this.array();
    if (c === '"') return this.string();
    const m = /^(?:true|false|null|-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?)/.exec(
      this.s.slice(this.i, this.i + 64),
    );
    if (!m) this.fail();
    this.i += m[0].length;
    return { type: "other" };
  }

  private string(): { type: "string"; value: string; start: number; end: number } {
    const start = this.i;
    this.i++;
    while (this.i < this.s.length) {
      const c = this.s.charAt(this.i);
      if (c === "\\") this.i += 2;
      else if (c === '"') break;
      else if (c < " ") this.fail();
      else this.i++;
    }
    if (this.s.charAt(this.i) !== '"') this.fail();
    this.i++;
    const value: unknown = JSON.parse(this.s.slice(start, this.i));
    if (typeof value !== "string") this.fail();
    return { type: "string", value, start, end: this.i };
  }

  private object(): JsonNode {
    this.i++;
    const entries: Array<{ key: string; value: JsonNode }> = [];
    this.ws();
    if (this.s.charAt(this.i) === "}") {
      this.i++;
      return { type: "object", entries };
    }
    for (;;) {
      this.ws();
      if (this.s.charAt(this.i) !== '"') this.fail();
      const key = this.string().value;
      this.ws();
      if (this.s.charAt(this.i) !== ":") this.fail();
      this.i++;
      entries.push({ key, value: this.value() });
      this.ws();
      const c = this.s.charAt(this.i++);
      if (c === "}") return { type: "object", entries };
      if (c !== ",") this.fail();
    }
  }

  private array(): JsonNode {
    this.i++;
    const items: JsonNode[] = [];
    this.ws();
    if (this.s.charAt(this.i) === "]") {
      this.i++;
      return { type: "array", items };
    }
    for (;;) {
      items.push(this.value());
      this.ws();
      const c = this.s.charAt(this.i++);
      if (c === "]") return { type: "array", items };
      if (c !== ",") this.fail();
    }
  }
}

function field(node: JsonNode | undefined, key: string): JsonNode | undefined {
  if (node?.type !== "object") return undefined;
  // Like JSON.parse, the last duplicate key wins.
  let found: JsonNode | undefined;
  for (const e of node.entries) if (e.key === key) found = e.value;
  return found;
}

/**
 * Prefix of an npm `git+http(s)://` URL. The rest is an ordinary http(s) URL,
 * so the hit covers only that part and a fix leaves the prefix in place.
 */
const GIT_PLUS_RE = /^git\+(?=https?:\/\/)/i;

function hit(node: JsonNode | undefined, path: string, text: string): RawHit[] {
  if (node?.type !== "string") return [];
  const rawUrl = text.slice(node.start + 1, node.end - 1);
  const url = node.value.trim();
  const skip = GIT_PLUS_RE.test(rawUrl) && GIT_PLUS_RE.test(url) ? "git+".length : 0;
  return [
    {
      rawUrl: rawUrl.slice(skip),
      url: url.slice(skip),
      urlStart: node.start + 1 + skip,
      urlEnd: node.end - 1,
      nodeStart: node.start,
      nodeEnd: node.end,
      kind: "pkg-field",
      linkText: path,
    },
  ];
}

/** npm's short form of a GitHub repository: `owner/repo` or `github:owner/repo`. */
const REPOSITORY_SHORTHAND_RE = /^(?:github:)?([^/:\s]+)\/([A-Za-z0-9_.-]{1,100})$/;

function githubShorthand(value: string): string | undefined {
  const m = REPOSITORY_SHORTHAND_RE.exec(value);
  if (!m) return undefined;
  const [, owner, repo] = m;
  if (owner === undefined || repo === undefined || !isOwnerName(owner)) return undefined;
  if (repo === "." || repo === "..") return undefined;
  return `https://github.com/${owner}/${repo}`;
}

/** A repository address, or its short form checked as a GitHub address. */
function repositoryHit(node: JsonNode | undefined, path: string, text: string): RawHit[] {
  if (node?.type !== "string") return [];
  const rawUrl = text.slice(node.start + 1, node.end - 1);
  const url = rawUrl === node.value ? githubShorthand(rawUrl) : undefined;
  if (url === undefined) return hit(node, path, text);
  return [
    {
      rawUrl,
      url,
      urlStart: node.start + 1,
      urlEnd: node.end - 1,
      nodeStart: node.start,
      nodeEnd: node.end,
      kind: "pkg-field",
      linkText: path,
    },
  ];
}

/** A string field, or the `url` of an object field. */
function stringOrUrl(node: JsonNode | undefined, path: string, text: string): RawHit[] {
  if (node?.type === "string") return hit(node, path, text);
  return hit(field(node, "url"), `${path}.url`, text);
}

function repository(node: JsonNode | undefined, text: string): RawHit[] {
  if (node?.type === "string") return repositoryHit(node, "repository", text);
  return repositoryHit(field(node, "url"), "repository.url", text);
}

function personUrl(node: JsonNode | undefined, path: string, text: string): RawHit[] {
  if (node?.type !== "string") return hit(field(node, "url"), `${path}.url`, text);
  // Use the source token for offsets: JSON escapes can shorten the decoded name.
  const token = text.slice(node.start + 1, node.end - 1).trimEnd();
  if (!token.endsWith(")")) return [];
  // Match the final closing parenthesis, skipping balanced pairs inside the URL.
  let depth = 1;
  let start = token.length - 1;
  while (start > 0 && depth > 0) {
    const ch = token[--start];
    if (ch === ")") depth++;
    else if (ch === "(") depth--;
  }
  if (depth !== 0) return [];
  start++;
  const rawUrl = token.slice(start, -1);
  const url: string = JSON.parse(`"${rawUrl}"`);
  if (!/^https?:\/\/[^\s]+$/i.test(url)) return [];
  return [{
    rawUrl,
    url,
    urlStart: node.start + 1 + start,
    urlEnd: node.start + token.length,
    nodeStart: node.start,
    nodeEnd: node.end,
    kind: "pkg-field",
    linkText: path,
  }];
}

const DEPENDENCY_FIELDS = ["dependencies", "devDependencies", "optionalDependencies"] as const;

/** A dependency installed from an address in place of a version range. */
const URL_DEPENDENCY_RE = /^(?:git\+)?https?:\/\//i;

function urlDependencies(root: JsonNode, text: string): RawHit[] {
  const hits: RawHit[] = [];
  for (const key of DEPENDENCY_FIELDS) {
    const deps = field(root, key);
    if (deps?.type !== "object") continue;
    for (const e of deps.entries) {
      if (e.value.type !== "string" || !URL_DEPENDENCY_RE.test(e.value.value.trim())) continue;
      for (const h of hit(e.value, `${key}.${e.key}`, text)) {
        const hash = h.url.indexOf("#");
        hits.push({ ...h, url: hash === -1 ? h.url : h.url.slice(0, hash), execution: "package-install" });
      }
    }
  }
  return hits;
}

/** Extract package.json URL fields. Indices are `offset + local`. */
export function extractPackageJson(text: string, offset = 0): RawHit[] {
  const root = new JsonReader(text).read();
  const hits: RawHit[] = [
    ...hit(field(root, "homepage"), "homepage", text),
    ...repository(field(root, "repository"), text),
    ...stringOrUrl(field(root, "bugs"), "bugs", text),
    ...personUrl(field(root, "author"), "author", text),
  ];
  for (const key of ["contributors", "maintainers"] as const) {
    const people = field(root, key);
    if (people?.type === "array") {
      people.items.forEach((item, idx) => {
        hits.push(...personUrl(item, `${key}[${idx}]`, text));
      });
    }
  }
  const funding = field(root, "funding");
  if (funding?.type === "array") {
    funding.items.forEach((item, idx) => {
      hits.push(...stringOrUrl(item, `funding[${idx}]`, text));
    });
  } else {
    hits.push(...stringOrUrl(funding, "funding", text));
  }
  hits.push(...urlDependencies(root, text));
  return hits.map((h) => ({
    ...h,
    urlStart: h.urlStart + offset,
    urlEnd: h.urlEnd + offset,
    nodeStart: h.nodeStart + offset,
    nodeEnd: h.nodeEnd + offset,
  }));
}
