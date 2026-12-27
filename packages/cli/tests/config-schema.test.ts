import { readFileSync } from "node:fs";
import { CONFIG_LIMITS, DEFAULT_NECRO_CONFIG, VERDICT_PRECEDENCE } from "@link-necromancer/core";
import { DEFAULT_EXCLUDE, DEFAULT_INCLUDE, parseConfigText } from "@link-necromancer/core/node";
import { describe, expect, it } from "vitest";

interface JsonSchemaNode {
  $schema?: string;
  $id?: string;
  title?: string;
  description?: string;
  type?: string;
  additionalProperties?: boolean;
  properties?: Record<string, JsonSchemaNode>;
  items?: JsonSchemaNode;
  maxItems?: number;
  minLength?: number;
  maxLength?: number;
  pattern?: string;
  minimum?: number;
  maximum?: number;
  enum?: readonly unknown[];
  default?: unknown;
}

const schemaUrl = new URL("../../../docs/necromancer.config.schema.json", import.meta.url);
const readmeUrl = new URL("../README.md", import.meta.url);
const rootConfigUrl = new URL("../../../necromancer.config.json", import.meta.url);

function loadSchema(): JsonSchemaNode {
  return JSON.parse(readFileSync(schemaUrl, "utf8")) as JsonSchemaNode;
}

describe("docs/necromancer.config.schema.json", () => {
  it("declares a strict top-level JSON Schema object matching every config key", () => {
    const schema = loadSchema();
    expect(schema.$schema).toBe("http://json-schema.org/draft-07/schema#");
    expect(schema.type).toBe("object");
    expect(schema.additionalProperties).toBe(false);
    expect(schema.properties).toBeDefined();

    const expectedTopLevel = [
      "$schema",
      "include",
      "exclude",
      ...Object.keys(DEFAULT_NECRO_CONFIG),
    ].sort();
    expect(Object.keys(schema.properties!).sort()).toEqual(expectedTopLevel);

    for (const [key, prop] of Object.entries(schema.properties!)) {
      expect(prop.description, `${key} should have a description`).toBeTypeOf("string");
      expect(prop.description!.trim().length, `${key} description should not be empty`).toBeGreaterThan(0);
    }

    for (const section of ["seance", "fix", "concurrency"] as const) {
      const node = schema.properties![section]!;
      expect(node.type).toBe("object");
      expect(node.additionalProperties).toBe(false);
      expect(node.properties).toBeDefined();
      expect(Object.keys(node.properties!).sort()).toEqual(
        Object.keys(DEFAULT_NECRO_CONFIG[section]).sort(),
      );
      for (const [subKey, subProp] of Object.entries(node.properties!)) {
        expect(subProp.description, `${section}.${subKey} should have a description`).toBeTypeOf("string");
        expect(subProp.description!.trim().length, `${section}.${subKey} description should not be empty`).toBeGreaterThan(0);
      }
    }
  });

  it("matches every default value in core and node config-file", () => {
    const props = loadSchema().properties!;

    expect(props.$schema!.type).toBe("string");
    expect(props.$schema!.default).toBeUndefined();

    expect(props.include!.default).toEqual([...DEFAULT_INCLUDE]);
    expect(props.exclude!.default).toEqual([...DEFAULT_EXCLUDE]);
    expect(props.ignoreUrls!.default).toEqual(DEFAULT_NECRO_CONFIG.ignoreUrls);

    expect(props.seance!.properties!.enabled!.type).toBe("boolean");
    expect(props.seance!.properties!.enabled!.default).toBe(DEFAULT_NECRO_CONFIG.seance.enabled);
    expect(props.seance!.properties!.driftThreshold!.default).toBe(DEFAULT_NECRO_CONFIG.seance.driftThreshold);
    expect(props.seance!.properties!.maxLinks!.default).toBe(DEFAULT_NECRO_CONFIG.seance.maxLinks);

    expect(props.fix!.properties!.minConfidence!.default).toBe(DEFAULT_NECRO_CONFIG.fix.minConfidence);
    expect(props.fix!.properties!.pinDrift!.type).toBe("boolean");
    expect(props.fix!.properties!.pinDrift!.default).toBe(DEFAULT_NECRO_CONFIG.fix.pinDrift);
    expect(props.fix!.properties!.style!.default).toBe(DEFAULT_NECRO_CONFIG.fix.style);

    expect(props.failOnMinConfidence!.default).toBe(DEFAULT_NECRO_CONFIG.failOnMinConfidence);
    expect(props.failOn!.default).toBe(DEFAULT_NECRO_CONFIG.failOn);
    expect(props.format!.default).toBe(DEFAULT_NECRO_CONFIG.format);

    expect(props.concurrency!.properties!.global!.default).toBe(DEFAULT_NECRO_CONFIG.concurrency.global);
    expect(props.concurrency!.properties!.perHost!.default).toBe(DEFAULT_NECRO_CONFIG.concurrency.perHost);
    expect(props.timeoutMs!.default).toBe(DEFAULT_NECRO_CONFIG.timeoutMs);
  });

  it("matches CONFIG_LIMITS and numeric bounds enforced by validateConfig", () => {
    const props = loadSchema().properties!;

    const numericChecks: Array<{
      name: string;
      node: JsonSchemaNode;
      type: "integer" | "number";
      min: number;
      max: number;
      wrap: (value: number) => Record<string, unknown>;
    }> = [
      {
        name: "seance.driftThreshold",
        node: props.seance!.properties!.driftThreshold!,
        type: "number",
        min: 0,
        max: 1,
        wrap: (v) => ({ seance: { driftThreshold: v } }),
      },
      {
        name: "seance.maxLinks",
        node: props.seance!.properties!.maxLinks!,
        type: "integer",
        min: CONFIG_LIMITS.maxLinks.min,
        max: CONFIG_LIMITS.maxLinks.max,
        wrap: (v) => ({ seance: { maxLinks: v } }),
      },
      {
        name: "fix.minConfidence",
        node: props.fix!.properties!.minConfidence!,
        type: "number",
        min: 0,
        max: 1,
        wrap: (v) => ({ fix: { minConfidence: v } }),
      },
      {
        name: "failOnMinConfidence",
        node: props.failOnMinConfidence!,
        type: "number",
        min: 0,
        max: 1,
        wrap: (v) => ({ failOnMinConfidence: v }),
      },
      {
        name: "concurrency.global",
        node: props.concurrency!.properties!.global!,
        type: "integer",
        min: CONFIG_LIMITS.concurrencyGlobal.min,
        max: CONFIG_LIMITS.concurrencyGlobal.max,
        wrap: (v) => ({ concurrency: { global: v } }),
      },
      {
        name: "concurrency.perHost",
        node: props.concurrency!.properties!.perHost!,
        type: "integer",
        min: CONFIG_LIMITS.concurrencyPerHost.min,
        max: CONFIG_LIMITS.concurrencyPerHost.max,
        wrap: (v) => ({ concurrency: { perHost: v } }),
      },
      {
        name: "timeoutMs",
        node: props.timeoutMs!,
        type: "integer",
        min: CONFIG_LIMITS.timeoutMs.min,
        max: CONFIG_LIMITS.timeoutMs.max,
        wrap: (v) => ({ timeoutMs: v }),
      },
    ];

    for (const check of numericChecks) {
      expect(check.node.type, check.name).toBe(check.type);
      expect(check.node.minimum, `${check.name} minimum`).toBe(check.min);
      expect(check.node.maximum, `${check.name} maximum`).toBe(check.max);

      // Parser accepts the exact bounds and rejects out-of-range values.
      expect(() => parseConfigText(JSON.stringify(check.wrap(check.min)), "test")).not.toThrow();
      expect(() => parseConfigText(JSON.stringify(check.wrap(check.max)), "test")).not.toThrow();
      expect(() => parseConfigText(JSON.stringify(check.wrap(check.min - 1)), "test")).toThrow();
      expect(() => parseConfigText(JSON.stringify(check.wrap(check.max + 1)), "test")).toThrow();
      if (check.type === "integer") {
        expect(() => parseConfigText(JSON.stringify(check.wrap(check.min + 0.5)), "test")).toThrow();
      }
    }
  });

  it("matches pattern array limits for include, exclude and ignoreUrls", () => {
    const props = loadSchema().properties!;

    for (const key of ["include", "exclude", "ignoreUrls"] as const) {
      const node = props[key]!;
      expect(node.type, key).toBe("array");
      expect(node.maxItems, `${key} maxItems`).toBe(CONFIG_LIMITS.maxPatterns);
      expect(node.items?.type, `${key} items.type`).toBe("string");
      expect(node.items?.minLength, `${key} items.minLength`).toBe(1);
      expect(node.items?.maxLength, `${key} items.maxLength`).toBe(CONFIG_LIMITS.maxPatternLength);
      expect(node.items?.pattern, `${key} items.pattern`).toBeTypeOf("string");

      const re = new RegExp(node.items!.pattern!);
      expect(re.test("https://example.com/*")).toBe(true);
      expect(re.test("docs/café/*.md")).toBe(true);
      expect(re.test("")).toBe(false);
      expect(re.test("a\u0000b")).toBe(false);
      expect(re.test("a\nb")).toBe(false);
      expect(re.test("a\tb")).toBe(false);
      expect(re.test("a\u007fb")).toBe(false);
    }
  });

  it("matches enum values accepted by parseConfigText", () => {
    const props = loadSchema().properties!;

    const failOnEnum = props.failOn!.enum as string[];
    expect(props.failOn!.type).toBe("string");
    expect(failOnEnum).toEqual(["vampire", "ghost", "zombie", "wanderer", "none"]);
    for (const v of failOnEnum) {
      expect(() => parseConfigText(JSON.stringify({ failOn: v }), "test")).not.toThrow();
    }
    for (const v of VERDICT_PRECEDENCE) {
      if (!failOnEnum.includes(v)) {
        expect(() => parseConfigText(JSON.stringify({ failOn: v }), "test")).toThrow();
      }
    }
    expect(() => parseConfigText(JSON.stringify({ failOn: "gost" }), "test")).toThrow();

    const styleEnum = props.fix!.properties!.style!.enum as string[];
    expect(props.fix!.properties!.style!.type).toBe("string");
    expect(styleEnum).toEqual(["replace", "annotate"]);
    for (const s of styleEnum) {
      expect(() => parseConfigText(JSON.stringify({ fix: { style: s } }), "test")).not.toThrow();
    }
    expect(() => parseConfigText(JSON.stringify({ fix: { style: "remove" } }), "test")).toThrow();

    const formatEnum = props.format!.enum as string[];
    expect(props.format!.type).toBe("string");
    expect(formatEnum).toEqual(["json", "sarif", "markdown", "patch"]);
    for (const f of formatEnum) {
      expect(() => parseConfigText(JSON.stringify({ format: f }), "test")).not.toThrow();
    }
    expect(() => parseConfigText(JSON.stringify({ format: "xml" }), "test")).toThrow();
  });

  it("accepts $schema without warnings and never downloads it", () => {
    const { config, warnings } = parseConfigText(
      JSON.stringify({
        $schema: "https://schema.invalid/necromancer.config.schema.json",
        failOn: "ghost",
      }),
      "necromancer.config.json",
    );
    expect(warnings).toEqual([]);
    expect(config.failOn).toBe("ghost");
    expect("$schema" in config).toBe(false);
    expect(() => parseConfigText(JSON.stringify({ $schema: 42 }), "test")).toThrow();
  });

  it("matches the repository's own necromancer.config.json and the CLI README example", () => {
    const schema = loadSchema();
    const topKeys = new Set(Object.keys(schema.properties!));

    const rootRaw = readFileSync(rootConfigUrl, "utf8");
    const rootParsed = JSON.parse(rootRaw) as Record<string, unknown>;
    for (const k of Object.keys(rootParsed)) expect(topKeys.has(k)).toBe(true);
    expect(parseConfigText(rootRaw, "necromancer.config.json").warnings).toEqual([]);

    const readme = readFileSync(readmeUrl, "utf8");
    const configSection = readme.slice(readme.indexOf("## Config file"));
    const match = /```json\r?\n([\s\S]*?)```/.exec(configSection);
    expect(match).not.toBeNull();
    const example = JSON.parse(match![1]!) as Record<string, unknown>;
    expect(example.$schema).toBeTypeOf("string");
    expect(example.$schema).toContain("necromancer.config.schema.json");
    for (const k of Object.keys(example)) expect(topKeys.has(k)).toBe(true);
    expect(parseConfigText(match![1]!, "README example").warnings).toEqual([]);
  });
});
