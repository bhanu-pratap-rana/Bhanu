// What the 3D memory core shows, as plain numbers per note. Pure, so the
// rules are testable without a GPU:
// - glow (warm): the copilot touched the note — would pull, pulled, cited.
// - section (cool): the note lives in the part of the page being read.

import { deriveIndexView, type IndexView } from "./index-view";

const LEVEL_GLOW = [0, 0.28, 0.45, 0.62] as const;
const PULLED_GLOW = 0.8;

/** One glow value (0–1) per note, in `ids` order. Dark at rest. */
export function glowTargets(view: IndexView, ids: string[]): number[] {
  if (view.phase === "rest") return ids.map(() => 0);
  return ids.map((id) => {
    const cell = view.cells[id];
    if (!cell) return 0;
    if (cell.cite) return 1;
    if (cell.pulled) return PULLED_GLOW;
    return LEVEL_GLOW[cell.level];
  });
}

export function isLit(glow: number): boolean {
  return glow > 0;
}

/**
 * The hero's section id. The hero is the core's own stage, where the demo's
 * marigold tells the story; no cool section cell is lit there.
 */
const HERO_SECTION = "top";

/** 1 for every note whose anchor is the active section or inside it (none in the hero). */
export function sectionTargets(active: string | null, anchors: string[]): number[] {
  if (!active || active === HERO_SECTION) return anchors.map(() => 0);
  return anchors.map((anchor) =>
    anchor === active || anchor.startsWith(`${active}-`) ? 1 : 0,
  );
}

/**
 * What the core lights. Once something is asked it follows the copilot
 * everywhere; at rest the idle demo stands in, but only while the hero is
 * showing it, so elsewhere a page's own note is not outshone by a demo.
 * A How-it-works performance (`performance`, one glow per note) is the
 * visitor's own: while it runs it leads, below the hero and in the side
 * stage too, where the demo is held dark.
 */
export function coreGlow(
  view: IndexView,
  ids: string[],
  demoGlow: ArrayLike<number>,
  demoShowing: boolean,
  performance: ArrayLike<number> | null = null,
): number[] {
  if (performance) return ids.map((_, i) => performance[i] ?? 0);
  if (view.phase !== "rest") return glowTargets(view, ids);
  return ids.map((_, i) => (demoShowing ? (demoGlow[i] ?? 0) : 0));
}

/* ------------------------------------------------------------------ */
/* How it works, performed                                              */
/* ------------------------------------------------------------------ */

/**
 * The retrieval acted out with the light channels the core already has, one
 * phase per numbered row of "How the copilot on this page works":
 * 1 preview (your question, matched at strength, as typing lights it in the
 * copilot), 2 pulled (the best k kept), 3 cited (those notes, numbered, as
 * the model is given them), 4 ripple (the answer citing by number).
 */
export const PERFORMANCE_PHASES = ["preview", "pulled", "cited", "ripple"] as const;
export type PerformancePhase = (typeof PERFORMANCE_PHASES)[number];

/** How long each phase holds. */
export const PERFORMANCE_STEP_MS = 1400;
/** How long the section rests on the reading line before it plays by itself. */
export const PERFORMANCE_REST_MS = 1500;
/** sessionStorage: it plays by itself at most once per visit. */
export const PERFORMANCE_PLAYED_KEY = "how-performance-played";

export type PerformanceFrame = {
  phase: PerformancePhase;
  /** What the 2D lattice shows for this phase (never "rest"). */
  view: IndexView;
  /** One glow per note, in `ids` order: glowTargets of `view`. */
  glow: number[];
  /** Notes the core ripples out from as the phase starts (the last phase only). */
  rippleIds: string[];
};

/**
 * The four phases for `question`, through the real retriever; it never calls
 * the model. No model means no real answer, so "cited" marks every note the
 * model would be given, numbered in rank order; a real answer cites some of
 * them.
 */
export function performanceFrames(question: string, ids: string[]): PerformanceFrame[] {
  const preview = deriveIndexView({ draft: "", preview: question, questions: [], restQuestion: question });
  const pulled: IndexView = {
    ...preview,
    phase: "pulled",
    cells: Object.fromEntries(preview.ids.map((id) => [id, { ...preview.cells[id], pulled: true }])),
  };
  const cited: IndexView = {
    ...pulled,
    citedCount: preview.ids.length,
    cells: Object.fromEntries(
      preview.ids.map((id, index) => [id, { ...pulled.cells[id], cite: index + 1 }]),
    ),
  };
  const frame = (phase: PerformancePhase, view: IndexView, rippleIds: string[] = []) => ({
    phase,
    view,
    glow: glowTargets(view, ids),
    rippleIds,
  });
  return [
    frame("preview", preview),
    frame("pulled", pulled),
    frame("cited", cited),
    frame("ripple", cited, [...cited.ids]),
  ];
}

/**
 * The phase index `elapsedMs` into a performance; PERFORMANCE_PHASES.length
 * once it has ended. A clock that went backwards counts as the start.
 */
export function performanceStep(elapsedMs: number, stepMs = PERFORMANCE_STEP_MS): number {
  const count = PERFORMANCE_PHASES.length;
  if (!(elapsedMs > 0)) return 0;
  return Math.min(count, Math.floor(elapsedMs / stepMs));
}

/**
 * Whether the performance may start by itself: the side stage is on (the
 * core is in view beside the steps), motion is allowed, it has not played
 * this visit, the copilot is closed (its window owns the core) and the
 * section is on the reading line. Otherwise only the button plays it.
 */
export function autoPlayAllowed(gate: {
  sideStageOn: boolean;
  motionOff: boolean;
  played: boolean;
  copilotOpen: boolean;
  onLine: boolean;
}): boolean {
  return gate.sideStageOn && !gate.motionOff && !gate.played && !gate.copilotOpen && gate.onLine;
}

/**
 * Frame-rate independent ease toward a target. With motion off it lands on
 * the target at once: pausing or reduced motion must never start a glide.
 */
export function approach(
  current: number,
  target: number,
  rate: number,
  dt: number,
  still = false,
): number {
  if (still) return target;
  return current + (target - current) * (1 - Math.exp(-rate * dt));
}

export type DemoFrame = { question: string; glow: number[]; count: number };

/**
 * The idle demo: each starter question, run through the real retriever, as
 * the core would light it. Computed once; it never calls the model.
 */
export function demoFrames(questions: string[], ids: string[]): DemoFrame[] {
  return questions.map((question) => {
    const view = deriveIndexView({
      draft: "",
      preview: question,
      questions: [],
      restQuestion: question,
    });
    const glow = glowTargets(view, ids);
    return { question, glow, count: glow.filter(isLit).length };
  });
}
