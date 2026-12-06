import { describe, expect, it } from "vitest";
import {
  type CoreStatus,
  type SceneBusState,
  coreCanDock,
  coreInSide,
  coreIsLoading,
  sceneBus,
  sideStageOn,
  sideWordsShown,
} from "./scene-bus";

const ALL: CoreStatus[] = ["pending", "ready", "on", "lost", "off"];

describe("coreIsLoading: the hero shows its 2D stand-in meanwhile", () => {
  it("is loading until the first frame is drawn, and only then", () => {
    expect(ALL.filter(coreIsLoading)).toEqual(["pending", "ready"]);
  });

  it("never claims loading for a core that will not draw or has lost its GPU", () => {
    expect(coreIsLoading("off")).toBe(false);
    expect(coreIsLoading("lost")).toBe(false);
  });

  it("a dockable core may still be loading (ready: renderer up, nothing drawn yet)", () => {
    expect(coreCanDock("ready") && coreIsLoading("ready")).toBe(true);
  });
});

describe("sceneBus: core state fields", () => {
  it("starts loading and not docked (server and first client render agree)", () => {
    const s = sceneBus.get();
    expect(s.core).toBe("pending");
    expect(s.coreLoading).toBe(true);
    expect(s.coreDocked).toBe(false);
  });

  it("keeps coreLoading in step with core on every write", () => {
    for (const core of ALL) {
      sceneBus.set({ core });
      expect(sceneBus.get().coreLoading).toBe(coreIsLoading(core));
    }
    // A write that does not touch `core` leaves it alone.
    sceneBus.set({ core: "on" });
    sceneBus.set({ coreDocked: true });
    expect(sceneBus.get()).toMatchObject({ core: "on", coreLoading: false, coreDocked: true });
    sceneBus.set({ core: "pending", coreDocked: false });
  });
});

describe("the side stage on the bus", () => {
  const box = { left: 1170, top: 253, width: 208, height: 212 };
  const there: SceneBusState = {
    ...sceneBus.get(),
    core: "on",
    coreLoading: false,
    coreDocked: false,
    sideStage: box,
    sideLive: true,
    sideHidden: false,
  };

  it("starts with none: the server render and phones never show one", () => {
    const s = sceneBus.get();
    expect(s.sideStage).toBeNull();
    expect(s.sideLive).toBe(false);
    expect(s.sideHidden).toBe(false);
    expect(coreInSide(s)).toBe(false);
    expect(sideStageOn(s)).toBe(false);
  });

  it("the core is in the side stage once the hero has let go, where there is a stage", () => {
    expect(coreInSide(there)).toBe(true);
    expect(coreInSide({ ...there, sideStage: null })).toBe(false);
    expect(coreInSide({ ...there, sideLive: false })).toBe(false);
  });

  it("not while the visitor has hidden it, nor while the copilot window holds the core", () => {
    expect(coreInSide({ ...there, sideHidden: true })).toBe(false);
    expect(coreInSide({ ...there, coreDocked: true })).toBe(false);
  });

  it("is on (seen there) only once the core has drawn", () => {
    expect(sideStageOn(there)).toBe(true);
    for (const core of ["pending", "ready", "lost", "off"] as const) {
      expect(sideStageOn({ ...there, core })).toBe(false);
      // Staging does not wait for the first frame: it is what causes it.
      expect(coreInSide({ ...there, core })).toBe(true);
    }
    expect(sideStageOn({ ...there, sideHidden: true })).toBe(false);
  });

  it("its words show with it, and its control stays reachable while the visitor has it hidden", () => {
    expect(sideWordsShown(there)).toBe(true);
    const hidden = { ...there, sideHidden: true };
    expect(sideWordsShown(hidden)).toBe(true);
    // Loaded below the hero with the stage hidden, the core never draws: "ready" is enough.
    expect(sideWordsShown({ ...hidden, core: "ready" })).toBe(true);
    // Not hidden, the caption waits for the core it describes.
    expect(sideWordsShown({ ...there, core: "ready" })).toBe(false);
    // Never without a renderer, a stage, or while the hero or the window holds the core.
    for (const core of ["pending", "lost", "off"] as const) {
      expect(sideWordsShown({ ...hidden, core })).toBe(false);
    }
    expect(sideWordsShown({ ...hidden, sideStage: null })).toBe(false);
    expect(sideWordsShown({ ...hidden, sideLive: false })).toBe(false);
    expect(sideWordsShown({ ...hidden, coreDocked: true })).toBe(false);
    expect(sideWordsShown({ ...there, sideLive: false })).toBe(false);
  });
});
