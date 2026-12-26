# Contributing

Bug reports, wrong verdicts, documentation fixes and code are all welcome. For a first change, look at the issues labelled `good first issue`. For anything large, or anything that adds a dependency, open an issue before you write the code.

## Set up

You need Node 24 and git. pnpm comes through corepack, which ships with Node 24. These commands are the same in PowerShell, bash and zsh:

```sh
git clone https://github.com/lucifer-135/link-necromancer-cli.git
cd link-necromancer-cli
corepack enable
pnpm install
pnpm build
pnpm test
```

`corepack enable` writes the `pnpm` command into the folder that holds Node, so it may need more rights:

- On Windows, run it once in an administrator terminal.
- On macOS and Linux, run `sudo corepack enable` if Node is in a system folder such as `/usr/local`. A version manager such as nvm needs no `sudo`.
- If the shell cannot find `corepack`, install it with `npm install --global corepack`.

Clone the full history (no `--depth`), because `pnpm check:docs` looks up commits by their hash.

The tests run offline.

To try the command line on real links, scan the demo folder. This one uses the network:

```sh
cd examples/haunted-docs
node ../../packages/cli/dist/bin.js scan
```

From the repository root, `pnpm necro scan` checks this repository's own links. Run `pnpm build` again after you change the code, because both commands run the compiled files.

## Package map

`packages/core` depends on no other package here. Every other package depends on core only.

| Folder | Package name | What it holds |
| --- | --- | --- |
| `packages/core` | `@link-necromancer/core` | Link extraction, the checks, the verdicts, the search for fixes, the patcher, `links.lock` and the report formats. |
| `packages/cli` | `@link-necromancer/cli` | The `necro` command: arguments, config file, terminal output. |
| `packages/action` | `@link-necromancer/action` | The GitHub Action and its committed bundle in `dist/`. |
| `packages/mcp` | `@link-necromancer/mcp` | The MCP server. |
| `apps/web` | `@link-necromancer/web` | The web app. |
| `tools/census` | `@link-necromancer/census` | The script that measures link health in popular repositories. |
| `tools/accuracy` | `@link-necromancer/accuracy` | The script that measures verdicts against a list of labelled links. |
| `scripts` | none | The npm packaging script, the documentation checks and their tests. |

The full layout is in [docs/structure.md](docs/structure.md). Read [docs/verdict-rules.md](docs/verdict-rules.md) before you change how a verdict is decided, and [docs/security-rules.md](docs/security-rules.md) before you change how pages are fetched.

## Run the tests of one package

Run `pnpm typecheck` once after a fresh clone, because it compiles the core package that the others import. Then:

```sh
pnpm --filter @link-necromancer/core test
```

Use any package name from the table. To run one test file, give the project name (the last part of the package name) and the path:

```sh
pnpm exec vitest run --project core packages/core/tests/extract.test.ts
```

The tests in `scripts` have no package, so they use the project name:

```sh
pnpm exec vitest run --project scripts
```

## Checks that CI runs

Run these before you open a pull request, in this order. A test in `scripts` reads the files that `pnpm typecheck` compiles.

```sh
pnpm check:docs
pnpm typecheck
pnpm lint
pnpm test
```

- `pnpm check:docs` fails when `README.md` or `docs/verdict-rules.md` names a file that git does not track. Run `git add` on a new file first.
- CI also rebuilds the Action bundle and fails when it differs from the committed one. See the next section.
- On a pull request, the project's own Action checks the links on the lines you changed and compares them with `links.lock`.

If you add or remove a link in a Markdown file, update the lock and commit it. The first command uses the network, the second does not:

```sh
pnpm necro lock
pnpm necro lock --check
```

## Rebuild the Action bundle

GitHub runs the Action from `packages/action/dist/`, which contains a copy of core. If you change anything in `packages/core/src` or `packages/action/src`, rebuild it and commit the result in the same pull request:

```sh
pnpm --filter @link-necromancer/action build
git status --short packages/action/dist
```

If the second command prints nothing, the bundle did not change. Never edit `dist/` by hand.

## The npm package

`pnpm pack:cli` bundles the CLI and core into `dist/link-necromancer-<version>.tgz`. Its README comes from `packages/cli/npm-readme.md`. The workspace packages are private and are never published. Only the maintainer publishes.

## Names you may use in tests, fixtures and documents

No test, fixture or document may name a domain or a GitHub account that someone could register. Readers copy links, so anyone who registered such a name could serve them whatever they like. Use these names:

- `example.com` and `example.org`, or a name ending in `.invalid`, when the link does not have to be checked. The checker skips reserved names.
- A name ending in `.alt` when a mocked test needs a verdict. It is reserved too, but the checker does not skip it.
- `octocat` for a GitHub account. GitHub holds it.
- A page of a maintained project, such as `https://nodejs.org/`, when the link has to be real.

`packages/core/tests/integration/haunted-docs-safety.test.ts` enforces this for the demo folder. Elsewhere, reviewers check it.

## Report a wrong verdict

A live link that is reported as dead is the most serious kind of bug here. To report one:

1. Run `necro check <url> --linked-at <date>` with the date the link was added, and keep the whole output.
2. Check that the result is fresh. Page results are cached for 24 hours in the folder named in the "Cached results" section of [packages/cli/README.md](packages/cli/README.md). Delete that folder to check again.
3. Open the page in a browser and note what you see.
4. Open an issue with the "Wrong verdict" form.

If the reason code is `domain-available` or `namespace-available`, or you know that the name is free, do not post the address in public. Someone could register it. Report it the way [SECURITY.md](SECURITY.md) describes.

To fix a wrong verdict, start with a failing test in `packages/core/tests` that mocks the responses. Tests never use the network.

## Open a pull request

1. Fork the repository and make a branch from `main`.
2. Write a failing test, then the change that makes it pass. Do not weaken an existing test.
3. Keep the pull request to one topic. Leave unrelated cleanup for another one.
4. Write commit messages in the conventional format, for example `fix(core): stop AsciiDoc link text from joining the URL`. The types in use are `feat`, `fix`, `docs`, `test`, `build` and `chore`.
5. Run the checks above, push your branch and open the pull request. The template asks what changed and how you tested it.

By contributing, you agree that your work is licensed under Apache-2.0, as section 5 of the [LICENSE](LICENSE) says.
