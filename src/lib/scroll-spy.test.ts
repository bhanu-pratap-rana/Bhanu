import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { pageSectionIds, sectionLinks } from "./site";
import { barShown, currentLinkHref, currentSection, sectionOfHome, spiedSectionIds } from "./scroll-spy";

describe("section links", () => {
  it("every link points at a section the home page renders", () => {
    for (const link of sectionLinks) {
      expect(pageSectionIds as readonly string[]).toContain(link.href.slice(2));
    }
  });

  it("include How it works, and no Contact section (the footer line is the contact)", () => {
    expect(sectionLinks.map((link) => link.label)).toContain("How it works");
    expect(sectionLinks.map((link) => link.href as string)).not.toContain("/#contact");
  });
});

describe("scroll-spy: the bar follows the visit's reading-line home", () => {
  it("maps a row home to the section that holds it", () => {
    expect(sectionOfHome("work-hindi-semantic-search", null)).toBe("work");
    expect(sectionOfHome("work-more", null)).toBe("work");
    expect(sectionOfHome("experience-khs", "work")).toBe("experience");
    expect(sectionOfHome("skills", "experience")).toBe("skills");
  });

  it("keeps the previous section for a home outside every section (the footer) or none", () => {
    expect(sectionOfHome("contact", "how")).toBe("how");
    expect(sectionOfHome(null, "skills")).toBe("skills");
    expect(sectionOfHome(null, null)).toBeNull();
  });

  it("gives the hero, which has no link", () => {
    expect(sectionOfHome("top", "work")).toBe("top");
    expect(currentLinkHref(sectionOfHome("top", "work"))).toBeNull();
  });
});

describe("scroll-spy: which section link is current", () => {
  it("watches the page's sections, in page order", () => {
    expect(spiedSectionIds).toEqual(pageSectionIds);
  });

  it("marks the section on the reading line", () => {
    expect(currentSection(["work"], null)).toBe("work");
    expect(currentLinkHref(currentSection(["experience"], "work"))).toBe("/#experience");
  });

  it("keeps the last section while the line crosses the gap between two", () => {
    expect(currentSection([], "skills")).toBe("skills");
  });

  it("takes the later section when two share the line", () => {
    expect(currentSection(["skills", "publications"], null)).toBe("publications");
  });

  it("marks nothing back in the hero, and ignores ids that are not sections", () => {
    expect(currentLinkHref(currentSection(["top"], "work"))).toBeNull();
    expect(currentSection(["work-atal-ai-2-0"], null)).toBeNull();
    expect(currentLinkHref(null)).toBeNull();
  });
});

describe("barShown: the compact bar appears once the hero has left the view", () => {
  it("shows at hero exit 1 and not before", () => {
    expect(barShown(false, 0.99)).toBe(false);
    expect(barShown(false, 1)).toBe(true);
  });

  it("hides only once the hero is clearly back, so it never flickers at the edge", () => {
    expect(barShown(true, 0.99)).toBe(true);
    expect(barShown(true, 0.95)).toBe(true);
    expect(barShown(true, 0.94)).toBe(false);
    expect(barShown(true, 0)).toBe(false);
  });

  it("stays hidden for junk input", () => {
    expect(barShown(false, Number.NaN)).toBe(false);
    expect(barShown(true, Number.NaN)).toBe(false);
  });
});

// The bar must never cover an anchor jump, a skip-link target or focus.
describe("the compact bar and anchor jumps (globals.css)", () => {
  const css = readFileSync(fileURLToPath(new URL("../app/globals.css", import.meta.url)), "utf8");

  it("pads scrolling by the bar's height plus room, and the bar is that tall", () => {
    expect(css).toMatch(/scroll-padding-top:\s*calc\(var\(--bar-h, 0px\) \+ [\d.]+rem\)/);
    expect(css).toMatch(/--bar-h:\s*0px/);
    expect(css).toMatch(/@media \(min-width: 64rem\)\s*\{\s*html\s*\{[^}]*--bar-h:\s*52px/);
    const bar = css.slice(css.indexOf("    .compact-bar {"), css.indexOf("}", css.indexOf("    .compact-bar {")));
    expect(bar).toContain("height: var(--bar-h)");
    expect(bar).toContain("position: fixed");
  });

  it("leaves scroll margins to that one rule: no per-element scroll-margin", () => {
    expect(css).not.toMatch(/scroll-margin-top/);
    const root = fileURLToPath(new URL("..", import.meta.url));
    const dirs = ["components/sections", "components/site", "app/projects/[slug]"];
    for (const dir of dirs) {
      for (const name of readdirSync(join(root, dir))) {
        if (!name.endsWith(".tsx")) continue;
        const source = readFileSync(join(root, dir, name), "utf8");
        expect(source, `${dir}/${name}`).not.toMatch(/scroll-mt-/);
      }
    }
  });
});
