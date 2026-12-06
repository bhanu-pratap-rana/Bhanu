import { describe, expect, it } from "vitest";
import {
  achievements,
  basisLabel,
  certifications,
  education,
  experience,
  moreWork,
  profile,
  projects,
  publications,
  roleOwnBullets,
  skills,
  volunteer,
} from "@/lib/knowledge";
import {
  captionQuote,
  firstPerson,
  PIPELINE_ROW_MAX,
  PIPELINE_WORD_MAX,
  pipelineLabels,
  playButtonLabel,
} from "./display";

describe("firstPerson: the page speaks as 'I', the copilot about 'him'", () => {
  it("maps the resume attributions to first person", () => {
    expect(firstPerson("Key project on his resume")).toBe("Key project on my resume");
    expect(firstPerson("From his resume")).toBe("From my resume");
    expect(firstPerson("From his resume and the public repository")).toBe(
      "From my resume and the public repository",
    );
  });

  it("leaves text without 'his resume' exactly as written", () => {
    for (const text of [
      "Built at Kendriya Hindi Sansthan, since 2025",
      "Personal project",
      "This resume is his", // only the attribution phrase is mapped
    ]) {
      expect(firstPerson(text)).toBe(text);
    }
  });

  it("leaves no third person in any attribution or basis label a visitor reads", () => {
    for (const project of projects) {
      expect(firstPerson(project.attribution), project.slug).not.toMatch(/\bhis\b/i);
    }
    for (const label of Object.values(basisLabel)) {
      expect(firstPerson(label)).not.toMatch(/\bhis\b/i);
    }
  });

  // Everything the home page prints outside copilot output (the notes'
  // bodies are the copilot's, framed as such on project pages).
  it("no visible home-page string says 'his' once attributions are mapped", () => {
    const visible: string[] = [
      profile.statement,
      ...projects
        .filter((project) => project.listed)
        .flatMap((project) => [
          project.name,
          firstPerson(project.attribution),
          project.summary,
          project.stack.join(", "),
          project.note ?? "",
          ...(project.pipeline ?? []).map((step) => step.node),
        ]),
      ...moreWork.map((item) => item.label),
      ...experience.flatMap((role) => [
        role.title,
        role.org,
        role.context ?? "",
        role.period,
        role.type,
        role.place,
        ...roleOwnBullets(role),
      ]),
      ...skills.flatMap((group) => [group.group, ...group.items]),
      ...publications.flatMap((item) => [item.title, item.citation, item.award ?? ""]),
      ...education.flatMap((entry) => [entry.degree, entry.org]),
      ...certifications.flatMap((item) => [item.name, item.issuer]),
      ...achievements.flatMap((item) => [item.title, item.by]),
      volunteer.title,
      volunteer.org,
      volunteer.summary,
    ];
    for (const text of visible) {
      expect(text).not.toMatch(/\bhis\b/i);
    }
  });
});

describe("pipeline diagram labels", () => {
  // Labels wrap to two lines inside the 44px row rather than being cut, so
  // the budget is the longest word (a label's min-content width) and the
  // row's total text, not a per-label character cap.
  it("no pipeline label has a word too long to wrap inside the row", () => {
    const labels = projects.flatMap((project) => pipelineLabels(project));
    expect(labels.length).toBeGreaterThan(0);
    for (const label of labels) {
      for (const word of label.split(/\s+/)) {
        expect(word.length, `${label}: ${word}`).toBeLessThanOrEqual(PIPELINE_WORD_MAX);
      }
    }
  });

  it("each project's row of labels stays within the row budget", () => {
    for (const project of projects) {
      const total = pipelineLabels(project).join("").length;
      expect(total, project.slug).toBeLessThanOrEqual(PIPELINE_ROW_MAX);
    }
  });

  it("is empty for a project without a pipeline", () => {
    expect(pipelineLabels({})).toEqual([]);
  });
});

describe("captionQuote: a question quoted mid-sentence", () => {
  it("drops the question's own closing full stop", () => {
    expect(captionQuote("Summarise Bhanu in 30 seconds: role, experience and location.")).toBe(
      "Summarise Bhanu in 30 seconds: role, experience and location",
    );
    expect(captionQuote("हिंदी में बताइए।")).toBe("हिंदी में बताइए");
    expect(captionQuote("Done.  ")).toBe("Done");
  });

  it("keeps a question mark and text without a closing stop", () => {
    expect(captionQuote("What did he build?")).toBe("What did he build?");
    expect(captionQuote("No stop")).toBe("No stop");
  });
});

describe("playButtonLabel: says what a click does now", () => {
  it("offers to play before the first run", () => {
    expect(playButtonLabel("idle")).toBe("Play the steps");
  });

  it("does not read 'Replay' while a run is still playing", () => {
    expect(playButtonLabel("playing")).toBe("Playing…");
  });

  it("offers a replay once a run has finished", () => {
    expect(playButtonLabel("done")).toBe("Replay");
    expect(playButtonLabel("stopped")).toBe("Replay");
  });
});
