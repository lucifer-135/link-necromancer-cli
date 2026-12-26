import { describe, expect, it } from "vitest";
import {
  bytesAt,
  bytesEqual,
  concatBytes,
  decodeLatin1,
  decodeUtf8,
  encodeUtf8,
  lastIndexOfPair,
} from "../src/patch/bytes.js";

const bytes = (...values: number[]): Uint8Array => Uint8Array.from(values);
const ascii = (text: string): Uint8Array => encodeUtf8(text);

describe("decodeUtf8", () => {
  it("keeps a byte order mark", () => {
    const text = decodeUtf8(bytes(0xef, 0xbb, 0xbf, 0x61));
    expect(text).toHaveLength(2);
    expect(text).toBe("\uFEFFa");
  });

  it("writes U+FFFD for a byte that is not valid UTF-8", () => {
    expect(decodeUtf8(bytes(0x61, 0xff))).toBe("a\uFFFD");
  });
});

describe("encodeUtf8", () => {
  it.each(["café", "naïve résumé", "link 🔗 here", ""])("round-trips %j through decodeUtf8", (text) => {
    expect(decodeUtf8(encodeUtf8(text))).toBe(text);
  });
});

describe("decodeLatin1", () => {
  it("gives one character for each byte, also for FF", () => {
    expect(decodeLatin1(bytes(0x61, 0xe9, 0xff))).toBe("a\u00e9\u00ff");
    expect(decodeLatin1(bytes(0xff))).toHaveLength(1);
  });
});

describe("concatBytes", () => {
  it("puts the parts in order", () => {
    expect(concatBytes([ascii("ab"), ascii("c"), ascii("de")])).toEqual(ascii("abcde"));
  });

  it("gives an empty array for an empty list", () => {
    expect(concatBytes([])).toEqual(new Uint8Array(0));
  });

  it("is not changed by an empty part", () => {
    expect(concatBytes([ascii("ab"), new Uint8Array(0), ascii("c")])).toEqual(ascii("abc"));
  });
});

describe("bytesEqual", () => {
  it("is true for the same bytes", () => {
    expect(bytesEqual(ascii("abc"), ascii("abc"))).toBe(true);
    expect(bytesEqual(new Uint8Array(0), new Uint8Array(0))).toBe(true);
  });

  it("compares the length", () => {
    expect(bytesEqual(ascii("ab"), ascii("abc"))).toBe(false);
    expect(bytesEqual(ascii("abc"), ascii("ab"))).toBe(false);
  });

  it("compares every byte", () => {
    expect(bytesEqual(ascii("abc"), ascii("xbc"))).toBe(false);
    expect(bytesEqual(ascii("abc"), ascii("axc"))).toBe(false);
    expect(bytesEqual(ascii("abc"), ascii("abx"))).toBe(false);
  });
});

describe("bytesAt", () => {
  const buf = ascii("hello world");

  it("finds the bytes at the start, in the middle and at the end", () => {
    expect(bytesAt(buf, 0, ascii("hello"))).toBe(true);
    expect(bytesAt(buf, 4, ascii("o w"))).toBe(true);
    expect(bytesAt(buf, 6, ascii("world"))).toBe(true);
  });

  it("is false when the bytes differ", () => {
    expect(bytesAt(buf, 1, ascii("hello"))).toBe(false);
  });

  it("is false for a negative position", () => {
    expect(bytesAt(buf, -1, ascii("h"))).toBe(false);
  });

  it("is false for bytes that would go past the end", () => {
    expect(bytesAt(buf, 7, ascii("world"))).toBe(false);
    expect(bytesAt(buf, 11, ascii("d"))).toBe(false);
  });
});

describe("lastIndexOfPair", () => {
  const buf = ascii("ab](x](y");
  const close = "]".charCodeAt(0);
  const open = "(".charCodeAt(0);

  it.each([
    [100, 5],
    [5, 5],
    [4, 2],
    [2, 2],
    [1, -1],
  ])("from %i gives %i", (from, expected) => {
    expect(lastIndexOfPair(buf, close, open, from)).toBe(expected);
  });

  it("gives -1 for an array that has only one byte", () => {
    expect(lastIndexOfPair(ascii("]"), close, open, 0)).toBe(-1);
    expect(lastIndexOfPair(ascii("]"), close, open, 100)).toBe(-1);
  });
});
