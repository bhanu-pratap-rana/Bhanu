"use client";

import { type CSSProperties, useEffect, useId } from "react";
import { useVisit } from "@/components/chat/VisitProvider";
import { sceneBus, sideStageOn, sideWordsShown, useSceneBus } from "@/components/scene/scene-bus";
import { readingHome } from "@/lib/core-stage";
import { knowledgeBase } from "@/lib/knowledge";

const ANCHORS = knowledgeBase.map((item) => item.anchor);

/**
 * Set on the home being read (a project or role row, a section, the footer's
 * contact line) while the side stage shows its cell raised; hero.css draws
 * the row's tick from it. The value is "still" while motion is off.
 */
export const READING_ATTR = "data-reading";
/** sessionStorage: "1" while the visitor has the side stage hidden. */
export const SIDE_HIDDEN_KEY = "side-stage-hidden";
export const SIDE_CAPTION = "The raised cell is the note for what you are reading.";

function toggleHidden() {
  const hidden = !sceneBus.get().sideHidden;
  sceneBus.set({ sideHidden: hidden });
  try {
    if (hidden) sessionStorage.setItem(SIDE_HIDDEN_KEY, "1");
    else sessionStorage.removeItem(SIDE_HIDDEN_KEY);
  } catch {
    /* no storage: the choice lasts for this page */
  }
}

/**
 * The side stage's words. On a laptop with a free gutter right of the
 * reading column, the 3D core does not fade out with the hero: MemoryCore
 * flies it to a small fixed stage there (the box on the bus, core-stage
 * sideStageBox), where the section being read keeps its cool light and the
 * row on the reading line raises its cell. This component draws what the
 * canvas cannot: one permanent line saying what the raised cell means and a
 * control to hide the stage for the session (and bring it back), and it
 * marks the row being read so hero.css can tick its title.
 *
 * It renders nothing where there is no side stage (phones, a 1280px laptop,
 * other pages, the server), and while the hero or the copilot window holds
 * the core it is invisible and inert, so it never takes a tab stop then.
 * The cells take no hover or click here; the row's tick is the link.
 */
export function SideStage() {
  const box = useSceneBus((s) => s.sideStage);
  const hidden = useSceneBus((s) => s.sideHidden);
  const still = useSceneBus((s) => s.paused || s.reduced);
  // The core is drawn in the stage now.
  const on = useSceneBus(sideStageOn);
  // That, or hidden by the visitor: then only the control shows, in its place.
  const shown = useSceneBus(sideWordsShown);
  const home = useVisit((v) => v.home);
  const captionId = useId();

  // The visitor's choice from earlier in this session.
  useEffect(() => {
    try {
      if (sessionStorage.getItem(SIDE_HIDDEN_KEY) === "1") sceneBus.set({ sideHidden: true });
    } catch {
      /* no storage: it shows */
    }
  }, []);

  // The row's tick, only while its cell is raised beside it.
  useEffect(() => {
    const id = on ? readingHome(home, ANCHORS) : null;
    const row = id ? document.getElementById(id) : null;
    if (!row) return;
    row.setAttribute(READING_ATTR, still ? "still" : "");
    return () => row.removeAttribute(READING_ATTR);
  }, [on, home, still]);

  if (!box) return null;

  // Whole pixels, so the caption's text sits on the pixel grid; the canvas
  // draws the core in the exact box (at most half a pixel away).
  const top = Math.round(box.top);
  const style = {
    left: Math.round(box.left),
    top,
    width: Math.round(box.width),
    "--side-stage-h": `${Math.round(box.top + box.height) - top}px`,
  } as CSSProperties;

  return (
    <div
      className="side-stage"
      data-shown={shown ? "true" : "false"}
      data-hidden={hidden ? "true" : undefined}
      data-still={still ? "true" : undefined}
      inert={!shown}
      style={style}
    >
      {/* The core's box: the canvas behind the page draws it. */}
      <div className="side-stage-space" aria-hidden="true" />
      <div className="side-stage-words">
        {/* A legend for a picture assistive tech does not get (the canvas
            is hidden from it), so it is not in the reading order; it still
            describes the control, where it gives "Hide" its meaning. */}
        <p id={captionId} className="side-stage-caption" aria-hidden="true">
          {SIDE_CAPTION}
        </p>
        {/* One control in one place: its name starts with what it shows. */}
        <button
          type="button"
          className="side-stage-toggle"
          aria-label={hidden ? undefined : "Hide the note cells"}
          aria-describedby={hidden ? undefined : captionId}
          onClick={toggleHidden}
        >
          {hidden ? "Show note cells" : "Hide"}
        </button>
      </div>
    </div>
  );
}
