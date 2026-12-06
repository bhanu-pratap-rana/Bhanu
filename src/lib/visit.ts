// The visit mind: what the visitor has been reading on the home page, and
// when (rarely) the launcher may offer one question about it. Pure and
// clock-free: VisitProvider feeds it time, visibility, the reading line
// (reading-line.ts) and the copilot's state, and keeps it in sessionStorage.
// No tracking, no network, no model calls: a suggestion only prefills a
// question, and only the visitor sends it.

import { experience, knowledgeBase, projects } from "./knowledge";
import { FOOTER_ID, WORK_MORE_ID, pageSectionIds } from "./site";

/** Every budget in one place (the design review's values). */
export const VISIT_BUDGET = {
  /** Visible time past the hero before the first suggestion. */
  FIRST_AFTER_MS: 45_000,
  /** Time a home must have spent on the reading line, the page at rest. */
  DWELL_MS: 8_000,
  /** Scrolling slower than this counts as reading, once REST_MS has passed. */
  REST_PX_PER_S: 50,
  REST_MS: 1_500,
  /** How long a suggestion shows; untouched by then, it was ignored. */
  SHOW_MS: 9_000,
  /** Least time between two suggestions; doubled after each ignore. */
  MIN_GAP_MS: 20_000,
  /** This many ignores silence suggestions for the session. */
  SILENCE_AFTER_IGNORES: 2,
  /** Most suggestions per session: laptop, phone. */
  MAX_WIDE: 3,
  MAX_COMPACT: 2,
  /** Quiet after a failed answer (429, error) or a local-fallback one. */
  SILENT_AFTER_FAILURE_MS: 600_000,
  /** One tick never counts more than this (a laptop waking from sleep). */
  TICK_CAP_MS: 2_000,
} as const;

const B = VISIT_BUDGET;

/* ------------------------------------------------------------------ */
/* Note homes                                                          */
/* ------------------------------------------------------------------ */

/**
 * Every element id on the home page a note can live at (a note's `anchor`):
 * the sections, each listed project's row, 'Smaller public work', each role
 * and the footer's contact line. These are DOM ids that already exist
 * (Work.tsx, Experience.tsx, SiteFooter.tsx); no data attributes needed.
 */
export function homeIds(): string[] {
  return [
    ...new Set<string>([
      ...pageSectionIds,
      ...projects.filter((p) => p.listed).map((p) => `work-${p.slug}`),
      WORK_MORE_ID,
      ...experience.map((role) => role.id),
      FOOTER_ID,
    ]),
  ];
}

const HOMES = new Set(homeIds());

let groups: Map<string, string[]> | null = null;

/**
 * The notes at each home, in knowledge order. Several notes can share one
 * (four on #skills, four on #background): attention on the home fans out
 * to all of them, and suggestions take them in turn.
 */
export function notesByHome(): Map<string, string[]> {
  if (!groups) {
    groups = new Map();
    for (const item of knowledgeBase) {
      const list = groups.get(item.anchor) ?? [];
      list.push(item.id);
      groups.set(item.anchor, list);
    }
  }
  return groups;
}

const NOTE_IDS = new Set(knowledgeBase.map((item) => item.id));

export type Suggestion = {
  noteId: string;
  home: string;
  /** The capsule's suffix: "Ask my copilot · <cue>". */
  cue: string;
  /** The question prefilled into the composer, never sent on its own. */
  prompt: string;
};

export function suggestionFor(noteId: string): Suggestion | null {
  const item = knowledgeBase.find((note) => note.id === noteId);
  return item ? { noteId, home: item.anchor, cue: item.cue, prompt: item.prompt } : null;
}

/* ------------------------------------------------------------------ */
/* State                                                               */
/* ------------------------------------------------------------------ */

export type LiveSuggestion = {
  noteId: string;
  home: string;
  /** When it appeared (wall clock ms). */
  since: number;
  /** Hovered or focused at some point: not an ignore. */
  engaged: boolean;
};

export type VisitState = {
  /** Visible time with the hero gone. */
  pastHeroMs: number;
  /** Per home: time on the reading line, visible, at rest. */
  dwell: Record<string, number>;
  shown: number;
  ignores: number;
  /** Notes already suggested this session. */
  suggested: string[];
  lastHome: string | null;
  lastEndedAt: number | null;
  /** The current least gap (MIN_GAP_MS, doubled per ignore). */
  gapMs: number;
  silentUntil: number;
  live: LiveSuggestion | null;
  /**
   * The latest suggestion the visitor has not used: the copilot's "From
   * your visit" starter, so it is still there when they open it later.
   */
  offer: string | null;
};

export function createVisit(): VisitState {
  return {
    pastHeroMs: 0,
    dwell: {},
    shown: 0,
    ignores: 0,
    suggested: [],
    lastHome: null,
    lastEndedAt: null,
    gapMs: B.MIN_GAP_MS,
    silentUntil: 0,
    live: null,
    offer: null,
  };
}

/** Adds one interval of reading. Nothing counts while the tab is hidden. */
export function tickVisit(
  state: VisitState,
  {
    dtMs,
    visible,
    heroGone,
    atRest,
    home,
  }: {
    dtMs: number;
    visible: boolean;
    heroGone: boolean;
    atRest: boolean;
    /** The home on the reading line (reading-line.ts activeHome). */
    home: string | null;
  },
): VisitState {
  if (!visible) return state;
  const dt = Number.isFinite(dtMs) ? Math.min(B.TICK_CAP_MS, Math.max(0, dtMs)) : 0;
  if (dt === 0) return state;
  const dwell =
    home && atRest ? { ...state.dwell, [home]: (state.dwell[home] ?? 0) + dt } : state.dwell;
  return {
    ...state,
    pastHeroMs: heroGone ? state.pastHeroMs + dt : state.pastHeroMs,
    dwell,
  };
}

/** No more suggestions this session on this kind of device. */
export function silenced(state: VisitState, compact: boolean): boolean {
  return (
    state.ignores >= B.SILENCE_AFTER_IGNORES ||
    state.shown >= (compact ? B.MAX_COMPACT : B.MAX_WIDE)
  );
}

export type SuggestContext = {
  /** Wall clock ms. */
  now: number;
  /** Under 64rem (phones, small tablets). */
  compact: boolean;
  /** The home page, where the homes are. */
  onHome: boolean;
  copilotOpen: boolean;
  /** An answer is on its way. */
  busy: boolean;
  /** An answer finished while closed and waits (the launcher's dot). */
  unseenAnswer: boolean;
  /** The hero (and its core) has fully left the view: heroExit === 1. */
  heroGone: boolean;
  atRest: boolean;
  home: string | null;
  /** A text field has focus. */
  typing: boolean;
  /** Text is selected on the page. */
  selecting: boolean;
  /** The composer holds no draft of the visitor's own. */
  draftEmpty: boolean;
};

/**
 * The suggestion to show now, or null. Every rule must allow it: never while
 * the copilot is open, answering or holding an unseen answer, never with the
 * hero core drawn, never while scrolling, typing or selecting, never over a
 * draft; FIRST_AFTER_MS past the hero, the gap since the last one, quiet
 * after a failure, silent after two ignores or the device's maximum. The
 * home on the line must have DWELL_MS of reading, differ from the last
 * suggested home, and hold a note not suggested yet.
 */
export function pickSuggestion(state: VisitState, ctx: SuggestContext): Suggestion | null {
  if (state.live || silenced(state, ctx.compact)) return null;
  if (
    !ctx.onHome ||
    ctx.copilotOpen ||
    ctx.busy ||
    ctx.unseenAnswer ||
    !ctx.heroGone ||
    !ctx.atRest ||
    ctx.typing ||
    ctx.selecting ||
    !ctx.draftEmpty
  ) {
    return null;
  }
  if (ctx.now < state.silentUntil) return null;
  if (state.pastHeroMs < B.FIRST_AFTER_MS) return null;
  if (state.lastEndedAt !== null && ctx.now - state.lastEndedAt < state.gapMs) return null;
  const home = ctx.home;
  if (!home || home === state.lastHome) return null;
  if ((state.dwell[home] ?? 0) < B.DWELL_MS) return null;
  const noteId = notesByHome()
    .get(home)
    ?.find((id) => !state.suggested.includes(id));
  return noteId ? suggestionFor(noteId) : null;
}

export function startSuggestion(state: VisitState, s: Suggestion, now: number): VisitState {
  return {
    ...state,
    live: { noteId: s.noteId, home: s.home, since: now, engaged: false },
    shown: state.shown + 1,
    suggested: [...state.suggested, s.noteId],
    lastHome: s.home,
    offer: s.noteId,
  };
}

/** Hovered or focused: it was seen, so running out is not an ignore. */
export function engageSuggestion(state: VisitState): VisitState {
  if (!state.live || state.live.engaged) return state;
  return { ...state, live: { ...state.live, engaged: true } };
}

/**
 * accepted: clicked (the offer is used); ignored: ran out untouched (counts
 * toward silence and doubles the gap); engaged: ran out after a hover or
 * focus; cancelled: something else took over (the copilot opened another
 * way, the hero came back, the page changed).
 */
export type SuggestionEnd = "accepted" | "ignored" | "engaged" | "cancelled";

export function endSuggestion(state: VisitState, outcome: SuggestionEnd, now: number): VisitState {
  if (!state.live) return state;
  const ignored = outcome === "ignored";
  return {
    ...state,
    live: null,
    lastEndedAt: now,
    ignores: ignored ? state.ignores + 1 : state.ignores,
    gapMs: ignored ? state.gapMs * 2 : state.gapMs,
    offer: outcome === "accepted" ? null : state.offer,
  };
}

/**
 * Ends a suggestion that has shown SHOW_MS, unless the pointer or focus is
 * on it right now (`holding`): it waits for them to leave.
 */
export function expireSuggestion(state: VisitState, now: number, holding: boolean): VisitState {
  const live = state.live;
  if (!live || holding || now - live.since < B.SHOW_MS) return state;
  return endSuggestion(state, live.engaged ? "engaged" : "ignored", now);
}

/** The visitor used the panel's "From your visit" starter. */
export function takeOffer(state: VisitState): VisitState {
  return state.offer === null ? state : { ...state, offer: null };
}

export function noteFailure(state: VisitState, now: number): VisitState {
  return { ...state, silentUntil: Math.max(state.silentUntil, now + B.SILENT_AFTER_FAILURE_MS) };
}

/** The copilot's last word was an error notice or a local-fallback answer. */
export function isFailedAnswer(message: { kind: string; provider?: string }): boolean {
  if (message.kind === "notice") return true;
  return message.kind === "answer" && (message.provider ?? "").startsWith("local-rag-fallback");
}

/* ------------------------------------------------------------------ */
/* Session storage                                                     */
/* ------------------------------------------------------------------ */

export const VISIT_STORAGE_KEY = "copilot-visit:v1";

/** What is kept between pages of one visit: everything but the live one. */
export function serializeVisit(state: VisitState): Omit<VisitState, "live"> {
  const { live: _live, ...rest } = state;
  void _live;
  return rest;
}

function count(value: unknown): number {
  return typeof value === "number" && Number.isFinite(value) && value > 0 ? Math.floor(value) : 0;
}

/** Rebuilds a stored state, dropping anything malformed or unknown. */
export function reviveVisit(raw: unknown): VisitState {
  const fresh = createVisit();
  if (!raw || typeof raw !== "object") return fresh;
  const r = raw as Record<string, unknown>;
  const dwell: Record<string, number> = {};
  if (r.dwell && typeof r.dwell === "object") {
    for (const [home, ms] of Object.entries(r.dwell as Record<string, unknown>)) {
      if (HOMES.has(home) && count(ms) > 0) dwell[home] = count(ms);
    }
  }
  const suggested = Array.isArray(r.suggested)
    ? r.suggested.filter((id): id is string => typeof id === "string" && NOTE_IDS.has(id))
    : [];
  const gap = count(r.gapMs);
  const ended = r.lastEndedAt;
  return {
    pastHeroMs: count(r.pastHeroMs),
    dwell,
    shown: count(r.shown),
    ignores: count(r.ignores),
    suggested,
    lastHome: typeof r.lastHome === "string" && HOMES.has(r.lastHome) ? r.lastHome : null,
    lastEndedAt: typeof ended === "number" && Number.isFinite(ended) ? ended : null,
    gapMs: gap >= B.MIN_GAP_MS ? gap : B.MIN_GAP_MS,
    silentUntil: count(r.silentUntil),
    live: null,
    offer: typeof r.offer === "string" && NOTE_IDS.has(r.offer) ? r.offer : null,
  };
}
