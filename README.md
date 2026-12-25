# Link Necromancer

Links die quietly. Link Necromancer shows what the page said when you linked it, and brings it back.

A link can answer 200 and still be wrong. The domain was sold, the article was replaced by an advertisement, or the address now lands on a home page. The line in your README never changed, so nobody looks at it again, and some readers run the code that the link points at.

Link Necromancer finds links that were hijacked or now show something else. It compares each page with the archived copy nearest the date you added the link, shows you both, and offers the archived copy as the fix. It also reports links that are gone and links that moved.

## Try it

This command needs only Node 24. It checks a real link that a popular interview guide added on 20 September 2017:

```sh
npx link-necromancer check http://blog.gainlo.co/index.php/2015/10/22/8-things-you-need-to-know-before-system-design-interviews/ --linked-at 2017-09-20
```

It reports a vampire, prints the text of the archived article beside the text that is there now, and gives the archived copy as the fix. It exits with code 1 because the link is dangerous. The text that is there now is an advertisement for betting sites.

To check every link in a folder of your own, run the same command there with `scan` instead of `check` and its arguments. The [demo docs](https://github.com/lucifer-135/haunted-docs) have planted links to practise on.

![The then-and-now comparison of the web app. On the left, the archived copy of the page from 11 August 2018: an article about preparing for system design interviews. On the right, the same address on 3 December 2026: the title of a page that advertises betting sites.](docs/images/then-and-now.png)

*The landing page of the web app. A popular interview guide on GitHub linked to this article on 20 September 2017. The line in the guide never changed, and the same address now advertises betting sites. Taken on 4 December 2026.*

## Web app

Open https://link-necromancer-iota.vercel.app and paste a public GitHub repository URL. The app lists every link it finds; the selected link shows what the page said then beside what is there now. The [demo scan](https://link-necromancer-iota.vercel.app/scan/lucifer-135/haunted-docs) needs no typing.

To run it from a clone, use `pnpm --filter @link-necromancer/web dev` and open http://localhost:3000. Scans need two server secrets, described in [apps/web/README.md](apps/web/README.md). Without them the app shows only its saved comparison.

## Compared with lychee

[lychee](https://github.com/lycheeverse/lychee) is a fast link checker written in Rust. It answers a different question: does this address still respond? Link Necromancer asks whether the page is still the one you linked. This table was checked against the documentation of lychee 0.24.2 on 25 December 2026.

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

Use lychee to find broken links quickly in any kind of file, or to check relative links. Use Link Necromancer when a link that still answers could mislead your readers. You can run both on the same repository. We have not measured their speed against each other.

## Surfaces

| Surface | What it does | Details |
|---|---|---|
| `necro` CLI | `scan`, `fix`, `check`, `baseline` and `lock`, with pretty, JSON, SARIF, Markdown and patch output. | [packages/cli/README.md](packages/cli/README.md) |
| GitHub Action | `pr` mode checks the lines a pull request changes. `patrol` mode checks every file and opens a Resurrection pull request with the safe fixes. See it at work in [this pull request](https://github.com/lucifer-135/haunted-docs/pull/1). | [packages/action/README.md](packages/action/README.md) |
| Web app | Shows each finding of a public GitHub repository as a then-and-now comparison. | [apps/web/README.md](apps/web/README.md) |
| MCP server | Gives agents that cite sources the tools `check_link`, `resurrect_link`, `seance` and `scan_path` over stdio. | [packages/mcp/README.md](packages/mcp/README.md) |

## How a verdict is reached

All checks run in `packages/core`. The full rules are in [docs/verdict-rules.md](docs/verdict-rules.md).

1. Extract every http(s) link with its file, line and blame date.
2. Skip reserved names, non-http(s) schemes and blocked addresses without a request.
3. Resolve DNS and RDAP, then fetch through the SSRF guard, which checks the address before connecting and again at each of at most 10 redirect hops.
4. Run the parked, soft-404, fragment and re-registration checks.
5. Compare the page with its entry in links.lock, or with the Wayback snapshot nearest the date the link was added. This step is the séance.
6. Pick the verdict by precedence: vampire, ghost, zombie, wanderer, alive, unknown. A bot wall stays `unknown`.

The verdicts mean:

- **Vampire**: the domain is buyable, changed owner after the link was added, is parked, or redirects to an unrelated or hostile site.
- **Ghost**: the resource is gone (404, 410, DNS NXDOMAIN).
- **Zombie**: the page answers 200 but is dead inside: a soft-404 page, a deep link that now lands on the home page, content that has drifted since the link was added, or a missing `#fragment`.
- **Wanderer**: a permanent redirect or an http-to-https upgrade on the same domain.
- **Unknown**: the site blocked the check or did not answer (403, 429, 999, 5xx, timeout). An unknown link is never counted as dead.

Every finding carries a reason code, a confidence score and an evidence trail, and `necro fix` looks for a verified replacement. Links that are piped to a shell, cloned, installed, loaded as a script or used by a workflow are labelled `Runs code`, listed first, and never fixed automatically. When a dead link has no Wayback Machine capture at all, the output says that there is no record that this page ever existed.

links.lock is a file that `necro lock` writes and you commit. It records each external link with the date it was linked, the page title, a fingerprint of the page and a Wayback snapshot, so drift can be measured even for pages that no archive captured.

## Measured results

| Figure | Value | Command | Date |
|---|---|---|---|
| Census of the 100 most-starred repositories | 172 of 8,855 checked links are dead, in 60 of the 97 repositories that could be scanned. On a second look 13 of the 172 are doubtful, for example API addresses that only answer a POST request. Without them, 56 of 97 repositories still have a dead link. Totals and limits: [tools/census/out/census.md](tools/census/out/census.md). | `pnpm --filter @link-necromancer/census census run` | 2026-12-04 |
| Dead links that are doubtful | 13 of 8,855 checked links in the census (0.15 %) were reported dead but may be alive. | The second look described above | 2026-12-04 |
| Scan time, many hosts | 461 links on 161 hosts: 113 s for the first scan, 35 s for a repeat. The goal is 90 s for 500 links. | `necro scan --no-seance` | 2026-12-04 |
| Scan time, one host | 689 links, nearly all on GitHub: 346 s for the first scan, 27 s for a repeat. Requests to one host are paced on purpose. | `necro scan --no-seance` | 2026-12-04 |

## Limits

- Bot walls (403, 429, 999, 5xx, timeout) give `unknown`, so a link behind one is not judged.
- The séance needs a Wayback capture or an entry in links.lock. Without either, drift is not measured.
- The `namespace-available` reason (a GitHub owner name that no longer exists) is always unverified.
- In the Action's shallow clones, lines from the oldest fetched commit have no blame date, so the séance and the re-registration check do not run for them.
- The web app accepts public GitHub repositories only, with at most 300 files, 1,000 unique URLs and 3 scans per IP address per 10 minutes.

## Contributing

Bug reports, wrong verdicts and pull requests are welcome. [CONTRIBUTING.md](CONTRIBUTING.md) explains the setup, the packages and the checks. Issues labelled [good first issue](https://github.com/lucifer-135/link-necromancer-cli/labels/good%20first%20issue) need no knowledge of the verdict engine. Report security problems privately, as [SECURITY.md](SECURITY.md) describes. Everyone who takes part follows the [code of conduct](CODE_OF_CONDUCT.md).

Development happens in this repository. The command line is published on npm as `link-necromancer`. The Action is published from here too; its [README](packages/action/README.md) has its address and example workflows. [CHANGELOG.md](CHANGELOG.md) lists what changed in each version.

## Licence

Apache-2.0. See [LICENSE](LICENSE).
