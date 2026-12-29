# Changelog

All notable changes to this project are listed here. The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and versions follow [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

## [1.0.11] - 2026-12-27

### Added

- A JSON Schema for `necromancer.config.json`. With its address in `$schema`, an editor completes the keys and marks wrong values. (#208)
- The address after `deno run` and `deno install` is checked, and is found as code that is installed. (#198)

### Changed

- The first line of the report counts links that were not checked apart from links that could not be decided. (#255)
- The guide of the command line tool explains each field of the JSON report. (#203)

### Fixed

- In `package.json`, an address with parentheses in the text of `author`, `contributors` or `maintainers` is read as a whole. Before, it was left out. (#256)
- The web app says "This repository has no files to scan" when a scan finds no file to read. Before, it said "No links found in 0 files". (#253)
- In the web app, Escape or a click outside the Export menu closes it. (#249)

## [1.0.10] - 2026-12-27

### Added

- The address after `dnf install`, `yum install` and `rpm` with `-i`, `-U` or `-F` is checked, and is found as code that is installed. (#199)
- A download that is run inside `powershell -c "…"` or `pwsh -c "…"`, as in `irm … | iex`, is found as a command that runs code. (#200)
- A download that is run with `ruby -e`, `node -e`, `php -r` or `perl -e`, as in `ruby -e "$(curl …)"`, is found as a command that runs code. (#201)
- During `necro scan`, a line on stderr shows how many links are checked so far. It appears only when stderr is a terminal. (#205)
- `.asciidoc` files are read like `.adoc` files. The command line tool reads them when you name the file or add the pattern to `include`; the MCP server and the web app read them by default. (#179)
- The web app reads GitHub Actions workflow files and checks the repository behind each `uses:` line. (#209)
- The web app shows a page with a link to the home page for an address that does not exist. (#204)

### Changed

- `necro <command> --help` prints the usage and the flags of that command only. `necro --help` still prints everything. (#187)
- The guide of the command line tool says how long cached results are kept, and how to delete them. (#225)

### Fixed

- `necro check` refuses an http or https address that is not valid, names it, and exits with code 2. (#193)
- When you give an address to `necro scan`, the error points to `necro check`. (#194)
- The MCP server reads a file that you name when its extension is in upper case, such as `GUIDE.ADOC`. (#179)
- The title and the commit message of a Resurrection pull request say "1 link restored". Before, they said "1 links restored". (#192)
- The web app says "1 link" when a scan of one link ends. (#226)
- The web app stops its checks when the visitor leaves the page. Before, the checks sometimes went on. (#245)

## [1.0.9] - 2026-12-26

### Added

- A download that is run with `eval "$(curl …)"`, `source <(curl …)` or `. <(curl …)` is found as a command that runs code. (#155)
- The address after `-f` or `--filename` of `kubectl apply` and `kubectl create` is checked, and is found as code that is installed. (#156)
- In `package.json`, a dependency that is installed from an http, https or `git+http(s)` address is checked, and is found as code that is installed. (#158)
- In `package.json`, the short forms of `repository`, `owner/repo` and `github:owner/repo`, are checked as GitHub addresses. (#172)
- Each rule in the SARIF report has a `helpUri` that points to its verdict in `docs/verdicts.md`. (#171)
- The web app has a `robots.txt` that asks crawlers to stay away from scan pages. (#165)

### Changed

- When a file that you name on the command line matches a pattern in `exclude`, `necro` says on stderr that it skipped the file. (#170)
- The guide of the command line tool explains how to check `.txt`, `.rst` and AsciiDoc files. (#166)
- The guide of the MCP server lists the error codes and the limits. (#168)
- `docs/verdicts.md` lists each case in which a link is `skipped`, and what you can do. (#163)

### Fixed

- In the web app, the link preview of a scan page names the repository. Before, it said "Link Necromancer" for every repository. (#169)
- The web app writes "1 decided link is kept below" when a scan stops after one result. (#167)

## [1.0.8] - 2026-12-26

### Added

- `FORCE_COLOR` set to `1`, `2`, `3` or `true` turns colour on when stdout is not a terminal, for example in a CI log. `NO_COLOR` still turns it off. (#151)
- Programs with the version in the name, such as `python3.12`, `php8.3` and `pip3.12`, are found as programs that run or install the address in a command. (#153)
- A command that goes on after a line that ends with `|` is read as one command, so `curl … |` with `bash` on the next line is found as a command that runs code. (#154)

### Changed

- `necro scan --output` names the file on stderr after the report is written. (#149)
- `necro fix`, `necro baseline` and `necro lock` say on stderr when there is no file to read, as `necro scan` does. (#152)
- `necro fix` prints the line about skipped fixes only when at least one fix was skipped. (#147)
- When the ref of `--changed-since` cannot be found, the error names the option and the ref. (#150)

### Fixed

- `necro scan` prints the note about occurrences that the baseline hides once. Before, a report in the terminal had it twice. (#148)
- The web app says that the archive was slow or unavailable when the Wayback Machine does not answer for a page that is still online. Before, it said that there was no archived copy near the date of the link. (#146)
- In the web app, a scan address that does not name a GitHub repository answers with status 404. Before, it answered 200. (#145)

## [1.0.7] - 2026-12-26

### Fixed

- When the Wayback Machine refuses or drops a connection, the request is made again, at most twice. Before, one failed connection skipped the comparison with the archived copy, so a page that someone else had taken over could be reported as a redirect to the home page. (#142)
- When the Wayback Machine still does not answer, every report says that the page was not compared with an archived copy. The JSON report has it as `seanceNotRun` in the evidence. (#142)

## [1.0.6] - 2026-12-26

### Added

- Each address in the `srcset` of an `<img>` or `<source>` element is checked. (#129)
- In `package.json`, the address in the short form of a person, as in `"author": "Octo Cat (https://example.com)"`, is checked. (#111)
- A download that is piped to `php` is found as a command that runs code. (#128)
- An address that is installed with `python -m pip install`, also with `python3` or `py`, is found as a command that runs code. (#110)

### Changed

- `necro scan` says on stderr when there is no file to read, and names the file types that it reads by default. (#125)
- `necro fix` prints `Nothing to fix.` when there is no link problem. When link problems have no known replacement, it says how many. Before, it printed `Patched 0 files.` and a line about 0 skipped fixes in both cases. `necro fix --dry-run` makes the same difference. (#112, #113, #122)

### Fixed

- In Markdown, the address in an HTML tag without quotes, as in `<a href=https://example.org/a>text</a>`, ends at the `>`. Before, the first word of the text was read as part of the address, so a working link could be reported as dead.
- In an AsciiDoc table, an address ends at the next cell. Before, the start of the next cell was read as part of the address, and a row with two addresses lost both.
- When a site answers with a status that does not decide the verdict, such as 401, the report names the status. Before, it said that the link was not checked. (#124)
- `necro scan --output` refuses a folder before the scan starts. Before, the whole scan ran first and ended with an unexpected error. (#127)
- `necro check --linked-at` refuses a date that is more than one day in the future. (#126)

## [1.0.5] - 2026-12-26

### Added

- `necro --version` (or `-V`) prints the version number. (#15)
- `necro check --format json` prints the result and its fixes as JSON. (#79)
- In `package.json`, the `url` of the author and of each contributor and maintainer is checked. (#76)
- Links in `<track>`, `<input type="image">` and SVG `<image href>` elements are checked. (#87)
- The warning about an unknown key in the config file suggests the known key that is closest to it. (#84)

### Changed

- Links that were never requested, such as reserved names, private addresses and ignored links, have their own group in the report of `necro scan` and in the Action's comment. Before, they were listed with the links that a site blocked. (#17, #54)

### Fixed

- `necro fix` replaces a file only after the new version is written completely, so an interruption does not leave a half-written file. (#53)
- Files with an upper-case extension, such as `GUIDE.MD`, are scanned by default. (#86)
- In AsciiDoc files, the label after an address, as in `https://example.com/page[Docs]`, is no longer read as part of the address. (#77)
- In AsciiDoc files, a link to the front page of a site that answers 404 is reported as dead, as it is in Markdown. (#88)
- In plain text files, an address ends before Chinese and Japanese punctuation such as `。` and `」`. (#85)
- `necro check` asks for a full address when `https://` is missing, and suggests it. Before, `nodejs.org` was reported as skipped. (#52, #83)
- When two fixes have the same confidence, the one that is safe to apply comes first in the Markdown report and in `necro check`. (#45, #82)
- In the web app, the repository field gets the focus back after an address is rejected. (#80)

## [1.0.4] - 2026-12-26

### Fixed

- `necro` deletes its cache files that are older than 7 days. Before, the result of a link that was not checked again stayed on the disk forever.
- `necro` no longer creates an empty cache folder inside the scanned repository when the repository is reached through a link.
- `necro scan --output` checks that the folder of the file exists before the scan starts, and names it when it does not. (#35)
- `necro` says when it skips a file that was named but has a type it does not scan. (#37)

## [1.0.3] - 2026-12-25

### Added

- `.markdown` files are scanned by default.
- Links in `<iframe>`, `<video>`, `<audio>`, `<embed>` and `<object>` elements, and in image maps (`<area>`), are checked.

### Changed

- The npm page and the README show a sample report, a table of commands or tools, and a short GitHub Action workflow.
- Links that wait for one slow site no longer hold back the checks of other sites.

### Fixed

- A file that is nested too deeply for its parser is searched for plain URLs. Before, its links were left out without a message, `lock-check` in the Action failed with an error, and `scan_path` in the MCP server failed for the whole folder.
- A selected file that cannot be read as text, such as a UTF-16 file, is named in a warning.
- The `pr` mode of the Action and `--changed-since` also check a changed file that `.gitattributes` marks as binary.
- `fix.style: "annotate"` no longer breaks the link around a badge.

## [1.0.2] - 2026-12-25

### Added

- A code of conduct, and a page that explains each verdict and reason code.

### Changed

- The Action is now used as `lucifer-135/link-necromancer-cli/packages/action@v1`. The old address stays at 1.0.0.

### Fixed

- `necro fix --dry-run` says on stderr when there is nothing to fix.

### Security

- `domutils` 4.1.2 and `hono` 4.13.28 replace versions with known vulnerabilities. No way to reach them through Link Necromancer was found.

## [1.0.1] - 2026-12-25

The first version on npm.

### Added

- `pnpm pack:cli` builds the CLI as the npm package `link-necromancer`, with a README, a licence and links to this repository. The command is still `necro`.
- Contributing guide, security policy, changelog, issue forms and a pull request template.
- A comparison with lychee in the README.

### Changed

- The packed file is named `link-necromancer-<version>.tgz`. It was `link-necromancer-cli-<version>.tgz`.

### Fixed

- With git 2.43.0, the version in Ubuntu 24.04, a scan could not read the date of any link. It then skipped the comparison with the archived copy and did not say so.
- The Action's `lock-check` no longer asks for a `links.lock` entry for `localhost` and other internal addresses. `necro lock` never records them, so the check could not pass.
- The example workflows in the Action's README are valid YAML.
- The CLI's README gives the command that runs the v1 release. It said that the package had to be built from source.

## [1.0.0] - 2026-12-04

First release. The file `link-necromancer-cli-1.0.0.tgz` and the Action's `v1` tag are in the [lucifer-135/link-necromancer](https://github.com/lucifer-135/link-necromancer) repository.

### Added

- The command line tool in one file. It installs no other packages and runs no install scripts.
- The GitHub Action, used as `lucifer-135/link-necromancer/packages/action@v1`.
- The web app and the MCP server, as source code.

[Unreleased]: https://github.com/lucifer-135/link-necromancer-cli/commits/main
[1.0.11]: https://github.com/lucifer-135/link-necromancer-cli/releases/tag/v1.0.11
[1.0.10]: https://github.com/lucifer-135/link-necromancer-cli/releases/tag/v1.0.10
[1.0.9]: https://github.com/lucifer-135/link-necromancer-cli/releases/tag/v1.0.9
[1.0.8]: https://github.com/lucifer-135/link-necromancer-cli/releases/tag/v1.0.8
[1.0.7]: https://github.com/lucifer-135/link-necromancer-cli/releases/tag/v1.0.7
[1.0.6]: https://github.com/lucifer-135/link-necromancer-cli/releases/tag/v1.0.6
[1.0.5]: https://github.com/lucifer-135/link-necromancer-cli/releases/tag/v1.0.5
[1.0.4]: https://github.com/lucifer-135/link-necromancer-cli/releases/tag/v1.0.4
[1.0.3]: https://github.com/lucifer-135/link-necromancer-cli/releases/tag/v1.0.3
[1.0.2]: https://github.com/lucifer-135/link-necromancer-cli/releases/tag/v1.0.2
[1.0.1]: https://github.com/lucifer-135/link-necromancer-cli/releases/tag/v1.0.1
[1.0.0]: https://github.com/lucifer-135/link-necromancer/releases/tag/v1
