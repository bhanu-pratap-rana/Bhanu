import { describe, expect, it } from "vitest";
import {
  achievements,
  CUE_MAX_CHARS,
  currentRole,
  experience,
  identity,
  getProjectBySlug,
  knowledgeBase,
  projects,
  publications,
  roleOwnBullets,
  roleProjects,
  type ExperienceEntry,
} from "./knowledge";
import { retrieveKnowledge, tokenize } from "./rag";
import { FOOTER_ID, pageSectionIds, sectionLinks, WORK_MORE_ID } from "./site";

describe("knowledge base labels", () => {
  it("gives every tag and alias at least one indexable word", () => {
    // A label made only of stop words ("about", "who", "won") is dropped by
    // the tokenizer, so it can never match and only misleads the reader.
    const dead = knowledgeBase.flatMap((item) =>
      [...item.tags, ...(item.aliases ?? [])]
        .filter((label) => tokenize(label).length === 0)
        .map((label) => `${item.id}: ${label}`),
    );
    expect(dead).toEqual([]);
  });
});

describe("plain 'resume' spelling keeps retrieval working", () => {
  it("still finds the contact note for a visitor who types the accented word", () => {
    expect(retrieveKnowledge("Where can I download his résumé?", 3).map((item) => item.id)).toContain(
      "contact",
    );
    expect(retrieveKnowledge("Can I get his resume?", 3).map((item) => item.id)).toContain("contact");
  });
});

describe("currentRole: the hero's and the link card's role line", () => {
  it("is the resume title at the current employer, without the ministry", () => {
    expect(currentRole).toEqual({
      title: "Technical Assistant / Computer Assistant",
      org: "Kendriya Hindi Sansthan",
      line: "Technical Assistant / Computer Assistant at Kendriya Hindi Sansthan",
      city: "Agra",
    });
  });

  it("comes from the first role still running, in resume order", () => {
    const running = experience.find((role) => role.period.endsWith("Present"));
    expect(running?.title).toContain(currentRole.title);
    expect(running?.org.startsWith(currentRole.org)).toBe(true);
    expect(running?.place.startsWith(currentRole.city ?? "")).toBe(true);
  });
});

describe("identity: the two lines every surface states in the same order", () => {
  it("is what he works as, then the official designation, employer and city", () => {
    expect(identity.positioning).toBe("Applied AI engineer");
    expect(identity.position).toBe(
      "Technical Assistant / Computer Assistant, Kendriya Hindi Sansthan, Agra",
    );
    expect(identity.designation).toBe("Technical Assistant / Computer Assistant");
    expect(identity.summary).toBe(`${identity.positioning}. ${identity.position}.`);
  });

  it("splits line 2 at its comma into designation and place (the hero breaks there)", () => {
    expect(identity.place).toBe("Kendriya Hindi Sansthan, Agra");
    expect(identity.position).toBe(`${identity.designation}, ${identity.place}`);
  });

  it("is explained in the profile note, in both parts", () => {
    const body = knowledgeBase.find((item) => item.id === "profile-summary")?.body ?? "";
    expect(body).toMatch(/works as an applied AI engineer/i);
    expect(body).toMatch(
      /official designation at Kendriya Hindi Sansthan is Technical Assistant \/ Computer Assistant/,
    );
  });

  it("keeps the note id the owner's title correction left behind", () => {
    expect(knowledgeBase.some((item) => item.id === "khs-research-assistant")).toBe(true);
  });
});

describe("note cues: the launcher's 'Ask my copilot · <cue>' suffix", () => {
  it("gives every note a plain-word cue of at most CUE_MAX_CHARS characters", () => {
    expect(CUE_MAX_CHARS).toBe(20);
    const bad = knowledgeBase
      .filter((item) => !item.cue || item.cue.trim() !== item.cue || item.cue.length > CUE_MAX_CHARS)
      .map((item) => `${item.id}: "${item.cue}" (${item.cue?.length})`);
    expect(bad).toEqual([]);
  });

  it("is a phrase, not a sentence: no end punctuation, no question", () => {
    for (const item of knowledgeBase) {
      expect(item.cue, item.id).not.toMatch(/[.!?:;]$/);
    }
  });

  it("names a different thing on every note", () => {
    const cues = knowledgeBase.map((item) => item.cue.toLowerCase());
    expect(new Set(cues).size).toBe(cues.length);
  });
});

describe("the copilot's own note counts the notes", () => {
  const note = knowledgeBase.find((item) => item.id === "this-copilot")!;

  it("states the real number, in the summary and the body", () => {
    expect(note.summary).toContain(`${knowledgeBase.length} hand-written notes`);
    expect(note.body).toContain(`${knowledgeBase.length} hand-written notes`);
  });

  it("leaves no placeholder and no vague count anywhere", () => {
    for (const item of knowledgeBase) {
      expect(item.summary + item.body, item.id).not.toMatch(/\{\{N\}\}|two dozen/);
    }
  });
});

describe("the Voice AI note does not over-claim", () => {
  const note = knowledgeBase.find((item) => item.id === "voice-ai-assistant")!;

  // Worded without the word "Hindi": retrieval scores the whole body, and a
  // sentence naming Hindi would lift this note for Hindi questions, which is
  // exactly where it should not rank (see retrieval-golden.test.ts).
  it("says for the model that only English is documented, without naming Hindi", () => {
    const sentence = "This project does not document support for languages other than English in the notes.";
    expect(note.body).toContain(sentence);
    expect(sentence).not.toMatch(/hindi|हिंदी/i);
  });

  it("is not tagged RAG: the repository passes the document as context, without retrieval", () => {
    expect(note.tags).not.toContain("RAG");
  });
});

describe("note anchors: every 'Go to the section' and citation link lands somewhere", () => {
  // The ids the home page renders: its sections, the rows inside Work and
  // Experience, and the footer's contact line (outside <main>).
  const homeIds = new Set<string>([
    ...pageSectionIds,
    FOOTER_ID,
    WORK_MORE_ID,
    ...projects.filter((project) => project.listed).map((project) => `work-${project.slug}`),
    ...experience.map((role) => role.id),
  ]);

  it("resolves each note's anchor to a section, a row in one, or the footer", () => {
    const dead = knowledgeBase
      .filter((item) => !homeIds.has(item.anchor))
      .map((item) => `${item.id} -> #${item.anchor}`);
    expect(dead).toEqual([]);
  });

  it("keeps the contact note on the footer's contact line", () => {
    expect(knowledgeBase.find((item) => item.id === "contact")?.anchor).toBe(FOOTER_ID);
  });

  it("lists How it works in the section nav, last, before nothing", () => {
    expect(sectionLinks.at(-1)).toEqual({ href: "/#how", label: "How it works" });
  });

  it("links the section nav only to sections the page has (no Contact section)", () => {
    for (const link of sectionLinks) {
      expect(pageSectionIds as readonly string[], link.href).toContain(link.href.replace("/#", ""));
    }
    expect(sectionLinks.map((link) => link.label)).not.toContain("Contact");
  });
});

describe("experience bullets tied to a project", () => {
  it("names only projects that exist", () => {
    const unknown = experience.flatMap((role) =>
      role.bullets
        .filter((bullet) => bullet.project && !getProjectBySlug(bullet.project))
        .map((bullet) => `${role.id}: ${bullet.project}`),
    );
    expect(unknown).toEqual([]);
  });

  it("links each role to the projects its bullets describe, once each, in bullet order", () => {
    const slugs = (id: string) =>
      roleProjects(experience.find((role) => role.id === id)!).map((project) => project.slug);
    expect(slugs("experience-khs")).toEqual(["atal-ai-2-0", "hindi-semantic-search"]);
    expect(slugs("experience-aura")).toEqual(["aura-ai"]);
    expect(slugs("experience-testneo")).toEqual(["api-test-case-generator"]);
    expect(slugs("experience-bytical")).toEqual([]);
  });

  it("shows under 'What I did' only the bullets no project already tells", () => {
    for (const role of experience) {
      expect(roleOwnBullets(role)).toEqual(
        role.bullets.filter((bullet) => !bullet.project).map((bullet) => bullet.text),
      );
    }
    const testneo = experience.find((role) => role.id === "experience-testneo")!;
    expect(roleOwnBullets(testneo)).toEqual([]);
  });

  it("keeps a bullet whose project slug is unknown, so no text silently disappears", () => {
    const role: ExperienceEntry = {
      ...experience[0],
      bullets: [
        { text: "Built a thing.", project: "no-such-project" },
        { text: "Built ATAL AI.", project: "atal-ai-2-0" },
        { text: "Also built ATAL AI tests.", project: "atal-ai-2-0" },
      ],
    };
    expect(roleOwnBullets(role)).toEqual(["Built a thing."]);
    expect(roleProjects(role).map((project) => project.slug)).toEqual(["atal-ai-2-0"]);
  });
});

describe("each award appears once on the page", () => {
  it("does not list a publication's award again under Recognition", () => {
    const awards = publications.flatMap((item) => (item.award ? [item.award] : []));
    expect(awards.length).toBeGreaterThan(0);
    for (const item of achievements) {
      for (const award of awards) {
        expect(award.startsWith(item.title), item.title).toBe(false);
      }
    }
  });
});
