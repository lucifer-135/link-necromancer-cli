import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { gunzipSync } from "node:zlib";
import { afterEach, beforeAll, describe, expect, it } from "vitest";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

/** Runs pnpm the way the current pnpm process was started, so no shell is needed. */
function pnpm(args, cwd) {
  const execPath = process.env.npm_execpath;
  const options = { cwd, encoding: "utf8" };
  if (execPath && /pnpm/i.test(path.basename(execPath)) && fs.existsSync(execPath)) {
    return /\.c?js$/i.test(execPath)
      ? spawnSync(process.execPath, [execPath, ...args], options)
      : spawnSync(execPath, args, options);
  }
  if (process.platform === "win32") {
    return spawnSync("cmd.exe", ["/d", "/s", "/c", `"pnpm ${args.join(" ")}"`], { ...options, windowsVerbatimArguments: true });
  }
  return spawnSync("pnpm", args, options);
}

/** The npx that ships with this Node, run through node so no shell is needed. */
function npx(args, options) {
  // An outer npx -c or -p exports npm_config_call or npm_config_package.
  // The inner npx needs its own command and the tarball in its arguments.
  const env = { ...options.env };
  for (const key of Object.keys(env)) {
    const name = key.toLowerCase();
    if (name === "npm_config_call" || name === "npm_config_package") delete env[key];
  }
  const spawnOptions = { ...options, env, encoding: "utf8" };
  const nodeDir = path.dirname(process.execPath);
  const candidates = [
    path.join(nodeDir, "node_modules", "npm", "bin", "npx-cli.js"),
    path.join(nodeDir, "..", "lib", "node_modules", "npm", "bin", "npx-cli.js"),
  ];
  const cli = candidates.find((file) => fs.existsSync(file));
  if (cli) return spawnSync(process.execPath, [cli, ...args], spawnOptions);
  return spawnSync("npx", args, spawnOptions);
}

/** The files of a .tgz as [name, content], read without a tar dependency. */
function* tarballEntries(tarball) {
  const tar = gunzipSync(fs.readFileSync(tarball));
  let offset = 0;
  while (offset + 512 <= tar.length) {
    const header = tar.subarray(offset, offset + 512);
    if (header.every((byte) => byte === 0)) break;
    const field = (start, length) => header.subarray(start, start + length).toString("utf8").replace(/\0.*$/s, "");
    const prefix = field(345, 155);
    const entry = prefix ? `${prefix}/${field(0, 100)}` : field(0, 100);
    const size = Number.parseInt(field(124, 12).trim() || "0", 8);
    const start = offset + 512;
    yield [entry, tar.subarray(start, start + size)];
    offset = start + Math.ceil(size / 512) * 512;
  }
}

/** The text of one file in a .tgz, or null when the file is not there. */
function readFromTarball(tarball, name) {
  for (const [entry, content] of tarballEntries(tarball)) {
    if (entry === name) return content.toString("utf8");
  }
  return null;
}

function listTarball(tarball) {
  return [...tarballEntries(tarball)].map(([entry]) => entry);
}

let tarball;
let packOutput;
let emptyDir;

beforeAll(() => {
  const result = pnpm(["pack:cli"], ROOT);
  packOutput = `${result.stdout}${result.stderr}`;
  expect(result.status, packOutput).toBe(0);
  const version = JSON.parse(fs.readFileSync(path.join(ROOT, "packages/cli/package.json"), "utf8")).version;
  tarball = path.join(ROOT, "dist", `link-necromancer-${version}.tgz`);
}, 300_000);

afterEach(() => {
  if (emptyDir) fs.rmSync(emptyDir, { recursive: true, force: true });
  emptyDir = undefined;
});

describe("pack:cli", () => {
  it("writes the tarball into the gitignored dist/", () => {
    expect(fs.existsSync(tarball), packOutput).toBe(true);
  });

  it("ships a package.json with no dependencies, no scripts and no workspace: string", () => {
    const text = readFromTarball(tarball, "package/package.json");
    expect(text).not.toBeNull();
    const manifest = JSON.parse(text ?? "{}");
    expect(manifest).not.toHaveProperty("dependencies");
    expect(manifest).not.toHaveProperty("devDependencies");
    expect(manifest).not.toHaveProperty("scripts");
    expect(text).not.toContain("workspace:");
    expect(Object.keys(manifest).sort()).toEqual([
      "author",
      "bin",
      "bugs",
      "description",
      "engines",
      "homepage",
      "keywords",
      "license",
      "name",
      "repository",
      "type",
      "version",
    ]);
    expect(readFromTarball(tarball, `package/${manifest.bin.necro.replace(/^\.\//, "")}`)).not.toBeNull();
  });

  it("names the npm package link-necromancer and gives it one command, necro, so npx can run it by package name", () => {
    const manifest = JSON.parse(readFromTarball(tarball, "package/package.json") ?? "{}");
    expect(manifest.name).toBe("link-necromancer");
    // npx runs the only bin entry of a package, whatever the entry is called.
    expect(Object.keys(manifest.bin)).toEqual(["necro"]);
  });

  it("ships the metadata that npm shows on the package page", () => {
    const manifest = JSON.parse(readFromTarball(tarball, "package/package.json") ?? "{}");
    const repo = "https://github.com/lucifer-135/link-necromancer-cli";
    expect(manifest.description).toMatch(/\S/);
    expect(manifest.license).toBe("Apache-2.0");
    expect(manifest.repository).toEqual({ type: "git", url: `git+${repo}.git`, directory: "packages/cli" });
    expect(manifest.homepage).toBe(`${repo}#readme`);
    expect(manifest.bugs).toEqual({ url: `${repo}/issues` });
    expect(manifest.keywords.length).toBeGreaterThan(0);
    // The author field is public on npm, so it must not carry an email address.
    expect(JSON.stringify(manifest.author)).toMatch(/\S/);
    expect(JSON.stringify(manifest)).not.toContain("@");
  });

  it("ships only the bundle, the manifest, the README and the licences", () => {
    expect(listTarball(tarball).sort()).toEqual([
      "package/LICENSE",
      "package/README.md",
      "package/THIRD_PARTY_LICENSES.txt",
      "package/bin.js",
      "package/package.json",
    ]);
  });

  it("ships a README for npm users whose links all work outside the repository", () => {
    const readme = readFromTarball(tarball, "package/README.md") ?? "";
    for (const command of ["npx link-necromancer scan", "npx link-necromancer check", "npx link-necromancer fix"]) {
      expect(readme).toContain(command);
    }
    for (const code of ["`0`", "`1`", "`2`"]) expect(readme).toContain(code);
    const targets = [...readme.matchAll(/\]\(([^)\s]+)/g)].map((m) => m[1]);
    expect(targets.length).toBeGreaterThan(0);
    // npm does not resolve relative links against packages/cli.
    expect(targets.filter((target) => !target.startsWith("https://"))).toEqual([]);
    expect(readme).not.toMatch(/<(?:img|a)\b/i);
  });

  it.each([
    { mode: "directly", outerConfig: {} },
    { mode: "inside npx -c", outerConfig: { npm_config_call: "pnpm test" } },
    { mode: "inside npx -p", outerConfig: { npm_config_package: "node" } },
  ])("runs with npx from an empty folder outside the repository, offline ($mode)", ({ outerConfig }) => {
    emptyDir = fs.mkdtempSync(path.join(os.tmpdir(), "necro-npx-"));
    // On Windows the temporary folder can be on another drive than the
    // repository; path.relative then gives an absolute path, which is outside too.
    const fromRoot = path.relative(ROOT, emptyDir);
    expect(fromRoot.startsWith("..") || path.isAbsolute(fromRoot)).toBe(true);
    const copy = path.join(emptyDir, path.basename(tarball));
    fs.copyFileSync(tarball, copy);
    // `file:` marks the absolute path as a package spec; a bare path on Windows
    // is run as a command, which opens the .tgz with its file association.
    const spec = `file:${copy.split(path.sep).join("/")}`;
    const run = npx(["--yes", spec, "check", "https://example.invalid/"], {
      cwd: emptyDir,
      env: {
        ...process.env,
        ...outerConfig,
        npm_config_offline: "true",
        npm_config_update_notifier: "false",
        npm_config_cache: path.join(emptyDir, ".npm-cache"),
        NO_COLOR: "1",
      },
    });
    const out = `${run.stdout}${run.stderr}`;
    expect(out).toMatch(/verdict\s+unknown\/skipped/);
  });
});
