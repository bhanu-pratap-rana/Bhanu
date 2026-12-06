"use client";

import { Play, RotateCcw } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { useChat } from "@/components/chat/ChatProvider";
import { useVisit, visitStore } from "@/components/chat/VisitProvider";
import { sideStageOn, useSceneBus } from "@/components/scene/scene-bus";
import { knowledgeBase, starterQuestions } from "@/lib/knowledge";
import { kagomeLayout } from "@/lib/lattice";
import { publishPerformance as publish } from "@/lib/performance-store";
import { CHIP_FAST_PX_PER_S } from "@/lib/launcher-state";
import {
  PERFORMANCE_PHASES,
  PERFORMANCE_PLAYED_KEY,
  PERFORMANCE_REST_MS,
  PERFORMANCE_STEP_MS,
  autoPlayAllowed,
  performanceFrames,
} from "@/lib/scene-state";
import { captionQuote, playButtonLabel } from "./display";

export type HowItWorksStep = { node: string; detail: string };

const IDS = knowledgeBase.map((item) => item.id);
/** The question it is played with: the first starter, as the hero's demo opens with. */
const QUESTION = starterQuestions[0].question;
/** The caption quotes it mid-sentence, so without its own closing full stop. */
const QUOTED = captionQuote(QUESTION);
/** Run through the real retriever once; it never calls the model. */
const FRAMES = performanceFrames(QUESTION, IDS);
const COUNT = PERFORMANCE_PHASES.length;
/** The section the performance belongs to, as the reading line names it. */
const HOME = "how";
/** The same two-row strip of the note lattice the copilot window's dock shows. */
const STRIP = kagomeLayout(IDS.length, 14, 20);
/** Scroll measured over this window decides "fast" (an auto play stops). */
const SPEED_WINDOW_MS = 250;

/* ------------------------------------------------------------------ */
/* Once per visit                                                       */
/* ------------------------------------------------------------------ */

// Kept here too, for a browser that refuses sessionStorage.
let playedThisVisit = false;

function readPlayed(): boolean {
  if (playedThisVisit) return true;
  try {
    return window.sessionStorage.getItem(PERFORMANCE_PLAYED_KEY) === "1";
  } catch {
    return false;
  }
}

function markPlayed() {
  playedThisVisit = true;
  try {
    window.sessionStorage.setItem(PERFORMANCE_PLAYED_KEY, "1");
  } catch {
    // Session storage off: the flag above still holds for this page's life.
  }
}

type Status = "idle" | "playing" | "done" | "stopped";
type Run = { startedAt: number; by: "auto" | "button" };

function stepAnnouncement(steps: readonly HowItWorksStep[], index: number): string {
  return `Step ${index + 1} of ${COUNT}: ${steps[index]?.node ?? ""}.`;
}

function doneAnnouncement(): string {
  const kept = FRAMES[COUNT - 1].view.ids.length;
  if (kept === 0) return "Done. No note matched the question.";
  return `Done. ${kept} ${kept === 1 ? "note" : "notes"} matched and would be given to the model, numbered.`;
}

/**
 * The numbered steps of "How the copilot on this page works", which can be
 * played: the first starter question goes through the real retriever and
 * each step's row is marked while the note cells show that phase (preview,
 * pulled, cited, ripple). In the side stage the 3D core shows it; anywhere
 * else (phones, 1280-wide laptops, the stage hidden) a small 2D note lattice
 * next to the button does. It plays by itself once per visit only while the
 * side stage is on and motion is allowed, after the section has rested on
 * the reading line; otherwise only the button plays it. No model call.
 */
export function HowItWorksSteps({ steps }: Readonly<{ steps: readonly HowItWorksStep[] }>) {
  const [status, setStatus] = useState<Status>("idle");
  const [step, setStep] = useState(-1);
  const [run, setRun] = useState<Run | null>(null);
  const [announcement, setAnnouncement] = useState("");
  // Where the reading line was when it ended: the result is held in the
  // core until the line moves on from there, and not shown again after.
  const doneHome = useRef<string | null>(null);
  const holding = useRef(false);

  const sideOn = useSceneBus(sideStageOn);
  const motionOff = useSceneBus((s) => s.paused || s.reduced);
  const copilotOpen = useChat((state) => state.open);
  const home = useVisit((v) => v.home);

  const start = useCallback(
    (by: Run["by"]) => {
      markPlayed();
      setRun({ startedAt: performance.now(), by });
      setStatus("playing");
      setStep(0);
      setAnnouncement(by === "button" ? stepAnnouncement(steps, 0) : "");
    },
    [steps],
  );

  // The phases, on a clock fixed at the start (timers, not frames: there is
  // nothing to draw between steps).
  useEffect(() => {
    if (!run) return;
    const timers: number[] = [];
    for (let next = 1; next <= COUNT; next += 1) {
      const wait = run.startedAt + next * PERFORMANCE_STEP_MS - performance.now();
      timers.push(
        window.setTimeout(() => {
          if (next < COUNT) {
            setStep(next);
            if (run.by === "button") setAnnouncement(stepAnnouncement(steps, next));
            return;
          }
          doneHome.current = visitStore.get().home;
          holding.current = true;
          setRun(null);
          setStatus("done");
          setStep(-1);
          if (run.by === "button") setAnnouncement(doneAnnouncement());
        }, Math.max(0, wait)),
      );
    }
    return () => timers.forEach((timer) => window.clearTimeout(timer));
  }, [run, steps]);

  // A play that started by itself gives way to a visitor scrolling on fast
  // (launcher-state's threshold), leaving Replay. One the visitor started
  // does not: they may scroll back up to the rows while it plays.
  useEffect(() => {
    if (run?.by !== "auto") return;
    const samples: { t: number; y: number }[] = [{ t: performance.now(), y: window.scrollY }];
    const onScroll = () => {
      const now = performance.now();
      samples.push({ t: now, y: window.scrollY });
      while (samples.length > 2 && now - samples[0].t > SPEED_WINDOW_MS) samples.shift();
      const first = samples[0];
      const span = Math.max(now - first.t, SPEED_WINDOW_MS / 4);
      if ((Math.abs(window.scrollY - first.y) / span) * 1000 > CHIP_FAST_PX_PER_S) {
        setRun(null);
        setStatus("stopped");
        setStep(-1);
      }
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, [run]);

  // Plays by itself: once per visit, when the gate allows (scene-state
  // autoPlayAllowed) and the section has rested on the reading line.
  useEffect(() => {
    if (status === "playing") return;
    const allowed = autoPlayAllowed({
      sideStageOn: sideOn,
      motionOff,
      played: readPlayed(),
      copilotOpen,
      onLine: home === HOME,
    });
    if (!allowed) return;
    let timer = window.setTimeout(() => start("auto"), PERFORMANCE_REST_MS);
    const onScroll = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => start("auto"), PERFORMANCE_REST_MS);
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("scroll", onScroll);
    };
  }, [status, sideOn, motionOff, copilotOpen, home, start]);

  // What the core lights: the current phase while it plays, the result once
  // it has ended (until the reading line moves on), nothing otherwise.
  useEffect(() => {
    if (status === "playing") {
      publish(FRAMES[step] ?? null);
      return;
    }
    if (status === "done" && holding.current && home === doneHome.current) {
      publish(FRAMES[COUNT - 1]);
      return;
    }
    holding.current = false;
    publish(null);
  }, [status, step, home]);

  // Leaving the page (a client navigation) leaves the core dark.
  useEffect(() => () => publish(null), []);

  const active = status === "playing" ? step : -1;
  const shown = status === "playing" ? FRAMES[step] : status === "done" ? FRAMES[COUNT - 1] : null;
  const played = status !== "idle";

  return (
    <>
      <ol className="mt-6 border-t border-hairline">
        {steps.map((item, index) => {
          const on = index === active;
          return (
            <li
              key={item.node}
              data-step={on ? "active" : undefined}
              aria-current={on ? "step" : undefined}
              className="group relative grid grid-cols-[2rem_minmax(0,1fr)] gap-x-2 border-b border-hairline py-3 md:grid-cols-[2rem_12rem_minmax(0,1fr)] md:gap-x-6"
            >
              {/* The step's mark: a short bar left of the row, the copilot's
                  marigold (a state mark), only while the step plays. */}
              <span
                aria-hidden="true"
                className="pointer-events-none absolute top-[calc(0.75rem+0.25em)] -left-3.5 h-[1em] w-[3px] rounded-[2px] bg-mark-accent opacity-0 group-data-[step=active]:opacity-100 motion-safe:transition-opacity motion-safe:duration-150 forced-colors:bg-[CanvasText]"
              />
              <span className="text-muted group-data-[step=active]:font-semibold group-data-[step=active]:text-accent">
                {index + 1}
              </span>
              <span className="font-semibold">{item.node}</span>
              <span className="text-list leading-[1.5] text-muted max-md:col-start-2">
                {item.detail}
              </span>
            </li>
          );
        })}
      </ol>

      <div className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-3">
        <button
          type="button"
          className="btn btn-secondary"
          onClick={() => start("button")}
          aria-describedby="how-play-question"
        >
          {played ? (
            <RotateCcw aria-hidden="true" className="size-4" />
          ) : (
            <Play aria-hidden="true" className="size-4" />
          )}
          {playButtonLabel(status)}
        </button>
        {/* The result where the 3D core is not beside the steps. Kept laid
            out while the side stage shows it instead, so nothing shifts. A
            picture of what the steps say in words: hidden from assistive tech. */}
        <div className={`w-44 ${sideOn ? "invisible" : ""}`} data-performance-lattice="">
          <svg
            className="lattice"
            viewBox={`-2 -2 ${STRIP.width + 4} ${STRIP.height + 4}`}
            aria-hidden="true"
            focusable="false"
            preserveAspectRatio="xMinYMid meet"
          >
            {STRIP.cells.map((cell) => {
              const id = IDS[cell.index];
              const state = shown?.view.cells[id];
              return (
                <polygon
                  key={id}
                  className="cell"
                  points={cell.points}
                  data-level={state?.level ?? 0}
                  data-pulled={state?.pulled ? "true" : undefined}
                  data-cited={state?.cite ? "true" : undefined}
                />
              );
            })}
          </svg>
        </div>
      </div>
      <p id="how-play-question" className="mt-2 text-meta leading-[1.5] text-muted">
        {`Plays steps 1 to ${COUNT} with the first starter question, “${QUOTED}”, through the real retriever. No model is called.`}
      </p>
      <p className="sr-only" aria-live="polite">
        {announcement}
      </p>
    </>
  );
}
