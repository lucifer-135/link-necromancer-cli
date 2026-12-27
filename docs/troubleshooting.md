# Troubleshooting

This guide covers common problems when using link-necromancer-cli to find links that were hijacked or now show different content, and to recover the original page where possible.

## Installation or command lookup fails

Confirm that Node.js and pnpm are installed and available on your `PATH`. From the repository root, install workspace dependencies with pnpm and check `package.json` for the available scripts. Open a new terminal after changing your `PATH`.

## Configuration is not loaded

Check that `necromancer.config.json` is valid JSON and that you are running the command from the directory the tool expects. Compare your file with the examples in the repository. Watch for trailing commas, unquoted keys, and paths that are relative to a different working directory.

## A link cannot be fetched

Confirm that the URL is complete and reachable from your network. Check DNS, TLS certificates, proxy settings, and whether the site blocks automated requests or requires authentication. Try the URL in a browser or with a simple HTTP client to separate network problems from tool problems.

## A changed page is not detected

Confirm that the expected original content or lock data is present and current. Dynamic pages, consent screens, regional variants, and A/B tests can change output without a hijack. Test with a small fixture from the `fixtures` directory, then compare the live result with the stored expectation.

## The original page cannot be recovered

Recovery depends on an available archived or otherwise preserved copy. If no copy exists, or access to it is blocked, the tool can report the change but may not be able to restore the content. Keep the reported URL and evidence so the link can be replaced manually.

## Tests fail locally

Install dependencies from a clean state and run the failing test on its own. Check whether the test needs network access or a fixture that has changed. If the failure also happens on an unchanged checkout, report the command and full output.

## Reporting a problem

Search existing issues before opening a new one. Include your operating system, Node.js and pnpm versions, the exact command, a redacted configuration, an example URL that is safe to share, the output you received, and the result you expected. Do not include credentials or private URLs in a public issue.
