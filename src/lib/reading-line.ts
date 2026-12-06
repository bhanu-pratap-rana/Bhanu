// The reading line: the thin band of the viewport where the visitor's eyes
// are taken to be. One definition, shared by everything that asks "what is
// being read now": the section light in the 3D core, the compact bar's
// scroll-spy, the side stage's raised cell and row tick, and the visit
// dwell (visit.ts). Nobody builds a second one; import from here.
//
// Pure, so the band and the choice of the active home are testable without
// a DOM (readBarHeightPx is the one DOM read). The IntersectionObserver
// that feeds it lives with each consumer.

/** The band, as fractions of the viewport height left under any fixed bar. */
export const READING_LINE = { top: 0.45, bottom: 0.5 } as const;

/**
 * The band as an IntersectionObserver rootMargin, with no fixed bar: the
 * value MemoryCore's section light has always used.
 */
export const READING_LINE_MARGIN = "-45% 0px -50% 0px";

/**
 * A --bar-h value in px: px as is, rem at `rootFontPx` (16 if that is
 * junk); 0 for no bar, junk, negatives and any other unit.
 */
export function parseBarHeight(raw: string, rootFontPx: number): number {
  const value = raw.trim();
  const n = Number.parseFloat(value);
  if (!Number.isFinite(n) || n <= 0) return 0;
  if (value.endsWith("rem")) {
    return n * (Number.isFinite(rootFontPx) && rootFontPx > 0 ? rootFontPx : 16);
  }
  return value.endsWith("px") ? n : 0;
}

/**
 * The laptop compact bar's height (--bar-h, globals.css: 52px from 64rem,
 * 0 below), in px. The only reader of --bar-h; browser only.
 */
export function readBarHeightPx(): number {
  const root = getComputedStyle(document.documentElement);
  return parseBarHeight(root.getPropertyValue("--bar-h"), Number.parseFloat(root.fontSize));
}

function cleanBar(viewportH: number, barPx: number): number {
  if (!Number.isFinite(barPx) || barPx <= 0) return 0;
  return Math.min(barPx, viewportH - 1);
}

/** The band's top edge in viewport px, below a fixed bar `barPx` tall. */
export function readingLineY(viewportH: number, barPx = 0): number {
  const bar = cleanBar(viewportH, barPx);
  return bar + READING_LINE.top * (viewportH - bar);
}

/**
 * The band as a px rootMargin for a viewport `viewportH` tall with a fixed
 * bar `barPx` over its top (the laptop compact bar, --bar-h): the same 45%
 * to 50% slice, of the part of the view the bar leaves. Never thinner than
 * 1px. Recompute it when the viewport or the bar changes; junk sizes give
 * the plain % band.
 */
export function readingLineMargin(viewportH: number, barPx = 0): string {
  if (!Number.isFinite(viewportH) || viewportH <= 0) return READING_LINE_MARGIN;
  const bar = cleanBar(viewportH, barPx);
  const visible = viewportH - bar;
  const top = Math.round(bar + READING_LINE.top * visible);
  const end = Math.min(
    viewportH,
    Math.max(top + 1, Math.round(bar + READING_LINE.bottom * visible)),
  );
  return `-${top}px 0px -${viewportH - end}px 0px`;
}

/**
 * The set of home ids on the line after an observer callback (`changes` are
 * its entries, as id and isIntersecting). Returns a new set.
 */
export function nextLineState(
  prev: ReadonlySet<string>,
  changes: Iterable<{ id: string; intersecting: boolean }>,
): Set<string> {
  const next = new Set(prev);
  for (const { id, intersecting } of changes) {
    if (intersecting) next.add(id);
    else next.delete(id);
  }
  return next;
}

/**
 * The home being read: of the ids on the line, the last in document `order`.
 * A row comes after the section that holds it, so the row wins (the most
 * specific home); of two rows sharing the band, the lower one. Ids missing
 * from `order` are ignored. With nothing on the line, `fallback` (the
 * consumer's previous answer, so a gap between rows does not flicker).
 */
export function activeHome(
  onLine: Iterable<string>,
  order: readonly string[],
  fallback: string | null = null,
): string | null {
  let best = -1;
  for (const id of onLine) {
    const at = order.indexOf(id);
    if (at > best) best = at;
  }
  return best >= 0 ? order[best] : fallback;
}
