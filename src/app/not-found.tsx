import Link from "next/link";
import { HexGlyph } from "@/components/chat/HexGlyph";
import { AskCopilotButton } from "@/components/site/AskCopilotButton";
import { sectionLinks } from "@/lib/site";

// The honeycomb with no cell lit: nothing is at this address.
const NOTHING_LIT = [0, 0, 0, 0, 0, 0, 0];

export default function NotFound() {
  return (
    <main
      id="main"
      tabIndex={-1}
      className="measure flex min-h-[60dvh] flex-col items-start justify-center gap-4 py-12 outline-none"
    >
      <HexGlyph lit={NOTHING_LIT} size={72} className="not-found-mark" />
      <h1 className="display text-page-title">There is no page at this address</h1>
      <p className="text-muted">
        It may have moved. The home page lists all of the work, and the copilot
        can point you to the right part.
      </p>
      <div className="flex flex-wrap items-center gap-3">
        <AskCopilotButton />
        <Link href="/" className="btn btn-secondary">
          Go to the home page
        </Link>
      </div>
      <nav aria-label="Sections of the home page" className="mt-4">
        <ul className="flex flex-wrap gap-x-5 text-list">
          {sectionLinks.map((link) => (
            <li key={link.href}>
              <Link href={link.href} className="link tap inline-flex items-center">
                {link.label}
              </Link>
            </li>
          ))}
        </ul>
      </nav>
    </main>
  );
}
