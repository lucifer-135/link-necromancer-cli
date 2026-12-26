# Verdicts and reason codes

Every checked link gets a **verdict** — the headline result — and a **reason code** explaining how that verdict was reached. Reason codes are stable identifiers: they appear in JSON and SARIF output and are safe to match on in scripts. This page lists every verdict and every reason code in `ReasonCode` (`packages/core/src/verdicts.ts`), grouped by the verdict each code belongs to (`REASON_CODE_VERDICT`), with what to do about each one.

Verdicts have a precedence order, highest first: `vampire` > `ghost` > `zombie` > `wanderer` > `alive` > `unknown`. When several signals apply, the highest-precedence verdict wins.

An `unknown` verdict is never counted as dead: it means the checker could not tell, not that the link is broken, so it never fails a run by itself.

## Verdicts

| Verdict | SARIF level | Meaning | What to do |
| --- | --- | --- | --- |
| `vampire` | error | The link now leads somewhere hostile or unrelated: the domain is available, re-registered, parked, or the page itself was hijacked. Readers should not be sent there. | Remove or replace the link promptly; restore the original from an archive if you still need it. |
| `ghost` | warning | The link is gone: the page or host no longer exists. | Restore from an archive, replace it, or remove it. |
| `zombie` | warning | The link answers, but what it serves is no longer the recorded page. | Review the new content; update or replace the link if it no longer fits. |
| `wanderer` | note | The link permanently moved on the same site, but still leads to the content. | Update the link to the final URL when convenient. |
| `alive` | none | The link still works. | Nothing. |
| `unknown` | none | The check was inconclusive; the site blocked the checker or the request failed transiently. It is never counted as dead. | Re-run the check, or verify manually in a browser. |

## Reason codes

### vampire

| Code | Meaning | What to do |
| --- | --- | --- |
| `domain-available` | The domain is available to register, so anyone could claim it and serve anything from your link. | Remove the link or point it at an archived copy now, before someone registers the domain. |
| `domain-reregistered` | The domain was registered again after the link was recorded, so it may have a new owner. | Check who runs the site now; replace or remove the link unless you trust the new owner. |
| `parked` | The domain now serves a parking page instead of the original content. | Restore the original from an archive, or remove the link. |
| `hostile-redirect` | The link redirects to a destination that also looks parked or like a domain marketplace; an unrelated destination alone is not enough. | Remove the link or point it at an archived copy; do not send readers to the destination. |
| `page-hijacked` | The live page is spam (gambling, adult, pharmacy, payday loans) that its archived copy was not. Reported with confidence 0.9. | Remove or replace the link promptly. |
| `namespace-available` | A GitHub owner name in the link no longer exists, so the name may be open to registration. GitHub blocks the reuse of some names, and this is not verified. Always unverified, with fixed confidence 0.6, and the weakest vampire signal. | Check the name yourself; if it is really gone, update or remove the link. |

Within `vampire`, reason priority is `domain-available`, then `parked`, `hostile-redirect`, `page-hijacked`, `domain-reregistered`, and finally `namespace-available`.

### ghost

| Code | Meaning | What to do |
| --- | --- | --- |
| `http-404` | The server returned HTTP 404 (not found). | Find the page's new location, restore it from an archive, or remove the link. |
| `http-410` | The server returned HTTP 410 (gone). | The owner removed it deliberately; restore from an archive or remove the link. |
| `dns-nxdomain` | The hostname does not resolve (NXDOMAIN). | The host is gone; restore from an archive or remove the link. |
| `connection-refused` | The connection was refused. | Check whether the site is down for good; if it stays refused, restore or remove the link. |

### zombie

| Code | Meaning | What to do |
| --- | --- | --- |
| `soft-404` | The page returned success but its content says the page was not found. | Treat it as gone: find the new location, restore from an archive, or remove the link. |
| `redirect-to-root` | A deep link now redirects to the site root, a common sign the original page is gone. | Link to the specific page if it still exists, otherwise restore or remove. |
| `content-drift` | The text has changed a lot since the link was added; small differences do not count. | Read the new page and keep, update, or remove the link based on whether it still fits. |
| `fragment-missing` | The page exists, but the fragment (`#section`) the link points at is gone. | Update the fragment to a section that exists, or drop it. |

### wanderer

| Code | Meaning | What to do |
| --- | --- | --- |
| `permanent-redirect` | A permanent redirect on the same site leads to the content's new location. | Update the link to the final URL. |
| `https-upgrade` | The link upgrades from http to https. | Update the link to the https URL. |

### alive

| Code | Meaning | What to do |
| --- | --- | --- |
| `ok` | The link works as recorded. | Nothing. |

### unknown

These codes are never counted as dead.

| Code | Meaning | What to do |
| --- | --- | --- |
| `http-403` | The server returned HTTP 403 (forbidden), often bot protection; the link may still work for readers. | Open the link in a browser to verify it manually. |
| `http-429` | The server returned HTTP 429 (rate limited). | Re-run the check later. |
| `http-999` | The server returned the non-standard HTTP 999, used by some sites to block automated requests. | Open the link in a browser to verify it manually. |
| `http-5xx` | The server returned a 5xx error. | Re-run the check later; only act if the error persists. |
| `timeout` | The request timed out. | Re-run the check; investigate only if it keeps timing out. |
| `tls-error` | The TLS handshake or certificate validation failed. | Check the site's certificate; readers will hit the same problem, so fix or remove the link if it persists. |
| `skipped` | The link was not checked, or it was requested but the answer could not be judged. See [Why a link is skipped](#why-a-link-is-skipped). | Verify the link manually if it matters. |

## Why a link is skipped

A `skipped` link is one the tool did not judge. Like every `unknown` result, it is never counted as dead and never fails a run by itself. These are the cases:

- **Not an http or https link.** Links such as `mailto:me@example.com` or `ftp://example.com/file` are found but not requested. Check them by hand if they matter.
- **A reserved name.** Names kept for examples and testing, such as `example.com`, `site.test`, `host.invalid`, `app.localhost` and `localhost`, are never requested. Nothing needs to be done: such a link is meant as a placeholder.
- **A private or internal address.** An IP address in a private, loopback, link-local, shared (CGNAT), multicast or cloud metadata range, such as `http://192.168.1.10/` or `http://127.0.0.1:8080/`, is not requested, and neither is a redirect that leads to one. Check it from a machine that can reach that network.
- **A match for `ignoreUrls`.** A link that matches a pattern in the `ignoreUrls` config list is not requested. Remove or narrow the pattern if you want the link checked.
- **A status without a reason code of its own.** The site answered with a status other than 200, 403, 404, 410, 429, 999 or 5xx, such as 401 (sign-in required) or 400. Open the link in a browser; a page behind a sign-in usually works for readers who have an account.
- **A page that says nothing about the link.** The site answered with a bot challenge page, a redirect ended on a sign-in or consent page, or a GitHub page that only signed-in users can see (such as a repository's stargazers) answered 404. Open the link in a browser to see what readers get.
- **A connection that failed for another reason.** The request failed in a way that has no code of its own, such as a site that closed the connection early. Re-run the check later; look into it only if it keeps happening.

## Reading a result

A result combines one verdict with its reason code. For example, `vampire` with `parked` means the domain now shows a parking page, so the repair should point readers at an archived snapshot or remove the link. `unknown` with `http-403` is not proof the link is dead — it only means the checker could not see the page, so verify it manually before changing anything.
