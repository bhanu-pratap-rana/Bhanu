import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { Metadata } from "next";
import { describe, expect, it, vi } from "vitest";

// next/font/google only works inside the Next compiler; the layout's metadata
// is what is under test, not its fonts.
vi.mock("next/font/google", () => {
  const font = () => ({ variable: "font", className: "font", style: {} });
  return { Eczar: font, Schibsted_Grotesk: font, Hind: font };
});

import { identity, projects } from "@/lib/knowledge";
import { buildPersonJsonLd } from "@/lib/person-jsonld";
import { baseOpenGraph, siteName, workAnchorHref } from "@/lib/site";
import { metadata as layoutMetadata } from "./layout";
import { alt as ogAlt } from "./opengraph-image";
import { metadata as homeMetadata } from "./page";
import { generateMetadata as projectMetadata } from "./projects/[slug]/page";
import robots from "./robots";

async function metadataFor(slug: string): Promise<Metadata> {
  return projectMetadata({ params: Promise.resolve({ slug }) });
}

describe("shared Open Graph fields", () => {
  it("baseOpenGraph carries type, site name and locale", () => {
    expect(baseOpenGraph).toEqual({
      type: "website",
      siteName,
      locale: "en_IN",
    });
  });

  it("the root layout spreads baseOpenGraph into its openGraph", () => {
    expect(layoutMetadata.openGraph).toMatchObject(baseOpenGraph);
  });
});

describe("identity pair: what he works as, then the official designation", () => {
  const description = String(layoutMetadata.description);

  it("leads the meta description, the link card and Twitter with the pair, in order", () => {
    expect(description.startsWith(`${identity.positioning}. ${identity.position}.`)).toBe(true);
    expect(layoutMetadata.openGraph?.description).toBe(description);
    expect(layoutMetadata.twitter?.description).toBe(description);
  });

  it("fits a search result snippet (160 characters or fewer), proof and call to action included", () => {
    expect(description.length).toBeLessThanOrEqual(160);
    expect(description).toMatch(/570\+/);
  });

  it("says the copilot is the site's, not 'his', in the description", () => {
    expect(description).toMatch(/Ask the site's copilot\.$/);
    expect(description).not.toMatch(/his copilot/i);
  });

  it("puts both parts in the link card's alt text, in order", () => {
    const first = ogAlt.indexOf(identity.positioning);
    const second = ogAlt.indexOf(identity.position);
    expect(first).toBeGreaterThan(-1);
    expect(second).toBeGreaterThan(first);
  });

  it("keeps the official designation as the JSON-LD jobTitle and the engineer title as the occupation", () => {
    const person = buildPersonJsonLd("https://example.test", "https://example.test/p.jpg");
    expect(person.jobTitle).toBe("Technical Assistant / Computer Assistant");
    expect(person.hasOccupation.name).toBe("Applied AI Engineer");
    expect(person.description).toMatch(/applied AI engineer/i);
    expect(person.description).toContain(identity.designation);
    expect(person.worksFor.map((org) => org.name).join(" ")).toContain("Kendriya Hindi Sansthan");
  });
});

describe("llms.txt", () => {
  const text = readFileSync(join(process.cwd(), "public/llms.txt"), "utf8");

  it("opens with the title line, then the pair in order, then the current roles", () => {
    expect(text.startsWith("# Bhanu Pratap Rana — Applied AI engineer")).toBe(true);
    const first = text.indexOf("applied AI engineer");
    const second = text.indexOf(identity.position);
    const roles = text.indexOf("## Current roles");
    expect(first).toBeGreaterThan(-1);
    expect(second).toBeGreaterThan(first);
    expect(roles).toBeGreaterThan(second);
  });
});

describe("project page metadata", () => {
  const project = projects[0];

  it("keeps the shared Open Graph fields and the OG image", async () => {
    const meta = await metadataFor(project.slug);
    expect(meta.openGraph).toMatchObject({
      ...baseOpenGraph,
      title: project.name,
      description: project.summary,
      url: `/projects/${project.slug}`,
      images: ["/opengraph-image"],
    });
  });

  it("gives the Twitter card the project's own title and description", async () => {
    const meta = await metadataFor(project.slug);
    expect(meta.twitter).toEqual({
      card: "summary_large_image",
      title: project.name,
      description: project.summary,
      images: ["/opengraph-image"],
    });
  });
});

describe("canonical and robots", () => {
  it("the layout sets no canonical, so the 404 page inherits none", () => {
    expect(layoutMetadata.alternates?.canonical).toBeUndefined();
  });

  it("the layout leaves robots to the index/follow default", () => {
    expect(layoutMetadata.robots).toBeUndefined();
  });

  it("the home page declares its own canonical", () => {
    expect(homeMetadata.alternates?.canonical).toBe("/");
  });

  it("robots.txt disallows only the API, so ?q= links can show their canonical", () => {
    const rules = robots().rules;
    const list = Array.isArray(rules) ? rules : [rules];
    expect(list).toHaveLength(1);
    expect(list[0].disallow).toEqual(["/api/"]);
  });
});

describe("workAnchorHref", () => {
  it("points a listed project to its own row", () => {
    expect(workAnchorHref({ slug: "abc", listed: true })).toBe("/#work-abc");
  });

  it("points an unlisted project to the smaller-work line, which has no per-project row", () => {
    expect(workAnchorHref({ slug: "abc", listed: false })).toBe("/#work-more");
  });

  it("every unlisted project falls back to #work-more", () => {
    for (const project of projects.filter((p) => !p.listed)) {
      expect(workAnchorHref(project)).toBe("/#work-more");
    }
  });
});
