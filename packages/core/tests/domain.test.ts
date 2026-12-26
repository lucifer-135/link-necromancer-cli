import { describe, expect, it } from "vitest";
import { bareHostname, registrableDomainOf, urlRegistrableDomain } from "../src/domain.js";

describe("bareHostname", () => {
  it.each([
    ["Docs.Example.ORG", "docs.example.org"],
    ["example.org.", "example.org"],
    ["[2001:DB8::1]", "2001:db8::1"],
  ])("%s -> %s", (host, expected) => {
    expect(bareHostname(host)).toBe(expected);
  });
});

describe("registrableDomainOf", () => {
  it.each([
    ["docs.example.org", "example.org", "example.org"],
    ["www.octocat.github.io", "octocat.github.io", "github.io"],
    ["github.io", undefined, "github.io"],
  ])("%s with and without private suffixes", (host, withPrivate, withoutPrivate) => {
    expect(registrableDomainOf(host, { privateSuffixes: true })).toBe(withPrivate);
    expect(registrableDomainOf(host, { privateSuffixes: false })).toBe(withoutPrivate);
  });

  it.each(["192.0.2.1", "[2001:db8::1]", "localhost", "co.uk", ""])("gives undefined for %j", (host) => {
    expect(registrableDomainOf(host, { privateSuffixes: true })).toBeUndefined();
    expect(registrableDomainOf(host, { privateSuffixes: false })).toBeUndefined();
  });
});

describe("urlRegistrableDomain", () => {
  it.each([
    ["https://docs.example.org/a", "example.org"],
    ["https://[2001:db8::1]:8080/", "2001:db8::1"],
  ])("%s -> %s", (url, expected) => {
    expect(urlRegistrableDomain(url)).toBe(expected);
  });

  it.each(["ftp://example.org/a", "mailto:me@example.org", "not an address"])("gives null for %j", (url) => {
    expect(urlRegistrableDomain(url)).toBeNull();
  });
});
