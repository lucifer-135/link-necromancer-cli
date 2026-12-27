/**
 * The page for an address the app does not know, such as `/scan/octocat`.
 * Next.js shows it with status 404. Server-rendered only: plain links, no
 * client-side code, so it works with the keyboard and without JavaScript.
 * Same layout and classes as the scan page's message for a name that is not
 * a GitHub repository.
 */

import type { Metadata } from "next";

export const metadata: Metadata = { title: "Page not found · Link Necromancer" };

export default function NotFound() {
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-quote flex-col gap-4 px-4 py-12">
      <a href="/" className="text-sm font-semibold text-ink underline decoration-rule underline-offset-2 hover:decoration-ink">
        Link Necromancer
      </a>
      <h1 className="text-xl text-ink">There is no page at this address.</h1>
      <p className="text-base text-muted">
        A scan page looks like /scan/owner/repo, with the owner and the repository name as GitHub writes them.{" "}
        <a href="/" className="text-ink underline decoration-rule underline-offset-2 hover:decoration-ink">
          Go to the home page
        </a>{" "}
        to scan a repository.
      </p>
    </main>
  );
}
