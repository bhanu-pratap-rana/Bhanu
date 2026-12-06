/**
 * WCAG 2.x relative luminance and contrast ratio, for checking the palette
 * in tests. https://www.w3.org/TR/WCAG21/#dfn-relative-luminance
 */

/** `#rgb` or `#rrggbb` to 0–255 channels. Throws on anything else. */
export function parseHex(hex: string): [number, number, number] {
  const s = hex.trim();
  const m = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(s);
  if (!m) throw new Error(`not a hex colour: ${hex}`);
  const h = m[1].length === 3 ? [...m[1]].map((c) => c + c).join("") : m[1];
  return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16)) as [number, number, number];
}

function linear(channel: number): number {
  const c = channel / 255;
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
}

/** 0 for black, 1 for white. */
export function relativeLuminance(hex: string): number {
  const [r, g, b] = parseHex(hex);
  return 0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b);
}

/** 1 to 21; the order of the two colours does not matter. */
export function contrastRatio(a: string, b: string): number {
  const la = relativeLuminance(a);
  const lb = relativeLuminance(b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

const toLinear = (c: number) => linear(c);
const toGamma = (c: number) =>
  c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055;

function hexToOklab(hex: string): [number, number, number] {
  const [r, g, b] = parseHex(hex).map(toLinear);
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  ];
}

function oklabToHex([L, A, B]: [number, number, number]): string {
  const l = (L + 0.3963377774 * A + 0.2158037573 * B) ** 3;
  const m = (L - 0.1055613458 * A - 0.0638541728 * B) ** 3;
  const s = (L - 0.0894841775 * A - 1.291485548 * B) ** 3;
  const rgb = [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
  ];
  return `#${rgb
    .map((c) => Math.round(Math.min(1, Math.max(0, toGamma(c))) * 255))
    .map((n) => n.toString(16).padStart(2, "0"))
    .join("")}`;
}

/**
 * CSS `color-mix(in oklab, a p, b)` with p = `amountOfA` (0–1), as #rrggbb.
 * Lets tests check the contrast of a mixed colour the stylesheet declares.
 */
export function mixOklab(a: string, b: string, amountOfA: number): string {
  const x = hexToOklab(a);
  const y = hexToOklab(b);
  const t = amountOfA;
  return oklabToHex([0, 1, 2].map((i) => x[i] * t + y[i] * (1 - t)) as [number, number, number]);
}

/**
 * OKLCH of a hex colour: lightness 0–1, chroma (0 for greys), hue in degrees
 * 0–360 (about 30 red, 70 marigold, 110 yellow, 200 cyan, 270 indigo).
 * Lets tests state "warmer" and "lighter" as numbers.
 */
export function toOklch(hex: string): [number, number, number] {
  const [L, a, b] = hexToOklab(hex);
  const hue = ((Math.atan2(b, a) * 180) / Math.PI + 360) % 360;
  return [L, Math.hypot(a, b), hue];
}

const toHex = (rgb: readonly number[]) =>
  `#${rgb
    .map((n) => Math.round(Math.min(255, Math.max(0, n))))
    .map((n) => n.toString(16).padStart(2, "0"))
    .join("")}`;

/** `hex` at `alpha` (0–1) laid over `under`, source-over in gamma sRGB as browsers composite. */
export function over(hex: string, alpha: number, under: string): string {
  const [a, b] = [parseHex(hex), parseHex(under)];
  return toHex(a.map((c, i) => c * alpha + b[i] * (1 - alpha)));
}

/* ---------- The page backdrop -------------------------------------------- */

/** A colour stop of a backdrop gradient: 0–255 channels, alpha 0–1, position 0–1. */
export type BackdropStop = { rgb: [number, number, number]; alpha: number; at: number };

/**
 * One layer of globals.css `--backdrop` (body::before, a fixed box the size
 * of the viewport, so vw/vh and % share one scale):
 * - radial: an ellipse of radii rx vw × ry vh centred at (cx %, cy %);
 * - linear: top to bottom (or bottom to top) of the viewport;
 * - grain: the tiled SVG noise, a grey at most `opacity` strong.
 */
export type BackdropLayer =
  | { kind: "radial"; cx: number; cy: number; rx: number; ry: number; stops: BackdropStop[] }
  | { kind: "linear"; to: "bottom" | "top"; stops: BackdropStop[] }
  | { kind: "grain"; opacity: number };

/** Split on commas that are not inside parentheses or quotes. */
function splitTopLevel(value: string): string[] {
  const parts: string[] = [];
  let depth = 0;
  let quote = "";
  let start = 0;
  for (let i = 0; i < value.length; i += 1) {
    const ch = value[i];
    if (quote) {
      if (ch === quote) quote = "";
    } else if (ch === '"' || ch === "'") quote = ch;
    else if (ch === "(") depth += 1;
    else if (ch === ")") depth -= 1;
    else if (ch === "," && depth === 0) {
      parts.push(value.slice(start, i).trim());
      start = i + 1;
    }
  }
  parts.push(value.slice(start).trim());
  return parts.filter((p) => p.length > 0);
}

/**
 * A stop colour the backdrop may use: `transparent`, `#rrggbb`, or
 * `color-mix(in srgb, #rrggbb N%, transparent)` (that colour at N% alpha).
 * Anything else throws, so a new syntax in the stylesheet fails the test
 * rather than being skipped.
 */
export function parseStopColor(text: string): Omit<BackdropStop, "at"> {
  const s = text.trim();
  if (s === "transparent") return { rgb: [0, 0, 0], alpha: 0 };
  if (/^#[0-9a-f]{6}$/i.test(s)) return { rgb: parseHex(s), alpha: 1 };
  const mix = /^color-mix\(\s*in srgb\s*,\s*(#[0-9a-f]{6})\s+([\d.]+)%\s*,\s*transparent\s*\)$/i.exec(s);
  if (mix) return { rgb: parseHex(mix[1]), alpha: Number(mix[2]) / 100 };
  throw new Error(`unsupported backdrop colour: ${text}`);
}

function parseStops(args: string[]): BackdropStop[] {
  if (args.length < 2) throw new Error(`a gradient needs two stops: ${args.join(", ")}`);
  const stops = args.map((arg) => {
    const m = /^(.*\S)\s+(-?[\d.]+)%$/.exec(arg);
    if (!m) throw new Error(`a backdrop stop needs a % position: ${arg}`);
    return { ...parseStopColor(m[1]), at: Number(m[2]) / 100 };
  });
  for (let i = 1; i < stops.length; i += 1) {
    if (stops[i].at < stops[i - 1].at) throw new Error(`backdrop stops out of order: ${args.join(", ")}`);
  }
  return stops;
}

/** The layers of a `--backdrop` value, top layer first. Throws on any layer it cannot model. */
export function parseBackdrop(value: string): BackdropLayer[] {
  return splitTopLevel(value).map((layer): BackdropLayer => {
    const grain = /^url\(\s*"data:image\/svg\+xml,([^"]*)"\s*\)/.exec(layer);
    if (grain) {
      const svg = decodeURIComponent(grain[1]);
      const opacities = [...svg.matchAll(/opacity='([\d.]+)'/g)];
      if (!svg.includes("feTurbulence") || opacities.length !== 1) {
        throw new Error("the grain must be one feTurbulence rect with one opacity");
      }
      return { kind: "grain", opacity: Number(opacities[0][1]) };
    }
    const fn = /^(radial|linear)-gradient\(([\s\S]*)\)$/.exec(layer);
    if (!fn) throw new Error(`unsupported backdrop layer: ${layer.slice(0, 60)}`);
    const [head, ...rest] = splitTopLevel(fn[2]);
    if (fn[1] === "radial") {
      const shape = /^([\d.]+)vw\s+([\d.]+)vh\s+at\s+([\d.]+)%\s+([\d.]+)%$/.exec(head);
      if (!shape) throw new Error(`radial backdrop needs "<rx>vw <ry>vh at <x>% <y>%": ${head}`);
      const [rx, ry, cx, cy] = shape.slice(1, 5).map(Number);
      return { kind: "radial", rx, ry, cx, cy, stops: parseStops(rest) };
    }
    const dir = /^to (bottom|top)$/.exec(head);
    if (!dir) throw new Error(`linear backdrop needs "to bottom" or "to top": ${head}`);
    return { kind: "linear", to: dir[1] as "bottom" | "top", stops: parseStops(rest) };
  });
}

/** Premultiplied colour of a gradient at t (0–1 along its ray), as CSS interpolates stops. */
function sampleStops(stops: BackdropStop[], t: number): { pre: number[]; alpha: number } {
  const pre = (s: BackdropStop) => s.rgb.map((c) => c * s.alpha);
  const first = stops[0];
  const last = stops[stops.length - 1];
  if (t <= first.at) return { pre: pre(first), alpha: first.alpha };
  if (t >= last.at) return { pre: pre(last), alpha: last.alpha };
  const i = stops.findIndex((s) => s.at > t);
  const [a, b] = [stops[i - 1], stops[i]];
  const k = b.at === a.at ? 1 : (t - a.at) / (b.at - a.at);
  const [pa, pb] = [pre(a), pre(b)];
  return { pre: pa.map((c, j) => c + (pb[j] - c) * k), alpha: a.alpha + (b.alpha - a.alpha) * k };
}

/**
 * The backdrop's colour at (x, y), percentages of the viewport, laid over
 * `ground`. Grain is a grey of random lightness: pass "white" or "black" to
 * take its lightest or darkest pixel, or "none" to leave it out.
 */
export function backdropAt(
  layers: BackdropLayer[],
  ground: string,
  x: number,
  y: number,
  grain: "white" | "black" | "none" = "none",
): string {
  let rgb: number[] = parseHex(ground);
  for (const layer of [...layers].reverse()) {
    if (layer.kind === "grain") {
      if (grain === "none") continue;
      const tone = grain === "white" ? 255 : 0;
      rgb = rgb.map((c) => tone * layer.opacity + c * (1 - layer.opacity));
      continue;
    }
    const t =
      layer.kind === "radial"
        ? Math.hypot((x - layer.cx) / layer.rx, (y - layer.cy) / layer.ry)
        : layer.to === "bottom"
          ? y / 100
          : 1 - y / 100;
    const { pre, alpha } = sampleStops(layer.stops, t);
    rgb = rgb.map((c, j) => pre[j] + c * (1 - alpha));
  }
  return toHex(rgb);
}

/**
 * The lowest contrast `fg` has against the backdrop anywhere in the
 * viewport (a grid every `step`%), with the grain at its lightest and its
 * darkest. A glow can be lighter or darker than the ground, so the worst
 * point is searched for, not assumed.
 */
export function worstBackdropContrast(
  fg: string,
  layers: BackdropLayer[],
  ground: string,
  step = 1,
): number {
  let worst = contrastRatio(fg, ground);
  for (let x = 0; x <= 100; x += step) {
    for (let y = 0; y <= 100; y += step) {
      for (const grain of ["white", "black"] as const) {
        worst = Math.min(worst, contrastRatio(fg, backdropAt(layers, ground, x, y, grain)));
      }
    }
  }
  return worst;
}
