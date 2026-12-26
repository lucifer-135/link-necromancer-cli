import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import NotFound, { metadata } from "../../app/not-found";

describe("not-found page", () => {
  const html = renderToStaticMarkup(<NotFound />);

  it("has exactly one h1 in plain words", () => {
    expect(html.match(/<h1[\s>]/g)).toHaveLength(1);
    expect(html).toContain("There is no page at this address.");
  });

  it("links to the home page", () => {
    expect(html).toContain('href="/"');
    expect(html).toContain("Go to the home page");
  });

  it("says what a scan address looks like", () => {
    expect(html).toContain("/scan/owner/repo");
  });

  it("has no script, button or form, so it works without JavaScript", () => {
    expect(html).not.toMatch(/<(script|button|form)[\s>]/);
  });

  it("has its own title", () => {
    expect(metadata.title).toBe("Page not found · Link Necromancer");
  });
});
