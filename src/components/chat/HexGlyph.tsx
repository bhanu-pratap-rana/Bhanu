import { glyphLayout, glyphWithVisit, hexPoints } from "@/lib/hex-glyph";

const CELLS = glyphLayout();

/**
 * The copilot's mark: a 7-cell honeycomb, a miniature of the 3D core. Lit
 * cells are filled, unlit ones only outlined, so the state never depends on
 * colour alone (forced colours keep the difference). Decorative: whatever
 * carries it names the action in text.
 *
 * `visit` (the launcher only; off by default, so the hero's button is
 * unchanged) makes the centre the visit cell: lit while a visit suggestion
 * is live, with one scale-in (copilot-window.css), dark otherwise.
 */
export function HexGlyph({
  lit,
  size = 24,
  className,
  visit,
}: Readonly<{
  /** 7 values, 0..1: how lit each cell is (centre first). */
  lit?: ArrayLike<number>;
  size?: number;
  className?: string;
  visit?: boolean;
}>) {
  const levels = glyphWithVisit(lit ?? [], visit);
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 100 100"
      aria-hidden="true"
      focusable="false"
      className={className}
      data-hex-glyph=""
    >
      {CELLS.map((cell, i) => {
        const on = levels[i];
        return (
          <polygon
            key={i}
            className="hex-glyph-cell"
            data-on={on > 0.05 ? "true" : undefined}
            data-visit={i === 0 && visit !== undefined ? String(visit) : undefined}
            points={hexPoints(cell.cx * 100, cell.cy * 100, cell.r * 100 * 0.92)}
            style={{ ["--on" as string]: on.toFixed(2) }}
          />
        );
      })}
    </svg>
  );
}
