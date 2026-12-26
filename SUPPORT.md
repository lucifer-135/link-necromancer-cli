# Support

Thanks for using Link Necromancer. If a link verdict looks wrong or a command fails, this page explains what to check and what to include in a report.

## Before opening an issue

1. Read the relevant sections of `README.md` and the guides in the `docs` folder, including the verdict documentation.
2. Make sure you are using the latest version of the `main` branch, as link checks and verdict rules change over time.
3. Try the example in `examples/haunted-docs` to confirm that your local setup works.
4. Re-run the check once, since a temporary network problem or a site that was briefly unavailable can affect a result.
5. Search the existing issues to see whether the problem has already been reported.

## Opening an issue

Please include:

- A short summary of the problem and the verdict or result you expected.
- The exact command you ran and the relevant part of `necromancer.config.json`, with tokens and private URLs removed.
- A small example that reproduces the problem, such as one Markdown file or one public link.
- Your operating system, Node.js version, and package manager version.
- The full error message or report output, with secrets and private content removed.

Please do not post credentials, private documents, or links that require authentication in a public issue.

## Security problems

Do not report security vulnerabilities in a public issue. Follow the guidance in `SECURITY.md` instead.
