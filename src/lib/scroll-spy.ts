// Which section link the laptop's compact bar marks as current. The reading
// line itself (where it sits, which home wins) is src/lib/reading-line.ts,
// shared with the visit mind and the 3D scene so they never disagree; this
// file only narrows it to the page's sections and maps a section to its link.
import { sectionOfAnchor } from "./honeycomb";
import { activeHome } from "./reading-line";
import { pageSectionIds, sectionLinks } from "./site";

/** The elements the bar observes: the home page's sections, in page order. */
export const spiedSectionIds: readonly string[] = pageSectionIds;

/**
 * The section on the reading line, or `previous` while the line is in the
 * gap between two sections (so the mark does not flicker off and on).
 */
export function currentSection(
  onLine: Iterable<string>,
  previous: string | null,
): string | null {
  return activeHome(onLine, spiedSectionIds, previous);
}

/**
 * The section that holds the visit's reading-line home (VisitProvider's
 * `home`: a section, a row in one, or the footer line). The bar reads it
 * instead of observing the page again. A home outside every section (the
 * footer's contact line) or none keeps `previous`.
 */
export function sectionOfHome(home: string | null, previous: string | null): string | null {
  if (home === null) return previous;
  const section = sectionOfAnchor(home);
  return spiedSectionIds.includes(section) ? section : previous;
}

/** The section link for a section id; null for the hero and for no section. */
export function currentLinkHref(sectionId: string | null): string | null {
  if (!sectionId) return null;
  return sectionLinks.find((link) => link.href === `/#${sectionId}`)?.href ?? null;
}

/** Below this hero exit a shown bar hides again (it shows at 1). */
export const BAR_HIDE_BELOW = 0.95;

/**
 * Whether the compact bar shows, from sceneBus heroExit (0 = hero in place,
 * 1 = gone; MemoryCore writes it with or without WebGL). It appears at 1 and
 * leaves below BAR_HIDE_BELOW, so resting at the hero's edge cannot flicker it.
 */
export function barShown(shown: boolean, heroExit: number): boolean {
  if (!Number.isFinite(heroExit)) return false;
  return shown ? heroExit >= BAR_HIDE_BELOW : heroExit >= 1;
}
