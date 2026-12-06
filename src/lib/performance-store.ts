// What the 3D core lights while How it works plays its performance:
// HowItWorksSteps writes it, MemoryCore reads it. Its own small module so
// MemoryCore (mounted on every page) does not load the section component,
// its icons, or the retriever pass that builds the frames.
import { useSyncExternalStore } from "react";
import type { PerformanceFrame } from "./scene-state";

/**
 * The frame the 3D core shows, or null. `seq` changes with every new frame,
 * so a frame's ripple is sent exactly once. Held after the last phase until
 * the reading line leaves the section, so the result stays in the side stage
 * while the visitor looks at it.
 */
export type PerformanceView = { frame: PerformanceFrame | null; seq: number };

const SERVER_VIEW: PerformanceView = { frame: null, seq: 0 };
let performanceView: PerformanceView = SERVER_VIEW;
const listeners = new Set<() => void>();

/** Show `frame` in the core (null: none). The same frame twice is one change. */
export function publishPerformance(frame: PerformanceFrame | null): void {
  if (performanceView.frame === frame) return;
  performanceView = { frame, seq: performanceView.seq + 1 };
  listeners.forEach((listener) => listener());
}

export const performanceStore = {
  get: (): PerformanceView => performanceView,
  subscribe(listener: () => void) {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  },
};

export function usePerformance(): PerformanceView {
  return useSyncExternalStore(performanceStore.subscribe, performanceStore.get, () => SERVER_VIEW);
}
