# Frequently asked questions

## What does Link Necromancer do?

Link Necromancer finds links that were hijacked, expired or now show
something different from the original page, and helps bring the original
content back. It is aimed at documentation, wikis and other long lived
pages whose external links rot over time.

## How is this different from a normal broken link checker?

A broken link checker usually only reports that a URL returns an error. A
link can return a successful response and still be wrong, for example when
a domain changes hands or a page is replaced. Link Necromancer also looks
for that kind of drift, not just missing pages.

## What is `links.lock`?

The lock file records the expected state of checked links so later runs
can tell what changed. Commit it with your project, review changes to it
in pull requests, and do not edit it by hand unless you know why.

## Which package manager does this repository use?

This is a pnpm workspace. Use pnpm rather than npm or yarn so the
workspace layout and lock file stay consistent. Check `package.json` for
the scripts available in your checkout.

## Will it change my files automatically?

Review the report before applying any fix. A replacement link or restored
page should be checked by a person, because the closest match is not
always the right one for your documentation.

## A link was flagged but looks fine to me. What should I do?

Open the original and current pages side by side and check the title,
author and main content, not just whether the page loads. If the flag is
wrong, open an issue with the URL, what the tool reported and what you
expected, removing any private links first.

## How do I report a problem?

Include your Node.js and pnpm versions, the command you ran, your
configuration with secrets removed, and a small example that reproduces
the problem.
