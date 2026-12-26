# Link Necromancer

[![npm version](https://img.shields.io/npm/v/link-necromancer)](https://www.npmjs.com/package/link-necromancer)
[![CI](https://github.com/lucifer-135/link-necromancer-cli/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/lucifer-135/link-necromancer-cli/actions/workflows/ci.yml)
[![Node version](https://img.shields.io/node/v/link-necromancer)](#quick-start)
[![Licence](https://img.shields.io/github/license/lucifer-135/link-necromancer-cli)](LICENSE)

Links die quietly. Link Necromancer shows what the page said when you linked it and brings it back.

![The then-and-now comparison of the web app. On the left, the archived copy of the page from 11 August 2018: an article about preparing for system design interviews. On the right, the same address on 3 December 2026: the title of a page that advertises betting sites.](docs/images/then-and-now.png)

*A popular interview guide on GitHub linked to this article on 20 September 2017. The line in the guide never changed, and the same address now advertises betting sites. Taken from the web app on 4 December 2026.*

[Quick start](#quick-start) · [Verdicts](#verdicts) · [GitHub Action](#github-action) · [Web app](#web-app) · [How it works](#how-it-works) · [Compared with lychee](#compared-with-lychee) · [Limits](#limits) · [Contributing](#contributing)

## The problem

A link can answer 200 and still be wrong. The domain was sold, the article was replaced by an advertisement, or the address now lands on a home page. The line in your README never changed, so nobody looks at it again, and some readers run the code that the link points at.

Link Necromancer compares each page with the archived copy nearest the date you added the link, shows you both, and offers the archived copy as the fix. It also reports links that are gone and links that moved.

## Quick start

You need Node 24 or later. Run this in the folder you want to check:

```sh
npx link-necromancer scan
```

For a file that holds the link in the picture, the report is:

```text
Link Necromancer: 1 link problem: 1 vampire.

VAMPIRE (1): someone else may control the domain
  VAMPIRE   guide.md:3:58
            http://blog.gainlo.co/index.php/2015/10/22/8-things-you-need-to-know-before-system-design-interviews/
       now  It redirects to https://gainlo.co/ and now shows gambling content
            that the archived copy did not have; someone else has taken the page
            over. (page-hijacked, 0.90)
       fix  not searched; run necro fix --dry-run to look for one
```

`npx link-necromancer fix --dry-run` looks for the fix and prints it as a diff. Without `--dry-run` it writes the confident fixes into your files.

```diff
-Read [8 things to know before a system design interview](http://blog.gainlo.co/index.php/2015/10/22/8-things-you-need-to-know-before-system-design-interviews/).
+Read [8 things to know before a system design interview](https://web.archive.org/web/20180811204926/http://blog.gainlo.co/index.php/2015/10/22/8-things-you-need-to-know-before-system-design-interviews/).
```

To try it on that link without a file of your own:

```sh
npx link-necromancer check http://blog.gainlo.co/index.php/2015/10/22/8-things-you-need-to-know-before-system-design-interviews/ --linked-at 2017-09-20
```

This prints the archived text beside the text that is there now, and exits with code 1 because the link is dangerous. The [demo docs](https://github.com/lucifer-135/haunted-docs) have more planted links to practise on.

## Verdicts

| Verdict | Meaning |
|---|---|
| **Vampire** | The domain can be bought, changed owner after the link was added, is parked, or redirects to an unrelated or hostile site. |
| **Ghost** | The page is gone: 404, 410, or the name does not resolve. |
| **Zombie** | The page answers 200 but is dead inside: a soft-404 page, a deep link that now lands on the home page, content that has drifted since the link was added, or a missing `#fragment`. |
| **Wanderer** | A permanent redirect, or an http-to-https upgrade, on the same domain. |
| **Unknown** | The site blocked the check or did not answer (403, 429, 999, 5xx, timeout). It is never counted as dead. |

Every finding carries a reason code, a confidence score and its evidence. [docs/verdicts.md](docs/verdicts.md) lists every reason code and what to do about it.

Some links run code: they are piped to a shell, cloned, installed, loaded as a script or used by a workflow. These are labelled `Runs code`, listed first, and never fixed automatically.

## Ways to use it

| Tool | What it is for | Guide |
|---|---|---|
| Command line, `necro` | Check, fix and record links on your own machine or in CI. Reports as text, JSON, SARIF or Markdown. | [packages/cli](packages/cli/README.md) |
| GitHub Action | Check the lines that a pull request changes, or patrol the whole repository on a schedule. | [packages/action](packages/action/README.md) |
| Web app | See each link of a public GitHub repository then and now, with nothing to install. | [apps/web](apps/web/README.md) |
| MCP server | Give agents that cite sources the tools `check_link`, `resurrect_link`, `seance` and `scan_path` over stdio. | [packages/mcp](packages/mcp/README.md) |

### GitHub Action

Save this as a workflow file in `.github/workflows/`. It comments on each pull request that adds or changes a bad link, and fails the check for vampires and ghosts. For a pull request from a fork, the report goes to the job summary instead of a comment.

```yaml
name: Links
on: pull_request

permissions:
  contents: read
  pull-requests: write

jobs:
  links:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
        with:
          fetch-depth: 2
      - uses: lucifer-135/link-necromancer-cli/packages/action@v1
        with:
          mode: pr
          fail-on: ghost
```

You can see it at work in [this pull request](https://github.com/lucifer-135/haunted-docs/pull/1). The second mode, `patrol`, checks every file and opens a Resurrection pull request with the safe fixes. The [guide](packages/action/README.md) has that workflow, the SARIF upload and all inputs.

### Web app

Open https://link-necromancer-iota.vercel.app and paste a public GitHub repository URL. The [demo scan](https://link-necromancer-iota.vercel.app/scan/lucifer-135/haunted-docs) needs no typing. To run the app from a clone, see [its guide](apps/web/README.md).

## How it works

1. Extract every http(s) link with its file, line and blame date.
2. Skip reserved names and blocked addresses without a request.
3. Resolve DNS and RDAP, then fetch the page. The SSRF guard checks the address before connecting and again at each of at most 10 redirect hops.
4. Look for parked domains, soft-404 pages, missing fragments and domains that were registered again.
5. Compare the page with its entry in `links.lock`, or with the Wayback snapshot nearest the date the link was added. This step is the séance.
6. Pick the verdict by precedence: vampire, ghost, zombie, wanderer, alive, unknown.

`necro fix` then looks for a verified replacement. When a dead link has no Wayback Machine capture at all, the output says that there is no record that the page ever existed. The full rules are in [docs/verdict-rules.md](docs/verdict-rules.md).

`links.lock` is a file that `necro lock` writes and you commit. It records each external link with the date it was linked, the page title, a fingerprint of the page and a Wayback snapshot. With it, drift can be measured even for pages that no archive captured.

## Compared with lychee

[lychee](https://github.com/lycheeverse/lychee) is a fast link checker written in Rust. It answers a different question: does this address still respond? Link Necromancer asks whether the page is still the one you linked.

Use lychee to find broken links quickly in any kind of file, or to check relative links. Use Link Necromancer when a link that still answers could mislead your readers. You can run both on the same repository.

| | lychee | Link Necromancer |
|---|---|---|
| What makes a web link good | Its status code: 100 to 103 and 200 to 299 by default. | Its status code, and then the content, the domain and the archived copy. |
| Parked domains, changed owners, replaced pages | Its documentation describes no check for these. | Reported as a vampire or a zombie, with the evidence. |
| Archived copies | `--suggest` proposes one for a broken link. | Compared with the live page, and written into your file by `necro fix` when the confidence is high enough. |
| `#fragment` links | Checked with `--include-fragments`. | Checked by default. |
| Relative links, local files and mail addresses | Checked; mail addresses need `--include-mail`. | Not checked. Only http and https links are. |
| Input | HTML, Markdown, CSS, XML and other text files, and websites. | Markdown, MDX, HTML, `package.json` and GitHub Actions workflows by default. |
| Report formats | Compact, detailed, JSON, JUnit and Markdown. | Terminal, JSON, SARIF, Markdown and patch. |
| What you install | One program with no runtime. | Node 24. |

This table was checked against the documentation of lychee 0.24.2 on 25 December 2026. We have not measured the speed of the two against each other.

## Measured results

| What was measured on 4 December 2026 | Result |
|---|---|
| Dead links in the 100 most-starred repositories | 172 of 8,855 checked links, in 60 of the 97 repositories that could be scanned |
| Links reported dead that may be alive | 13 of the 172, or 0.15 % of all checked links |
| Scan of 461 links on 161 hosts | 113 s for the first scan, 35 s for a repeat |
| Scan of 689 links, nearly all on GitHub | 346 s for the first scan, 27 s for a repeat |

The first two rows come from a census, run with `pnpm --filter @link-necromancer/census census run`. A second look at the 172 dead links found 13 doubtful ones, for example API addresses that only answer a POST request. Without them, 56 of the 97 repositories still have a dead link. Totals and limits are in [tools/census/out/census.md](tools/census/out/census.md).

The scan times are for `necro scan --no-seance`. The goal is 90 s for 500 links. Requests to one host are paced on purpose, which is why the GitHub scan takes longer.

## Limits

- Bot walls (403, 429, 999, 5xx, timeout) give `unknown`, so a link behind one is not judged.
- The séance needs a Wayback capture or an entry in `links.lock`. Without either, drift is not measured.
- The `namespace-available` reason (a GitHub owner name that no longer exists) is always unverified.
- In the Action's shallow clones, lines from the oldest fetched commit have no blame date, so the séance and the re-registration check do not run for them.
- The web app accepts public GitHub repositories only, with at most 300 files, 1,000 unique URLs and 3 scans per IP address per 10 minutes.

## Contributing

Bug reports, wrong verdicts and pull requests are welcome. Issues labelled [good first issue](https://github.com/lucifer-135/link-necromancer-cli/labels/good%20first%20issue) need no knowledge of the verdict engine.

- [CONTRIBUTING.md](CONTRIBUTING.md) explains the setup, the packages and the checks.
- [SECURITY.md](SECURITY.md) says how to report a security problem privately.
- [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md) applies to everyone who takes part.
- [CHANGELOG.md](CHANGELOG.md) lists what changed in each version.

## Licence

Apache-2.0. See [LICENSE](LICENSE).
