# Support

Thanks for using Link Necromancer. If a link verdict looks wrong or a command fails, this page explains what to check first and where to report it.

## Before opening an issue

1. Read the [README](README.md) and the guides in the [docs folder](docs/), including [what each verdict means](docs/verdicts.md).
2. Make sure you are using the latest version. If you run it with npx, use `npx link-necromancer@latest` so you are not testing an older cached release.
3. Try the example in `examples/haunted-docs` to confirm that your local setup works.
4. Re-run the check once, since a temporary network problem or a site that was briefly unavailable can affect a result.
5. Search the [existing issues](https://github.com/lucifer-135/link-necromancer-cli/issues) to see whether the problem has already been reported.

## Opening an issue

Use the issue form that matches the problem:

- Use the **Wrong verdict** form when a link was classified incorrectly.
- Use the **Bug report** form when a command crashes, fails, or behaves unexpectedly.
- Use the **Feature request** form for a new capability or improvement.

Please include:

- A short summary of the problem and the verdict or result you expected.
- The exact command you ran and the relevant part of `necromancer.config.json`, with tokens and private URLs removed.
- A small example that reproduces the problem, such as one Markdown file or one public link.
- The version of Link Necromancer you used, plus your operating system and Node.js version.
- The full error message or report output, with secrets and private content removed.

Do not paste a domain or a GitHub account name that someone could register in order to take over a link. If the example involves a name like that, describe it without naming it, or replace it with a clearly fictional placeholder.

Please do not post credentials, private documents, or links that require authentication in a public issue.

## Security problems

Do not report security vulnerabilities in a public issue. Follow the guidance in [SECURITY.md](SECURITY.md) instead.

## Contributing

If you would like to work on a fix, see [CONTRIBUTING.md](CONTRIBUTING.md).
