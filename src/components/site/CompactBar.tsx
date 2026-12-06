"use client";

import { Download } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { useVisit } from "@/components/chat/VisitProvider";
import { Mark } from "@/components/site/HomeLink";
import { useSceneBus } from "@/components/scene/scene-bus";
import { profile } from "@/lib/knowledge";
import { barShown, currentLinkHref, sectionOfHome } from "@/lib/scroll-spy";
import { RESUME_FILENAME, sectionLinks } from "@/lib/site";

/**
 * Laptops only: a fixed 52px bar with the mark, the section links (the one
 * being read is marked) and Resume. It fades in once the hero has left the
 * view (sceneBus heroExit, written with or without WebGL) and only on the
 * home page; the in-flow header above the hero never changes, so nothing
 * shifts. Hidden, it is inert and invisible, so it is never in the tab
 * order. Styles: globals.css .compact-bar; --bar-h keeps anchor jumps below it.
 *
 * Mounted by layout.tsx at the start of .shell, before .page: inside .page
 * (a size container) a fixed element could be held by the container
 * instead of the viewport, and there it is still first in the tab order
 * after the skip links, where it is seen. The current section comes from
 * the visit's reading-line home (VisitProvider), not a second observer.
 */
export function CompactBar() {
  const home = usePathname() === "/";
  const heroExit = useSceneBus((s) => s.heroExit);
  // Derived with memory (hysteresis), so adjusted during render.
  const [shown, setShown] = useState(false);
  const next = home && barShown(shown, heroExit);
  if (next !== shown) setShown(next);

  // The footer line keeps the last section marked (sectionOfHome), so it
  // is remembered, adjusted during render like `shown`.
  const visitHome = useVisit((v) => v.home);
  const [section, setSection] = useState<string | null>(null);
  const nextSection = home ? sectionOfHome(visitHome, section) : null;
  if (nextSection !== section) setSection(nextSection);
  const currentHref = currentLinkHref(nextSection);

  if (!home) return null;

  return (
    <div className="compact-bar" data-shown={shown ? "true" : "false"} inert={!shown}>
      <div className="compact-bar-inner">
        <Link
          href="#top"
          aria-label={`${profile.name}, back to the top`}
          className="tap-square inline-flex items-center justify-start"
        >
          <Mark />
        </Link>
        <nav aria-label="Pinned sections">
          <ul className="compact-bar-links">
            {sectionLinks.map((link) => (
              <li key={link.href}>
                <Link
                  href={link.href}
                  aria-current={link.href === currentHref ? "location" : undefined}
                  className="compact-bar-link"
                >
                  {link.label}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
        <a
          href={profile.resumePath}
          download={RESUME_FILENAME}
          className="btn btn-secondary compact-bar-resume"
        >
          <Download size={15} aria-hidden="true" />
          Resume
        </a>
      </div>
    </div>
  );
}
