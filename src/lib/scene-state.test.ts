import { describe, expect, it } from "vitest";
import { deriveIndexView, type IndexView } from "./index-view";
import { knowledgeBase, starterQuestions } from "./knowledge";
import { RETRIEVAL_K } from "./rag";
import {
  PERFORMANCE_PHASES,
  PERFORMANCE_REST_MS,
  PERFORMANCE_STEP_MS,
  approach,
  autoPlayAllowed,
  coreGlow,
  demoFrames,
  glowTargets,
  isLit,
  performanceFrames,
  performanceStep,
  sectionTargets,
} from "./scene-state";

const ids = knowledgeBase.map((item) => item.id);

function view(cells: IndexView["cells"], phase: IndexView["phase"]): IndexView {
  return { phase, ids: Object.keys(cells), cells, citedCount: 0 };
}

describe("glowTargets", () => {
  it("is dark everywhere at rest, so the demo owns the idle state", () => {
    const rest = view({ [ids[0]]: { level: 3, pulled: false } }, "rest");
    expect(glowTargets(rest, ids).every((g) => g === 0)).toBe(true);
  });

  it("ranks cited above pulled above match strength", () => {
    const v = view(
      {
        [ids[0]]: { level: 3, pulled: true, cite: 1 },
        [ids[1]]: { level: 3, pulled: true },
        [ids[2]]: { level: 3, pulled: false },
        [ids[3]]: { level: 1, pulled: false },
      },
      "pulled",
    );
    const g = glowTargets(v, ids);
    expect(g[0]).toBe(1);
    expect(g[1]).toBeLessThan(g[0]);
    expect(g[2]).toBeLessThan(g[1]);
    expect(g[3]).toBeLessThan(g[2]);
    expect(g[3]).toBeGreaterThan(0);
    expect(g.slice(4).every((x) => x === 0)).toBe(true);
  });

  it("returns one value per note, in note order", () => {
    const v = view({ [ids[5]]: { level: 2, pulled: false } }, "typing");
    const g = glowTargets(v, ids);
    expect(g).toHaveLength(ids.length);
    expect(g[5]).toBeGreaterThan(0);
  });
});

describe("sectionTargets", () => {
  const anchors = knowledgeBase.map((item) => item.anchor);

  it("lights every note that lives in the section on screen", () => {
    const s = sectionTargets("work", anchors);
    anchors.forEach((anchor, i) => {
      expect(s[i]).toBe(anchor.startsWith("work") ? 1 : 0);
    });
    expect(s.some((x) => x === 1)).toBe(true);
  });

  it("matches an exact anchor too, as on a project page", () => {
    const s = sectionTargets("work-atal-ai-2-0", anchors);
    expect(s.filter((x) => x === 1)).toHaveLength(
      anchors.filter((a) => a === "work-atal-ai-2-0").length,
    );
  });

  it("does not let a prefix leak across sections", () => {
    const s = sectionTargets("work-a", anchors);
    expect(s.every((x) => x === 0)).toBe(true);
  });

  it("is all dark with no section", () => {
    expect(sectionTargets(null, anchors).every((x) => x === 0)).toBe(true);
  });

  // The hero is the core's own stage: a lone cool cell among the demo's
  // marigold there reads as a glitch, not as "the section you are reading".
  it("lights nothing while the hero (#top) is the section on screen", () => {
    expect(anchors).toContain("top");
    expect(sectionTargets("top", anchors).every((x) => x === 0)).toBe(true);
  });
});

describe("demoFrames", () => {
  it("retrieves each starter question with the real retriever", () => {
    const frames = demoFrames(starterQuestions.map((s) => s.question), ids);
    expect(frames).toHaveLength(starterQuestions.length);
    for (const frame of frames) {
      expect(frame.glow).toHaveLength(ids.length);
      expect(frame.count).toBe(frame.glow.filter(isLit).length);
      expect(frame.count).toBeGreaterThan(0);
    }
  });
});

describe("approach", () => {
  it("eases part of the way toward the target while motion is on", () => {
    const next = approach(0, 1, 6, 1 / 60);
    expect(next).toBeGreaterThan(0);
    expect(next).toBeLessThan(1);
  });

  it("does not move without elapsed time", () => {
    expect(approach(0.2, 1, 6, 0)).toBe(0.2);
  });

  it("lands on the target at once with motion off, so pausing never animates", () => {
    expect(approach(0, 1, 6, 1 / 60, true)).toBe(1);
    expect(approach(3.2, 0.6, 3, 0, true)).toBe(0.6);
  });
});

describe("coreGlow", () => {
  const rest = view({}, "rest");
  const demo = ids.map((_, i) => (i === 0 ? 0.62 : 0));

  it("plays the idle demo at rest while the hero is showing it", () => {
    expect(coreGlow(rest, ids, demo, true)).toEqual(demo);
  });

  it("is dark at rest anywhere the demo is not showing, so a page's own note leads", () => {
    const g = coreGlow(rest, ids, demo, false);
    expect(g).toHaveLength(ids.length);
    expect(g.every((x) => x === 0)).toBe(true);
  });

  it("follows the copilot, not the demo, once something is asked", () => {
    const asked = view({ [ids[3]]: { level: 3, pulled: true, cite: 1 } }, "pulled");
    for (const showing of [true, false]) {
      const g = coreGlow(asked, ids, demo, showing);
      expect(g[3]).toBe(1);
      expect(g[0]).toBe(0);
    }
  });

  it("is unchanged when no performance is given", () => {
    expect(coreGlow(rest, ids, demo, true, null)).toEqual(coreGlow(rest, ids, demo, true));
    expect(coreGlow(rest, ids, demo, false, null)).toEqual(coreGlow(rest, ids, demo, false));
  });

  // Below the hero (and in the side stage) the demo is held dark; the
  // How-it-works performance is the visitor's own, so it shows there.
  it("shows a running performance where the demo is held dark", () => {
    const performance = ids.map((_, i) => (i === 4 ? 0.8 : 0));
    expect(coreGlow(rest, ids, demo, false, performance)).toEqual(performance);
    expect(coreGlow(rest, ids, demo, true, performance)).toEqual(performance);
  });

  it("lets a running performance lead over an earlier answer, for the few seconds it plays", () => {
    const asked = view({ [ids[3]]: { level: 3, pulled: true, cite: 1 } }, "pulled");
    const performance = ids.map((_, i) => (i === 7 ? 1 : 0));
    const g = coreGlow(asked, ids, demo, false, performance);
    expect(g[7]).toBe(1);
    expect(g[3]).toBe(0);
    expect(g).toHaveLength(ids.length);
  });
});

describe("performanceFrames", () => {
  const question = starterQuestions[0].question;
  const frames = performanceFrames(question, ids);
  const lit = (glow: number[]) => glow.flatMap((g, i) => (g > 0 ? [ids[i]] : []));

  it("acts out the four phases in order: preview, pulled, cited, ripple", () => {
    expect(PERFORMANCE_PHASES).toEqual(["preview", "pulled", "cited", "ripple"]);
    expect(frames.map((f) => f.phase)).toEqual([...PERFORMANCE_PHASES]);
    for (const frame of frames) expect(frame.glow).toHaveLength(ids.length);
  });

  it("previews with the real retriever, at match strength, as typing does in the copilot", () => {
    const preview = deriveIndexView({ draft: "", preview: question, questions: [], restQuestion: question });
    expect(frames[0].glow).toEqual(glowTargets(preview, ids));
    expect(lit(frames[0].glow).length).toBeGreaterThan(0);
    expect(Math.max(...frames[0].glow)).toBeLessThan(0.8);
  });

  it("keeps the same notes through every phase, never more than the retriever's k", () => {
    const set = lit(frames[0].glow);
    expect(set.length).toBeLessThanOrEqual(RETRIEVAL_K);
    for (const frame of frames) expect(lit(frame.glow)).toEqual(set);
  });

  it("pulls every kept note at the pulled level, then numbers them at the cited level", () => {
    expect(frames[1].glow.filter(isLit).every((g) => g === 0.8)).toBe(true);
    expect(frames[2].glow.filter(isLit).every((g) => g === 1)).toBe(true);
    const cited = frames[2].view.ids.map((id) => frames[2].view.cells[id].cite);
    expect(cited).toEqual(cited.map((_, i) => i + 1));
    expect(frames[2].view.citedCount).toBe(cited.length);
  });

  it("ripples once, on the last phase only, from the numbered notes", () => {
    expect(frames.slice(0, 3).every((f) => f.rippleIds.length === 0)).toBe(true);
    expect(frames[3].rippleIds).toEqual(frames[2].view.ids);
    expect(frames[3].glow).toEqual(frames[2].glow);
  });

  it("has a view for the 2D lattice that lights the same cells as the core", () => {
    for (const frame of frames) {
      expect(frame.view.phase).not.toBe("rest");
      expect(glowTargets(frame.view, ids)).toEqual(frame.glow);
    }
  });

  it("stays dark, with no ripple, for a question nothing matches", () => {
    const none = performanceFrames("zzqx vbnm", ids);
    expect(none).toHaveLength(PERFORMANCE_PHASES.length);
    for (const frame of none) {
      expect(frame.glow.every((g) => g === 0)).toBe(true);
      expect(frame.rippleIds).toEqual([]);
    }
  });
});

describe("performanceStep", () => {
  it("advances one phase per step and ends after the last", () => {
    expect(performanceStep(0)).toBe(0);
    expect(performanceStep(PERFORMANCE_STEP_MS - 1)).toBe(0);
    expect(performanceStep(PERFORMANCE_STEP_MS)).toBe(1);
    expect(performanceStep(PERFORMANCE_STEP_MS * 4 - 1)).toBe(3);
    expect(performanceStep(PERFORMANCE_STEP_MS * 4)).toBe(4);
    expect(performanceStep(PERFORMANCE_STEP_MS * 40)).toBe(4);
  });

  it("starts at the first phase for a clock that went backwards or junk", () => {
    expect(performanceStep(-50)).toBe(0);
    expect(performanceStep(Number.NaN)).toBe(0);
  });

  it("uses the reviewer's pace: 4 steps of 1.4 s, after 1.5 s at rest", () => {
    expect(PERFORMANCE_STEP_MS).toBe(1400);
    expect(PERFORMANCE_REST_MS).toBe(1500);
  });
});

describe("autoPlayAllowed", () => {
  const ok = {
    sideStageOn: true,
    motionOff: false,
    played: false,
    copilotOpen: false,
    onLine: true,
  };

  it("plays by itself only with the side stage on, motion allowed, once, on the line", () => {
    expect(autoPlayAllowed(ok)).toBe(true);
  });

  it("never plays by itself otherwise: the button is the only way in", () => {
    expect(autoPlayAllowed({ ...ok, sideStageOn: false })).toBe(false);
    expect(autoPlayAllowed({ ...ok, motionOff: true })).toBe(false);
    expect(autoPlayAllowed({ ...ok, played: true })).toBe(false);
    expect(autoPlayAllowed({ ...ok, copilotOpen: true })).toBe(false);
    expect(autoPlayAllowed({ ...ok, onLine: false })).toBe(false);
  });
});
