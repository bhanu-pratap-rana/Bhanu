import { describe, expect, it } from "vitest";
import { performanceStore, publishPerformance } from "./performance-store";
import { performanceFrames } from "./scene-state";
import { knowledgeBase, starterQuestions } from "./knowledge";

describe("performance store (HowItWorksSteps writes, MemoryCore reads)", () => {
  const frames = performanceFrames(
    starterQuestions[0].question,
    knowledgeBase.map((item) => item.id),
  );

  it("starts empty and bumps seq once per new frame, so a ripple is sent once", () => {
    expect(performanceStore.get().frame).toBeNull();
    let calls = 0;
    const off = performanceStore.subscribe(() => calls++);
    const start = performanceStore.get().seq;
    publishPerformance(frames[0]);
    publishPerformance(frames[0]);
    expect(performanceStore.get()).toEqual({ frame: frames[0], seq: start + 1 });
    publishPerformance(null);
    expect(performanceStore.get()).toEqual({ frame: null, seq: start + 2 });
    expect(calls).toBe(2);
    off();
    publishPerformance(frames[1]);
    expect(calls).toBe(2);
    publishPerformance(null);
  });
});
