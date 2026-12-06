// Display rules for the sections, kept free of JSX so they can be tested
// (vitest runs .test.ts only).
import type { Project } from "@/lib/knowledge";

/**
 * The page speaks as "I"; the copilot speaks about "Bhanu/he". The owner's
 * data (knowledge.ts) is written for the copilot ("Key project on his
 * resume", "From his resume"), so the components that print an attribution
 * map it to first person here, at display time only. The copilot's notes and
 * prompt keep the third person.
 */
export function firstPerson(text: string): string {
  return text.replace(/\bhis resume\b/g, "my resume");
}

/**
 * Pipeline labels wrap to two lines inside the home diagram's 44px row
 * instead of being cut with an ellipsis, so what must stay small is a
 * label's longest word (its min-content width) and the row's total text.
 */
export const PIPELINE_WORD_MAX = 12;
/** Characters of label text one project's row holds across two lines. */
export const PIPELINE_ROW_MAX = 90;

/** The node labels a project's pipeline diagram shows, in order. */
export function pipelineLabels(project: Pick<Project, "pipeline">): string[] {
  return (project.pipeline ?? []).map((step) => step.node);
}

/**
 * A question quoted inside a sentence ("…question, “X”, through…") without
 * its own closing full stop, so the caption never reads `.”,`. A question
 * mark stays. Display only: the question itself is sent unchanged.
 */
export function captionQuote(question: string): string {
  return question.replace(/[.。।]\s*$/u, "");
}

/** The How it works play button: what a click does at this moment. */
export function playButtonLabel(status: "idle" | "playing" | "done" | "stopped"): string {
  if (status === "idle") return "Play the steps";
  if (status === "playing") return "Playing…";
  return "Replay";
}
