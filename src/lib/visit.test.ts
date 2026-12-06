import { describe, expect, it } from "vitest";
import { experience, knowledgeBase, projects } from "./knowledge";
import { FOOTER_ID, WORK_MORE_ID, pageSectionIds } from "./site";
import {
  VISIT_BUDGET,
  createVisit,
  endSuggestion,
  engageSuggestion,
  expireSuggestion,
  homeIds,
  isFailedAnswer,
  noteFailure,
  notesByHome,
  pickSuggestion,
  reviveVisit,
  serializeVisit,
  silenced,
  startSuggestion,
  suggestionFor,
  takeOffer,
  tickVisit,
  type SuggestContext,
  type VisitState,
} from "./visit";

const B = VISIT_BUDGET;
const ROW = "work-hindi-semantic-search";

/** A context where everything allows a suggestion. */
function ctx(over: Partial<SuggestContext> = {}): SuggestContext {
  return {
    now: 1_000_000,
    compact: false,
    onHome: true,
    copilotOpen: false,
    busy: false,
    unseenAnswer: false,
    heroGone: true,
    atRest: true,
    home: ROW,
    typing: false,
    selecting: false,
    draftEmpty: true,
    ...over,
  };
}

/** Past the first-suggestion delay with the row read long enough. */
function ready(over: Partial<VisitState> = {}): VisitState {
  return {
    ...createVisit(),
    pastHeroMs: B.FIRST_AFTER_MS,
    dwell: { [ROW]: B.DWELL_MS },
    ...over,
  };
}

describe("note homes", () => {
  it("every note's anchor is a home the page renders", () => {
    const homes = new Set(homeIds());
    for (const item of knowledgeBase) expect(homes.has(item.anchor), item.id).toBe(true);
  });

  it("homes are the sections, the listed project rows, the roles, 'Smaller public work' and the footer", () => {
    const homes = homeIds();
    for (const id of pageSectionIds) expect(homes).toContain(id);
    for (const p of projects) {
      if (p.listed) expect(homes).toContain(`work-${p.slug}`);
      else expect(homes).not.toContain(`work-${p.slug}`);
    }
    for (const role of experience) expect(homes).toContain(role.id);
    expect(homes).toContain(WORK_MORE_ID);
    expect(homes).toContain(FOOTER_ID);
    expect(new Set(homes).size).toBe(homes.length);
  });

  it("groups notes by home, in knowledge order, every note once", () => {
    const groups = notesByHome();
    const all = [...groups.values()].flat();
    expect(all.sort()).toEqual(knowledgeBase.map((item) => item.id).sort());
    // Shared homes fan out: four skills notes live on #skills.
    expect(groups.get("skills")).toEqual(
      knowledgeBase.filter((item) => item.anchor === "skills").map((item) => item.id),
    );
    expect(groups.get("skills")?.length).toBeGreaterThan(1);
  });

  it("a suggestion is the note's own cue and prompt", () => {
    const item = knowledgeBase.find((note) => note.anchor === ROW)!;
    expect(suggestionFor(item.id)).toEqual({
      noteId: item.id,
      home: ROW,
      cue: item.cue,
      prompt: item.prompt,
    });
    expect(suggestionFor("nope")).toBeNull();
  });
});

describe("the budget block", () => {
  it("holds the reviewed values", () => {
    expect(B).toMatchObject({
      FIRST_AFTER_MS: 45_000,
      DWELL_MS: 8_000,
      REST_PX_PER_S: 50,
      REST_MS: 1_500,
      SHOW_MS: 9_000,
      MIN_GAP_MS: 20_000,
      SILENCE_AFTER_IGNORES: 2,
      MAX_WIDE: 3,
      MAX_COMPACT: 2,
      SILENT_AFTER_FAILURE_MS: 600_000,
    });
  });
});

describe("tickVisit", () => {
  const input = { dtMs: 1000, visible: true, heroGone: true, atRest: true, home: ROW };

  it("counts time past the hero and dwell on the home at the line", () => {
    const next = tickVisit(createVisit(), input);
    expect(next.pastHeroMs).toBe(1000);
    expect(next.dwell[ROW]).toBe(1000);
  });

  it("counts nothing while the tab is hidden", () => {
    const state = createVisit();
    expect(tickVisit(state, { ...input, visible: false })).toBe(state);
  });

  it("dwell needs the page at rest and a home; past-hero time needs the hero gone", () => {
    const moving = tickVisit(createVisit(), { ...input, atRest: false });
    expect(moving.dwell[ROW]).toBeUndefined();
    expect(moving.pastHeroMs).toBe(1000);
    const inHero = tickVisit(createVisit(), { ...input, heroGone: false, home: null });
    expect(inHero.pastHeroMs).toBe(0);
    expect(inHero.dwell).toEqual({});
  });

  it("caps a long gap between ticks (a sleeping laptop) and ignores junk", () => {
    expect(tickVisit(createVisit(), { ...input, dtMs: 60_000 }).pastHeroMs).toBe(B.TICK_CAP_MS);
    expect(tickVisit(createVisit(), { ...input, dtMs: Number.NaN }).pastHeroMs).toBe(0);
    expect(tickVisit(createVisit(), { ...input, dtMs: -5 }).pastHeroMs).toBe(0);
  });
});

describe("pickSuggestion", () => {
  it("offers the first note of the home on the line once every rule allows", () => {
    const item = knowledgeBase.find((note) => note.anchor === ROW)!;
    expect(pickSuggestion(ready(), ctx())?.noteId).toBe(item.id);
  });

  it("waits FIRST_AFTER_MS past the hero and DWELL_MS on the row", () => {
    expect(pickSuggestion(ready({ pastHeroMs: B.FIRST_AFTER_MS - 1 }), ctx())).toBeNull();
    expect(pickSuggestion(ready({ dwell: { [ROW]: B.DWELL_MS - 1 } }), ctx())).toBeNull();
  });

  it.each([
    ["the copilot is open", { copilotOpen: true }],
    ["an answer is on its way", { busy: true }],
    ["an answer waits unseen", { unseenAnswer: true }],
    ["the hero core is drawn", { heroGone: false }],
    ["the page is scrolling", { atRest: false }],
    ["the visitor is typing", { typing: true }],
    ["text is selected", { selecting: true }],
    ["the composer holds a draft", { draftEmpty: false }],
    ["this is not the home page", { onHome: false }],
    ["no home is on the line", { home: null }],
  ] as const)("never while %s", (_, over) => {
    expect(pickSuggestion(ready(), ctx(over))).toBeNull();
  });

  it("never while one is live", () => {
    const s = suggestionFor(knowledgeBase.find((n) => n.anchor === ROW)!.id)!;
    const live = startSuggestion(ready(), s, 0);
    expect(pickSuggestion(live, ctx())).toBeNull();
  });

  it("keeps MIN_GAP_MS after the last one ended, doubled after each ignore", () => {
    const other = "work-atal-ai-2-0";
    const base = ready({ dwell: { [ROW]: B.DWELL_MS, [other]: B.DWELL_MS } });
    const s = suggestionFor(knowledgeBase.find((n) => n.anchor === ROW)!.id)!;
    const ended = endSuggestion(startSuggestion(base, s, 0), "engaged", 1000);
    expect(pickSuggestion(ended, ctx({ now: 1000 + B.MIN_GAP_MS - 1, home: other }))).toBeNull();
    expect(pickSuggestion(ended, ctx({ now: 1000 + B.MIN_GAP_MS, home: other }))).not.toBeNull();

    const ignored = endSuggestion(startSuggestion(base, s, 0), "ignored", 1000);
    expect(ignored.gapMs).toBe(2 * B.MIN_GAP_MS);
    expect(
      pickSuggestion(ignored, ctx({ now: 1000 + 2 * B.MIN_GAP_MS - 1, home: other })),
    ).toBeNull();
    expect(
      pickSuggestion(ignored, ctx({ now: 1000 + 2 * B.MIN_GAP_MS, home: other })),
    ).not.toBeNull();
  });

  it("never offers the same home twice in a row, nor a note twice", () => {
    const s = suggestionFor(knowledgeBase.find((n) => n.anchor === ROW)!.id)!;
    const after = endSuggestion(startSuggestion(ready(), s, 0), "engaged", 0);
    expect(pickSuggestion(after, ctx({ now: 10 * B.MIN_GAP_MS }))).toBeNull();

    // A home with several notes offers the next one later.
    const skills = notesByHome().get("skills")!;
    let state = ready({ dwell: { skills: B.DWELL_MS } });
    const first = pickSuggestion(state, ctx({ home: "skills" }))!;
    expect(first.noteId).toBe(skills[0]);
    state = endSuggestion(startSuggestion(state, first, 0), "engaged", 0);
    state = { ...state, lastHome: "elsewhere" };
    expect(pickSuggestion(state, ctx({ home: "skills", now: B.MIN_GAP_MS }))?.noteId).toBe(
      skills[1],
    );
  });

  it("goes silent for the session after two ignores, or after the device's maximum", () => {
    expect(silenced(ready({ ignores: B.SILENCE_AFTER_IGNORES }), false)).toBe(true);
    expect(pickSuggestion(ready({ ignores: 2 }), ctx())).toBeNull();
    expect(pickSuggestion(ready({ shown: B.MAX_WIDE }), ctx())).toBeNull();
    expect(pickSuggestion(ready({ shown: B.MAX_COMPACT }), ctx({ compact: false }))).not.toBeNull();
    expect(pickSuggestion(ready({ shown: B.MAX_COMPACT }), ctx({ compact: true }))).toBeNull();
  });

  it("stays quiet for 10 minutes after a failed or fallback answer", () => {
    const quiet = noteFailure(ready(), 1000);
    expect(pickSuggestion(quiet, ctx({ now: 1000 + B.SILENT_AFTER_FAILURE_MS - 1 }))).toBeNull();
    expect(pickSuggestion(quiet, ctx({ now: 1000 + B.SILENT_AFTER_FAILURE_MS }))).not.toBeNull();
  });
});

describe("a suggestion's life", () => {
  const s = () => suggestionFor(knowledgeBase.find((n) => n.anchor === ROW)!.id)!;

  it("starting counts it, remembers the note and keeps it as the panel's offer", () => {
    const live = startSuggestion(ready(), s(), 5);
    expect(live.live).toMatchObject({ noteId: s().noteId, since: 5, engaged: false });
    expect(live.shown).toBe(1);
    expect(live.suggested).toEqual([s().noteId]);
    expect(live.offer).toBe(s().noteId);
  });

  it("expires after SHOW_MS as an ignore when nobody touched it", () => {
    const live = startSuggestion(ready(), s(), 0);
    expect(expireSuggestion(live, B.SHOW_MS - 1, false)).toBe(live);
    const gone = expireSuggestion(live, B.SHOW_MS, false);
    expect(gone.live).toBeNull();
    expect(gone.ignores).toBe(1);
    expect(gone.lastEndedAt).toBe(B.SHOW_MS);
    // The panel keeps it: a phone visitor who opens later still finds it.
    expect(gone.offer).toBe(s().noteId);
  });

  it("is not an ignore once hovered or focused, and waits while held", () => {
    const live = engageSuggestion(startSuggestion(ready(), s(), 0));
    expect(expireSuggestion(live, B.SHOW_MS * 3, true)).toBe(live);
    const gone = expireSuggestion(live, B.SHOW_MS * 3, false);
    expect(gone.live).toBeNull();
    expect(gone.ignores).toBe(0);
    expect(gone.gapMs).toBe(B.MIN_GAP_MS);
  });

  it("accepting clears the offer; cancelling is neither an ignore nor a use", () => {
    const accepted = endSuggestion(startSuggestion(ready(), s(), 0), "accepted", 10);
    expect(accepted.offer).toBeNull();
    expect(accepted.ignores).toBe(0);
    const cancelled = endSuggestion(startSuggestion(ready(), s(), 0), "cancelled", 10);
    expect(cancelled.offer).toBe(s().noteId);
    expect(cancelled.ignores).toBe(0);
    expect(cancelled.lastEndedAt).toBe(10);
  });

  it("ending or engaging with nothing live changes nothing", () => {
    const state = ready();
    expect(endSuggestion(state, "ignored", 0)).toBe(state);
    expect(engageSuggestion(state)).toBe(state);
    expect(expireSuggestion(state, 1e9, false)).toBe(state);
  });

  it("taking the offer from the panel clears it", () => {
    const state = startSuggestion(ready(), s(), 0);
    expect(takeOffer(state).offer).toBeNull();
  });
});

describe("isFailedAnswer", () => {
  it("is an error notice or an answer from the local fallback", () => {
    expect(isFailedAnswer({ kind: "notice" })).toBe(true);
    expect(isFailedAnswer({ kind: "answer", provider: "local-rag-fallback" })).toBe(true);
    expect(isFailedAnswer({ kind: "answer", provider: "local-rag-fallback:quota" })).toBe(true);
    expect(isFailedAnswer({ kind: "answer", provider: "groq:llama" })).toBe(false);
    expect(isFailedAnswer({ kind: "answer", provider: "guard" })).toBe(false);
    expect(isFailedAnswer({ kind: "question" })).toBe(false);
  });
});

describe("session storage round trip", () => {
  it("keeps the counters, drops the live suggestion", () => {
    const s = suggestionFor(knowledgeBase.find((n) => n.anchor === ROW)!.id)!;
    const state = noteFailure(startSuggestion(ready(), s, 0), 50);
    const back = reviveVisit(JSON.parse(JSON.stringify(serializeVisit(state))));
    expect(back).toEqual({ ...state, live: null });
  });

  it("rebuilds a clean state from junk and drops unknown ids", () => {
    expect(reviveVisit(null)).toEqual(createVisit());
    expect(reviveVisit("x")).toEqual(createVisit());
    const back = reviveVisit({
      pastHeroMs: -4,
      dwell: { [ROW]: 900, nowhere: 5, skills: "a" },
      shown: 1.7,
      ignores: Number.POSITIVE_INFINITY,
      suggested: ["atal-ai", "ghost", 3],
      lastHome: 7,
      lastEndedAt: "soon",
      gapMs: 1,
      silentUntil: null,
      offer: "ghost",
      live: { noteId: "atal-ai" },
    });
    expect(back).toEqual({
      ...createVisit(),
      dwell: { [ROW]: 900 },
      shown: 1,
      suggested: knowledgeBase.some((n) => n.id === "atal-ai") ? ["atal-ai"] : [],
    });
  });
});
