# necro: the Link Necromancer command line

Links die quietly. Link Necromancer shows what the page said when you linked it, and brings it back.

## The problem

A README can look healthy while its links rot. Every link is blue and CI is green, but behind some of them the page is gone, says something different now, or sits on a domain that someone else owns. Readers find out first, and some of them run the code that a hijacked link points at.

## What it shows

`necro` finds every http(s) link in the files you point it at and gives each one a verdict with evidence:

- **vampire**: the domain can be bought, changed owner after the link was added, is parked, or redirects to an unrelated or hostile site.
- **ghost**: the page is gone (404, 410, or the name does not resolve).
- **zombie**: the page answers 200 but is dead inside: a soft-404 page, a deep link that now lands on the home page, content that has drifted since the link was added, or a missing `#fragment`.
- **wanderer**: a permanent redirect, or an http-to-https upgrade on the same domain.
- **unknown**: the site blocked the check or did not answer (403, 429, 999, 5xx, timeout). An unknown link is never counted as dead.

Each finding carries a reason code, a confidence score and its evidence. Links that are piped to a shell, cloned, installed, loaded as a script or used by a workflow are labelled `Runs code`, listed first, and never fixed automatically. When a dead link has no Wayback Machine capture at all, the output says that there is no record that the page ever existed.

## How to try it

You need Node 24. Run this in the folder you want to check:

```sh
npx link-necromancer scan
```

To install the `necro` command, run `npm install --global link-necromancer`. The rest of this page writes the command as `necro`. To build it from source instead, see [CONTRIBUTING.md](../../CONTRIBUTING.md).

## How it works

`necro` selects files, extracts the links, checks each unique URL once, and prints a report. Inside a git work tree it lists files with `git ls-files --cached --others --exclude-standard`, so `.gitignore` applies; outside one it walks the folder and never enters `.git`, `node_modules` or `.necromancer`. It reads only regular files inside the current folder, never follows a symbolic link, and skips binary files and files larger than 1 MiB. It names each selected file that it skips on stderr. A file that its parser cannot read, for example because of extreme nesting, is searched for plain URLs.

Every request goes through an SSRF guard that refuses private and internal addresses at every redirect hop. Sites that block the check give `unknown`, never `ghost`. The séance compares the page today with its Wayback snapshot from the date the link was first committed, which git blame provides. When `links.lock` exists, drift is also measured against the page fingerprint recorded there.

`necro` starts git with an argument list and no shell, and runs no other program. It never installs dependencies, runs package scripts or loads code from the scanned repository. The config file is read with `JSON.parse` only.

## Commands

`--version` (or `-V`) prints the version number alone, for example `1.0.11`, and exits 0.

Paths default to the current folder. Put a path that starts with `-` after `--`. `necro help`, `necro --help` and `necro -h` print the usage of every command. After a command, as in `necro fix --help`, `-h` and `--help` print the usage of that command and one line for each of its flags.

### `necro scan [paths...]`

Checks the links in the selected files and prints a report. It does not search for fixes; run `necro fix --dry-run` for that.

| Flag | Meaning |
| --- | --- |
| `--format pretty\|json\|sarif\|markdown` | Report format. Default `pretty`. `sarif` is SARIF 2.1.0. |
| `--output <file>` | Write the report to this file, relative to the current folder, instead of stdout. The file is replaced in one step, so readers never see a partial report. A line on stderr names the file once it is written. |
| `--changed-since <git-ref>` | Check only the lines that changed between this ref and the working tree, including staged and unstaged changes. Needs a git work tree. The ref must not start with `-`. |
| `--fail-on vampire\|ghost\|zombie\|none` | Lowest verdict that makes the command exit `1`. Overrides `failOn` in the config. |
| `--no-seance` | Skip the Wayback comparison. |
| `--no-baseline` | Show findings that `.necromancer/baseline.json` would hide. |

While the links are checked, a line on stderr shows how many are done so far, such as `Checked 120 links`. It is drawn only when stderr is a terminal, and removed before the report is printed, so CI logs, redirected stderr and the report itself do not change.

Pretty output groups findings by verdict with `vampire` first. For each occurrence it shows `file:line:col`, the URL, the verdict, the reason code, the confidence and an `[unverified]` marker when the verdict could not be confirmed. `unknown` findings are in a separate "could not decide" group, and `alive` findings are hidden. Colour is used when stdout is a terminal, or when `FORCE_COLOR` is set to `1`, `2`, `3` or `true`, and never when `NO_COLOR` is set or the report goes to a file with `--output`. Reports go to stdout and diagnostics to stderr. See [Verdicts and reason codes](../../docs/verdicts.md) for what each verdict and reason code means and what to do about it.

### `necro fix [paths...]`

Searches for a fix for each vampire, ghost, zombie and wanderer finding, and writes the confident ones into the files. The searches run in parallel within the concurrency limits.

| Flag | Meaning |
| --- | --- |
| `--dry-run` | Print the changes as a unified diff on stdout and write nothing. |
| `--min-confidence <0..1>` | Lowest confidence of a fix that is written. Overrides `fix.minConfidence`. A value below 0.9 prints a warning. |
| `--no-seance` | Skip the Wayback comparison. |
| `--no-baseline` | Also fix findings that the baseline would hide. |

A fix is written only when core marks it as safe to apply automatically and its confidence is at least `fix.minConfidence`. A fix never points at a vampire domain, and a link that runs code is never changed. Only the bytes of the URL change; the rest of the file, including its line endings, stays as it was. The command prints the patched files and, when it skipped any fix, the number of fixes it skipped.

### `necro check <url>`

Checks one URL and prints its full evidence. When the verdict is vampire, ghost, zombie or wanderer, it also searches for fixes and prints them.

| Flag | Meaning |
| --- | --- |
| `--linked-at <ISO 8601 date>` | The date the link was added, such as `2021-06-01` or `2021-06-01T12:00:00Z`. The séance and the re-registration check use it. |
| `--format pretty\|json` | Report format. Default `pretty`. `json` prints a JSON array containing the finding and its fix candidates. |

### JSON report

`necro scan --format json` and `necro check --format json` print a JSON array with one entry for each finding. The array is empty when no link was found. Links that run code come first, then the findings in verdict order. Dates are ISO 8601 text, such as `2021-06-01T00:00:00.000Z`.

| Field | Type | Meaning |
| --- | --- | --- |
| `file` | string or `null` | Path of the first occurrence, relative to the current folder, with `/` on every system. |
| `line` | number or `null` | Line of the first occurrence, from 1. |
| `col` | number or `null` | Column of the first occurrence, from 1. |
| `url` | string | The address as it is read from the first occurrence. |
| `canonicalUrl` | string | The normalized address without its fragment, which every check uses. |
| `fragment` | string or `null` | The part after `#`, without the `#`. |
| `verdict` | string | `vampire`, `ghost`, `zombie`, `wanderer`, `alive` or `unknown`. |
| `reasonCode` | string | Why the link got its verdict. |
| `confidence` | number | How sure the verdict is, from 0 to 1. |
| `unverified` | boolean | `true` when the verdict could not be confirmed, such as a re-registered domain without a séance. |
| `reRegistrationSignal` | boolean | `true` when a check found signs that the domain changed owners. |
| `evidence` | object | What the checks found. See below. |
| `fixes` | array | Replacements that were found: each has `url`, `confidence`, `source` and `autoApply`. `necro check` searches for them; `necro scan` does not, so its array is often empty. |
| `candidates` | array | Every verdict that a check proposed before the strongest one was chosen: each has `verdict`, `reasonCode` and `confidence`. |
| `occurrences` | array | Every place the link appears: `file`, `line`, `col`, `url`, `rawUrl` (as written in the file), `canonicalUrl`, `fragment`, `byteRange`, `nodeRange`, `kind`, `linkText` and `linkedAt`, and `execution` for a link that runs code. |
| `runsCode` | array | How the link runs code, such as `pipe-to-shell` or `workflow-uses`. Empty for an ordinary link. |
| `driftSource` | string or `null` | Where the page drift was measured, such as `drift 0.72 against links.lock (recorded 2025-06-01)`. `null` when it was not measured. |

`file`, `line` and `col` are `null` only for a finding without an occurrence. In an occurrence, `fragment` and `linkedAt` are `null` when there is none or the date is not known. See [Verdicts and reason codes](../../docs/verdicts.md) for every value of `verdict` and `reasonCode`.

A field of `evidence` is missing when the check behind it did not run. The fields that scripts need most are `httpStatus`, the last HTTP status; `redirectChain`, a list of `{ url, status }` for each redirect; and `finalUrl`, the last address that answered after a redirect.

An example finding with made-up values: a link that answers 404 and has one archived copy to fix it with. Real output can have more fields in `evidence` and more fixes, or none.

```json
[
  {
    "file": null,
    "line": null,
    "col": null,
    "url": "https://example.com/docs/old-guide",
    "canonicalUrl": "https://example.com/docs/old-guide",
    "fragment": null,
    "verdict": "ghost",
    "reasonCode": "http-404",
    "confidence": 1,
    "unverified": false,
    "reRegistrationSignal": false,
    "evidence": { "httpStatus": 404 },
    "fixes": [
      {
        "url": "https://web.archive.org/web/20210601000000/https://example.com/docs/old-guide",
        "confidence": 0.9,
        "source": "snapshot-pin",
        "autoApply": true
      }
    ],
    "candidates": [{ "verdict": "ghost", "reasonCode": "http-404", "confidence": 1 }],
    "occurrences": [],
    "runsCode": [],
    "driftSource": null
  }
]
```

### `necro baseline [paths...]`

Scans without the baseline and writes `.necromancer/baseline.json`: one fingerprint for each occurrence of each vampire, ghost, zombie or wanderer finding. A fingerprint is made from the file path, the canonical URL and the reason code.

| Flag | Meaning |
| --- | --- |
| `--no-seance` | Skip the Wayback comparison. |

### `necro lock [paths...]`

Keeps `links.lock`, the committed record of each external link: the date it was linked, the page title, a fingerprint of the page and a Wayback snapshot. With it, drift is measured even for pages that no archive captured.

Without a flag, `necro lock` adds an entry for each new URL and fills empty fields of existing entries. A page is recorded only when the check verifies it as the page the author linked; otherwise the entry keeps empty page fields and stderr says why. When no paths are given, entries for URLs that are no longer linked are removed. The file is written only when its content changes.

| Flag | Meaning |
| --- | --- |
| `--check` | Compare `links.lock` with the selected files without any network request. Reports missing entries, unused entries (only when no paths are given) and a file that is not in canonical form. |
| `--update [<url>]` | Observe the pages again and replace their entries. With a URL, only that entry is replaced, and a page whose only problem is content drift is accepted as it is now. `--update=<url>` also works. |
| `--no-archive` | Do not query the Wayback Machine. |

`--check` and `--update` cannot be used together. An invalid `links.lock` stops the command before any request.

## Exit codes

| Code | Meaning |
| --- | --- |
| `0` | Pass. |
| `1` | `scan` or `check`: a finding met the failure threshold. `lock --check`: the lock has a problem. `lock --update`: at least one page could not be observed again. |
| `2` | An error: bad usage, an invalid config, an invalid `links.lock` or baseline, a git error, or a path outside the current folder. |

`fix`, `baseline` and `lock` without `--check` or `--update` exit `0` unless there is an error.

A finding meets the failure threshold when its verdict is at or above `failOn` (vampire, then ghost, then zombie, then wanderer) and its confidence is at least `failOnMinConfidence`. `alive` and `unknown` findings never fail a run.

## Config file

`necro` reads `necromancer.config.json` from the current folder when it exists. Every key is optional; a missing key takes its default. Command-line flags win over the config, and the config wins over the defaults. The file is parsed as JSON only, and it must be a regular file of at most 64 KiB. An invalid value stops the command with exit code `2` and names the key. `$schema` is ignored, and any other unknown key prints a warning.

| Key | Default | Meaning |
| --- | --- | --- |
| `$schema` | none | Optional URL or path to [docs/necromancer.config.schema.json](../../docs/necromancer.config.schema.json) so editors can complete keys and check values as you type. Ignored by `necro`, which never downloads it. |
| `include` | `["**/*.{md,markdown,mdx,html,htm}", "**/package.json", ".github/workflows/*.{yml,yaml}", "**/action.{yml,yaml}"]` | Globs relative to the current folder. If the original path does not match, the scanner also tries the lower-case path, so the default globs include `GUIDE.MD`. A list you set replaces the default list. See [Checking other file types](#checking-other-file-types). |
| `exclude` | `["**/node_modules/**", "**/.git/**", ".necromancer/**"]` | Globs that leave files out. |
| `ignoreUrls` | `[]` | Patterns matched against the whole canonical URL. `*` matches any run of characters and everything else is literal. A matching URL is reported as `unknown` with reason `skipped`. At most 200 patterns of at most 500 characters. |
| `seance.enabled` | `true` | Run the séance: compare a page that answers 200 and has a known link date with its Wayback snapshot from that date. |
| `seance.driftThreshold` | `0.6` | Drift from 0 to 1 at which a page counts as changed. |
| `seance.maxLinks` | `100` | Most links that get a séance in one scan, from 1 to 10,000. The rest are reported as skipped. |
| `fix.minConfidence` | `0.9` | Lowest confidence of a fix that `necro fix` writes, from 0 to 1. |
| `fix.pinDrift` | `false` | Offer a Wayback snapshot as the fix for a page whose content drifted. |
| `fix.style` | `"replace"` | `"replace"` swaps the URL for a snapshot. `"annotate"` keeps the URL in a Markdown link and adds ` ([archived](<snapshot>))` after it. An image inside a link, such as a badge, gets the snapshot URL instead, because a link cannot hold a second link. |
| `failOnMinConfidence` | `0.8` | Lowest confidence of a finding that can fail a run, from 0 to 1. |
| `failOn` | `"vampire"` | Lowest verdict that fails a run: `vampire`, `ghost`, `zombie`, `wanderer` or `none`. |
| `format` | `"json"` | Accepted for core. `necro` does not read it; `--format` chooses the report format. |
| `concurrency.global` | `16` | Most requests at once, from 1 to 64. |
| `concurrency.perHost` | `2` | Most requests at once to one site, from 1 to 16. |
| `timeoutMs` | `10000` | Timeout of one request in milliseconds, from 1,000 to 30,000. |

Example:

```json
{
  "$schema": "https://raw.githubusercontent.com/lucifer-135/link-necromancer-cli/main/docs/necromancer.config.schema.json",
  "exclude": ["**/node_modules/**", "CHANGELOG.md"],
  "ignoreUrls": ["https://localhost*", "https://example.com/*"],
  "failOn": "ghost"
}
```

### Checking other file types

The default `include` list has Markdown, HTML, `package.json`, workflow files and composite actions (`action.yml`). It does not have `.txt`, `.rst`, `.adoc` or `.asciidoc` files, even though `necro` can read them.

`include` replaces the default list instead of adding to it. A list that adds a type must repeat the default patterns, or those files stop being checked. For example, `"include": ["**/*.rst"]` checks the `.rst` files and no Markdown file.

This config adds these types to the default list:

```json
{
  "include": [
    "**/*.{md,markdown,mdx,html,htm}",
    "**/package.json",
    ".github/workflows/*.{yml,yaml}",
    "**/action.{yml,yaml}",
    "**/*.{txt,rst,adoc,asciidoc}"
  ]
}
```

In AsciiDoc files, `necro` reads links such as `link:https://example.org/[text]` as well as plain addresses. In `.txt` and `.rst` files, and in any other type that `include` names, it finds plain addresses only.

A `.txt`, `.rst`, `.adoc` or `.asciidoc` file named on the command line, such as `necro scan notes.rst`, is read without a change to `include`. A file of another type, such as `notes.rs`, is skipped with the message `its type is not scanned` unless `include` matches it.

## The baseline workflow

A repository that already has many dead links can adopt `necro` without fixing them all first:

1. Run `necro baseline` and commit `.necromancer/baseline.json`.
2. `necro scan` and `necro fix` now hide the occurrences in the baseline and print how many they hid. A new dead link, or an old one with a new reason, still shows.
3. Run `necro scan --no-baseline` to see everything, and `necro baseline` again after you fix old links.

## Checking only what changed

`--changed-since` limits a scan to the lines that changed since a git ref, which keeps a pre-push or CI check focused on new links:

```sh
necro scan --changed-since origin/main --fail-on ghost
```

The ref is resolved to a commit first. The comparison is with the working tree, so uncommitted changes count as changed. Every line of a changed file counts when git treats the file as binary.

### Check new links before every push

To run the changed-lines check automatically before each push, save this as `.git/hooks/pre-push`:

```sh
#!/bin/sh
exec necro scan --changed-since origin/main
```

Then make it executable: `chmod +x .git/hooks/pre-push`. Without the executable bit, Git silently ignores the hook.

Notes:

- `origin/main` is the comparison branch. Change it to the branch you push against if that is different (for example `origin/master` or `upstream/main`).
- The hook needs network access, because checking a link means requesting it. It only checks links on lines that changed since the comparison branch, so an offline or slow run stays small — but a push with no network will report those links as `unknown`.
- To push without running the hook once, use `git push --no-verify`.
- Hooks are not cloned. Everyone who clones the repository has to create `.git/hooks/pre-push` themselves; committing the file to the repository does not install it.

## Environment

| Variable | Effect |
| --- | --- |
| `GITHUB_TOKEN` | Used for GitHub API lookups, such as finding where a renamed repository or a moved file went. Optional. |
| `NO_COLOR` | Turns colour off. Wins over `FORCE_COLOR`. |
| `FORCE_COLOR` | Set to `1`, `2`, `3` or `true`, turns colour on when stdout is not a terminal, for example in a CI log. |
| `NECRO_DEBUG=1` | Prints the stack trace of an error. |

## Cached results

Results are cached between runs in the user cache folder: `%LOCALAPPDATA%\link-necromancer` on Windows, `~/Library/Caches/link-necromancer` on macOS, and `$XDG_CACHE_HOME/link-necromancer` or `~/.cache/link-necromancer` elsewhere. The cache is never placed inside the scanned repository. When no such folder can be used, the run keeps its cache in memory and says so once. Each run first deletes the cache files that are older than 7 days, the longest time that a result is used.

How long each kind of result is used:

| Result | Used for |
| --- | --- |
| The answer of a page | 24 hours |
| Wayback Machine lookups | 7 days |
| Domain registration lookups (RDAP) | 7 days |
| Name server lookups | 7 days |

There is no option to skip the kept results. If you repaired a page, it is checked again after 24 hours, or at once when you delete the cache folder. Deleting the folder is safe: it holds only results that `necro` can fetch again.

To delete the cache folder:

- Windows (PowerShell): `Remove-Item -Recurse -Force "$env:LOCALAPPDATA\link-necromancer"`
- macOS: `rm -r ~/Library/Caches/link-necromancer`
- Linux: `rm -r ~/.cache/link-necromancer` (or `rm -r "$XDG_CACHE_HOME/link-necromancer"` when `XDG_CACHE_HOME` is set)
