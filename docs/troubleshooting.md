# Troubleshooting

This page covers problems you may see when running Link Necromancer on your own files. A link can still load and be wrong, for example when a domain changes hands or a page is replaced, so check the verdict and its evidence rather than only whether the page opens. See [verdicts and reason codes](verdicts.md) for what each verdict means.

## The command does not run

You need Node 24. You do not need pnpm or a copy of this repository to use the tool:

```sh
npx link-necromancer@latest scan
```

If that fails, check `node --version` first. pnpm is only for contributors, and [CONTRIBUTING.md](../CONTRIBUTING.md) covers that setup.

## Configuration is not loaded

`necro` reads `necromancer.config.json` from the current folder, so run it from the folder that holds that file. If the config is invalid, the command exits with code 2. See the "Config file" section of the [CLI reference](../packages/cli/README.md) for the settings it accepts.

To skip links on purpose, use the `ignoreUrls` list in `necromancer.config.json`. Each entry is a pattern matched against the whole canonical URL, where `*` matches any run of characters and everything else is literal. A matching link is listed under `NOT CHECKED` in the report.

## Exit codes

| Code | Meaning |
| --- | --- |
| `0` | Pass. |
| `1` | For `scan` or `check`, a finding met the failure threshold. For `lock --check`, the lock has a problem. For `lock --update`, at least one page could not be observed again. |
| `2` | An error, such as bad usage, an invalid config, an invalid `links.lock` or baseline, a git error, or a path outside the current folder. |

Exit code 1 means the run worked and found something to act on. Exit code 2 means the run itself could not complete as asked, so fix the usage, config or lock problem first.

For machine readable output, use `--format json`, for example `npx link-necromancer@latest scan --format json`. It prints a JSON array with one entry for each finding.

## A link cannot be fetched

A link that cannot be fetched is `unknown` and is listed under `COULD NOT DECIDE`. It is not counted as dead. Check that the address is complete, that you are online, and whether the site blocks automated requests or needs authentication. Re-run the scan once before treating the result as settled, since a temporary network problem can cause this.

## Results look stale

Results are cached for fixed periods: the answer of a page for 24 hours, and Wayback Machine, domain registration (RDAP) and name server lookups for 7 days each. There is no config setting to change these periods. If a page has changed since the last run and the report still shows the old result, delete the cache folder, then run the command again. See [Cached results](../packages/cli/README.md#cached-results) for where the cache folder is and how to delete it.

## A changed page is not detected

Drift comparison needs a Wayback capture or an entry in `links.lock`, which `necro lock` writes. `links.lock` records the expected state of checked links so later runs can tell what changed. Commit it with your project, review changes to it in pull requests, and do not edit it by hand unless you know why.

If `links.lock` reports drift, open the original and current pages side by side and check the title, author and main content, not just whether the page loads. Review any suggested replacement before applying it, because the closest match is not always the right one for your documentation.

## Private repositories and private links

Do not paste private links, tokens or authenticated addresses into a public issue. If a link needs authentication, the tool may only see a sign-in page, so treat that result with care and reproduce the problem with a public example where you can. Remove secrets and private URLs from any config or report output you share.

## Reporting a problem

See [SUPPORT.md](../SUPPORT.md) for where and how to report a problem. For a security problem, follow [SECURITY.md](../SECURITY.md) instead of opening a public issue. If a command crashes, run it again with `NECRO_DEBUG=1`, which prints the stack trace of the error, and include that output with secrets removed.

## Will it change my files?

No. `scan` and `check` only report. `fix` rewrites links, and `fix --dry-run` prints what it would do without writing anything, so use that first. `lock` writes `links.lock`, and `baseline` writes `.necromancer/baseline.json`.

## A link was flagged but looks fine

Check that one address on its own with `necro check <url>`. If the verdict still looks wrong, open a Wrong verdict issue and include the address. If the domain or account is free to register, do not open an issue. Report it in private, the way [SECURITY.md](../SECURITY.md) describes.
