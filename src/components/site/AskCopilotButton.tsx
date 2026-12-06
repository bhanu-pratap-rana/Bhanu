"use client";

import { useChatStore } from "@/components/chat/ChatProvider";
import { HexGlyph } from "@/components/chat/HexGlyph";

// The centre cell lit: the copilot's mark at rest.
const AT_REST = [1, 0, 0, 0, 0, 0, 0];

/**
 * Opens the copilot with focus in its field, from a page with no hero (the
 * 404). The same door as the hero's call to action: the hex glyph and the
 * label "Ask my copilot", as a primary button.
 */
export function AskCopilotButton() {
  const store = useChatStore();
  return (
    <button
      type="button"
      onClick={() => store.open({ focus: true })}
      className="btn btn-primary ask-copilot-btn"
    >
      <HexGlyph lit={AT_REST} size={22} className="hero-cta-glyph" />
      Ask my copilot
    </button>
  );
}
