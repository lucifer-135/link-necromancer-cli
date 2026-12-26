import type { ResolvingMetadata } from "next";
import { describe, expect, it } from "vitest";
import { generateMetadata } from "../../app/scan/[owner]/[repo]/page";
import { PITCH } from "../../lib/site-metadata";

describe("scan page metadata", () => {
  const images = [{ url: "https://example.org/preview.png" }];
  const parent = Promise.resolve({
    openGraph: { images },
    twitter: { images },
  } as Awaited<ResolvingMetadata>);

  it("uses the repository title in both previews and keeps the layout image", async () => {
    const params = Promise.resolve({ owner: "octocat", repo: "Hello-World" });
    const title = "octocat/Hello-World · Link Necromancer";
    expect(await generateMetadata({ params }, parent)).toMatchObject({
      title,
      openGraph: { title, images, siteName: "Link Necromancer", description: PITCH, type: "website" },
      twitter: { title, images, card: "summary_large_image", description: PITCH },
    });
  });

  it("keeps the site title for an invalid repository name", async () => {
    const params = Promise.resolve({ owner: "-bad-", repo: "x" });
    const title = "Link Necromancer";
    expect(await generateMetadata({ params }, parent)).toMatchObject({
      title,
      openGraph: { title, images },
      twitter: { title, images },
    });
  });
});
