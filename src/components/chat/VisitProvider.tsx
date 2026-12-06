"use client";

import { usePathname } from "next/navigation";
import { useEffect, useSyncExternalStore } from "react";
import { useChatStore } from "@/components/chat/ChatProvider";
import { sceneBus } from "@/components/scene/scene-bus";
import type { ChatState } from "@/lib/chat-store";
import { nextUnseen } from "@/lib/launcher-state";
import { activeHome, nextLineState, readBarHeightPx, readingLineMargin } from "@/lib/reading-line";
import {
  VISIT_BUDGET,
  VISIT_STORAGE_KEY,
  createVisit,
  endSuggestion,
  engageSuggestion,
  expireSuggestion,
  homeIds,
  isFailedAnswer,
  noteFailure,
  pickSuggestion,
  reviveVisit,
  serializeVisit,
  silenced,
  startSuggestion,
  suggestionFor,
  takeOffer,
  tickVisit,
  type Suggestion,
  type VisitState,
} from "@/lib/visit";

// The visit mind's client half: it watches the reading line on the home
// page, feeds visit.ts, and publishes what the launcher and the copilot
// panel show. One small store at module level (like scene-bus), so the
// launcher, the panel and the side stage read it without a context.

export type VisitView = {
  /** The suggestion showing on the launcher now. */
  live: Suggestion | null;
  /** The latest suggestion not yet used: the panel's "From your visit" starter. */
  offer: Suggestion | null;
  /**
   * The home (element id) on the reading line, on the home page; null
   * elsewhere. One reading of the reading line, for anyone who needs it
   * (the side stage's raised cell and row tick).
   */
  home: string | null;
};

const SERVER_VIEW: VisitView = { live: null, offer: null, home: null };
const TICK_MS = 1000;
const WIDE_QUERY = "(min-width: 64rem)";

let machine: VisitState = createVisit();
let loaded = false;
let view: VisitView = SERVER_VIEW;
// Pointer or keyboard focus on the launcher: a live suggestion waits.
let holding = false;
const listeners = new Set<() => void>();
// The unseen-answer flag lives in the chat effect's closure; the tick reads it here.
const unseenRef: { read: () => boolean } = { read: () => false };

function emit() {
  listeners.forEach((listener) => listener());
}

function load() {
  if (loaded) return;
  loaded = true;
  try {
    machine = reviveVisit(JSON.parse(sessionStorage.getItem(VISIT_STORAGE_KEY) ?? "null"));
  } catch {
    machine = createVisit();
  }
  publish();
}

function persist() {
  try {
    sessionStorage.setItem(VISIT_STORAGE_KEY, JSON.stringify(serializeVisit(machine)));
  } catch {
    /* kept for this page only */
  }
}

/** Rebuilds the view, keeping references stable when nothing it shows changed. */
function publish() {
  const liveId = machine.live?.noteId ?? null;
  const offerId = machine.offer;
  const live = liveId === (view.live?.noteId ?? null) ? view.live : liveId ? suggestionFor(liveId) : null;
  const offer =
    offerId === (view.offer?.noteId ?? null) ? view.offer : offerId ? suggestionFor(offerId) : null;
  if (live === view.live && offer === view.offer) return;
  view = { ...view, live, offer };
  emit();
}

/** Applies a new machine state; anything but reading time is saved at once. */
function commit(next: VisitState) {
  if (next === machine) return;
  const prev = machine;
  machine = next;
  if (
    prev.shown !== next.shown ||
    prev.ignores !== next.ignores ||
    prev.offer !== next.offer ||
    prev.silentUntil !== next.silentUntil ||
    prev.lastEndedAt !== next.lastEndedAt
  ) {
    persist();
  }
  publish();
}

function setHome(home: string | null) {
  if (view.home === home) return;
  view = { ...view, home };
  emit();
}

function cancelLive() {
  if (machine.live) commit(endSuggestion(machine, "cancelled", Date.now()));
}

export const visitStore = {
  get: (): VisitView => view,
  subscribe(listener: () => void) {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  },
};

/** One slice of the visit view (return a value or a reference from it). */
export function useVisit<T>(selector: (v: VisitView) => T): T {
  return useSyncExternalStore(
    visitStore.subscribe,
    () => selector(view),
    () => selector(SERVER_VIEW),
  );
}

export const visitActions = {
  /** The pointer or focus is on the launcher (true) or has left it (false). */
  hold(on: boolean) {
    holding = on;
    if (on) commit(engageSuggestion(machine));
  },
  /**
   * The launcher was pressed while a suggestion was live. `keepOffer`: the
   * question was not prefilled (the dot, with the starters showing), so the
   * panel's "From your visit" starter keeps it; it still counts as seen.
   */
  accept(keepOffer = false) {
    commit(endSuggestion(machine, keepOffer ? "engaged" : "accepted", Date.now()));
  },
  /** The panel's "From your visit" starter was used. */
  takeOffer() {
    commit(takeOffer(machine));
  },
};

function typing(): boolean {
  const el = document.activeElement;
  if (!el || el === document.body) return false;
  if (el instanceof HTMLTextAreaElement) return true;
  if (el instanceof HTMLElement && el.isContentEditable) return true;
  return (
    el instanceof HTMLInputElement &&
    !["button", "checkbox", "radio", "range", "reset", "submit", "color", "file"].includes(el.type)
  );
}

function selecting(): boolean {
  const selection = window.getSelection();
  return Boolean(selection && !selection.isCollapsed && selection.toString().trim());
}

/**
 * Mount once, inside ChatProvider (layout.tsx). Renders nothing. On the
 * home page it watches the note homes cross the reading line, counts
 * reading time (visible tab, page at rest), and now and then starts a
 * suggestion for the launcher. Elsewhere it only keeps the session state.
 */
export function VisitProvider() {
  const store = useChatStore();
  const pathname = usePathname();
  const onHome = pathname === "/";

  useEffect(load, []);

  // The copilot's side: an answer that waits unseen, a failure (quiet for
  // a while), and anything that takes over from a live suggestion.
  useEffect(() => {
    let prev: ChatState = store.getState();
    let unseen = false;
    const onChat = () => {
      const next = store.getState();
      const wasBusy = prev.status !== "idle";
      const busy = next.status !== "idle";
      unseen = nextUnseen(unseen, { wasBusy, busy, open: next.open });
      if (wasBusy && !busy) {
        const last = next.messages[next.messages.length - 1];
        if (last && isFailedAnswer(last)) commit(noteFailure(machine, Date.now()));
      }
      if (next.open || busy) cancelLive();
      prev = next;
    };
    const unsubscribe = store.subscribe(onChat);
    // The hero coming back draws the core again: the label must not widen
    // the launcher's keep-out under it.
    const unsubscribeScene = sceneBus.subscribe(() => {
      if (sceneBus.get().heroExit < 1) cancelLive();
    });
    unseenRef.read = () => unseen;
    return () => {
      unsubscribe();
      unsubscribeScene();
      unseenRef.read = () => false;
    };
  }, [store]);

  useEffect(() => {
    if (!onHome) {
      cancelLive();
      setHome(null);
      return;
    }

    // The homes, in document order (a row after the section that holds it).
    const elements = homeIds()
      .map((id) => document.getElementById(id))
      .filter((el): el is HTMLElement => el !== null)
      .sort((a, b) => (a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1));
    const order = elements.map((el) => el.id);
    let onLine = new Set<string>();
    let current: string | null = null;
    let observer: IntersectionObserver | null = null;

    const watch = () => {
      observer?.disconnect();
      onLine = new Set();
      observer = new IntersectionObserver(
        (entries) => {
          onLine = nextLineState(
            onLine,
            entries.map((entry) => ({ id: entry.target.id, intersecting: entry.isIntersecting })),
          );
          current = activeHome(onLine, order, current);
          setHome(current);
        },
        { rootMargin: readingLineMargin(window.innerHeight, readBarHeightPx()) },
      );
      elements.forEach((el) => observer?.observe(el));
    };
    watch();

    let resizeTimer = 0;
    const onResize = () => {
      window.clearTimeout(resizeTimer);
      resizeTimer = window.setTimeout(watch, 200);
    };

    // Reading means the page is (nearly) still: scrolling at REST_PX_PER_S
    // or faster restarts the REST_MS wait.
    let lastY = window.scrollY;
    let lastT = performance.now();
    let movedAt = Number.NEGATIVE_INFINITY;
    const onScroll = () => {
      const t = performance.now();
      const y = window.scrollY;
      // Capped, so one jump after a long pause still counts as moving.
      const dt = Math.min(Math.max(t - lastT, 16), 100);
      if ((Math.abs(y - lastY) / dt) * 1000 >= VISIT_BUDGET.REST_PX_PER_S) movedAt = t;
      lastY = y;
      lastT = t;
    };

    let lastTick = performance.now();
    const tick = () => {
      const t = performance.now();
      const dt = t - lastTick;
      lastTick = t;
      const compact = !window.matchMedia(WIDE_QUERY).matches;
      // Nothing left to offer this session: no reading time to keep either.
      if (!machine.live && silenced(machine, compact)) return;
      const now = Date.now();
      const visible = document.visibilityState === "visible";
      const heroGone = sceneBus.get().heroExit >= 1;
      const atRest = t - movedAt >= VISIT_BUDGET.REST_MS;
      const chat = store.getState();
      let next = tickVisit(machine, { dtMs: dt, visible, heroGone, atRest, home: current });
      if (next.live) {
        next =
          chat.open || chat.status !== "idle" || !heroGone
            ? endSuggestion(next, "cancelled", now)
            : expireSuggestion(next, now, holding);
      } else if (visible) {
        const suggestion = pickSuggestion(next, {
          now,
          compact,
          onHome: true,
          copilotOpen: chat.open,
          busy: chat.status !== "idle",
          unseenAnswer: unseenRef.read(),
          heroGone,
          atRest,
          home: current,
          typing: typing(),
          selecting: selecting(),
          draftEmpty: chat.draft.trim() === "",
        });
        if (suggestion) {
          next = startSuggestion(next, suggestion, now);
          // Already under the pointer or focus: it is being seen.
          if (holding) next = engageSuggestion(next);
        }
      }
      commit(next);
    };
    const timer = window.setInterval(tick, TICK_MS);
    const onHide = () => {
      if (document.visibilityState === "hidden") persist();
    };

    window.addEventListener("resize", onResize);
    window.addEventListener("scroll", onScroll, { passive: true });
    document.addEventListener("visibilitychange", onHide);
    window.addEventListener("pagehide", persist);
    return () => {
      observer?.disconnect();
      window.clearInterval(timer);
      window.clearTimeout(resizeTimer);
      window.removeEventListener("resize", onResize);
      window.removeEventListener("scroll", onScroll);
      document.removeEventListener("visibilitychange", onHide);
      window.removeEventListener("pagehide", persist);
      persist();
    };
  }, [onHome, store]);

  return null;
}
