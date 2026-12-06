import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import {
  backdropAt,
  contrastRatio,
  mixOklab,
  over,
  parseBackdrop,
  parseStopColor,
  toOklch,
  worstBackdropContrast,
  type BackdropLayer,
} from "./contrast";

const css = readFileSync(fileURLToPath(new URL("../app/globals.css", import.meta.url)), "utf8");

/** The custom properties of the first block that opens with `selector {`. */
function tokens(selector: string): Record<string, string> {
  const start = css.indexOf(`${selector} {`);
  if (start < 0) throw new Error(`no ${selector} block in globals.css`);
  const end = css.indexOf("}", start);
  const block = css.slice(start, end);
  const out: Record<string, string> = {};
  for (const m of block.matchAll(/(--[\w-]+)\s*:\s*([^;]+);/g)) out[m[1]] = m[2].trim();
  return out;
}

/**
 * Both blocks apply to <html>: light overrides night, and a token that is
 * only `var(--other)` resolves to the other's value in the same theme (the
 * aliases --surface and --muted, for one).
 */
function palette(own: Record<string, string>, base: Record<string, string> = {}) {
  const all = { ...base, ...own };
  const resolve = (name: string, seen: string[] = []): string => {
    const value = all[name];
    if (value === undefined) throw new Error(`no ${name} token`);
    const ref = /^var\((--[\w-]+)\)$/.exec(value);
    if (!ref) return value;
    if (seen.includes(ref[1])) throw new Error(`token cycle at ${name}`);
    return resolve(ref[1], [...seen, name]);
  };
  return { raw: all, get: (name: string) => resolve(name) };
}

const night = tokens(":root");
const themes = {
  dark: { p: palette(night), muted: 7, accent: 7 },
  light: { p: palette(tokens(':root[data-theme="light"]'), night), muted: 7, accent: 4.5 },
};

// The tonal ladder (plan F1): the page, then raised (cards, alternate
// sections), panel (copilot window, compact bar, launcher), overlay
// (tooltips, menus) and inset (a well cut into a panel: the composer).
const RISING = ["--ground", "--surface-1", "--surface-2", "--surface-3"] as const;
const SURFACES = [...RISING, "--surface-4"] as const;

describe.each(Object.entries(themes))("%s palette", (_name, { p, muted, accent }) => {
  const ratio = (fg: string, bg: string) => contrastRatio(p.get(fg), p.get(bg));
  const worstOn = (fg: string, on: readonly string[] = SURFACES) =>
    Math.min(...on.map((bg) => ratio(fg, bg)));

  it("defines every colour token as a hex value", () => {
    for (const name of [
      ...SURFACES,
      "--surface",
      "--ink",
      "--ink-2",
      "--ink-3",
      "--muted",
      "--accent",
      "--on-accent",
      "--mark-accent",
      "--mark-cool",
      "--hairline",
      "--control",
      "--scene-body",
      "--scene-edge",
      "--scene-mist",
      "--scene-accent",
      "--scene-hot",
      "--scene-rim",
    ]) {
      expect(p.get(name), name).toMatch(/^#[0-9a-f]{6}$/i);
    }
  });

  it("keeps the old names working: --surface is the panel, --muted is ink-2", () => {
    expect(p.get("--surface")).toBe(p.get("--surface-2"));
    expect(p.get("--muted")).toBe(p.get("--ink-2"));
  });

  it("rises a few steps of lightness from ground to overlay", () => {
    const L = RISING.map((name) => toOklch(p.get(name))[0]);
    for (let i = 1; i < L.length; i += 1) {
      const step = L[i] - L[i - 1];
      expect(step, `${RISING[i - 1]} -> ${RISING[i]}`).toBeGreaterThan(0.005);
      expect(step, `${RISING[i - 1]} -> ${RISING[i]}`).toBeLessThan(0.05);
    }
  });

  it("sets the inset well below the panel it is cut into", () => {
    const [inset, panel, ground] = ["--surface-4", "--surface-2", "--ground"].map(
      (name) => toOklch(p.get(name))[0],
    );
    expect(inset).toBeLessThan(panel);
    expect(Math.abs(inset - ground)).toBeLessThan(0.05);
  });

  // Plan F2: fixed targets in place of ad-hoc muted mixes, on every step.
  it("ink is >= 12:1, ink-2 >= 7:1 and ink-3 >= 4.5:1 on every surface", () => {
    expect(worstOn("--ink")).toBeGreaterThanOrEqual(12);
    expect(worstOn("--ink-2")).toBeGreaterThanOrEqual(7);
    expect(worstOn("--ink-3")).toBeGreaterThanOrEqual(4.5);
  });

  it("the three inks are three distinct steps", () => {
    expect(ratio("--ink", "--ground")).toBeGreaterThan(ratio("--ink-2", "--ground") + 3);
    expect(ratio("--ink-2", "--ground")).toBeGreaterThan(ratio("--ink-3", "--ground") + 1);
  });

  it(`muted (ink-2) is >= ${muted}:1 on ground and surface`, () => {
    expect(ratio("--muted", "--ground")).toBeGreaterThanOrEqual(muted);
    expect(ratio("--muted", "--surface")).toBeGreaterThanOrEqual(muted);
  });

  // Text accent is set on the page and on raised surfaces, not in the inset.
  it(`accent text is >= ${accent}:1 on ground, raised, panel and overlay`, () => {
    expect(worstOn("--accent", RISING)).toBeGreaterThanOrEqual(accent);
  });

  it("on-accent is >= 4.5:1 on accent", () => {
    expect(ratio("--on-accent", "--accent")).toBeGreaterThanOrEqual(4.5);
  });

  // WCAG 1.4.11: marks that carry state (tick, scroll-spy underline, live
  // dot, focus) and control edges need 3:1 against whatever they sit on.
  it("mark-accent, mark-cool and control are >= 3:1 on every surface", () => {
    expect(worstOn("--mark-accent")).toBeGreaterThanOrEqual(3);
    expect(worstOn("--mark-cool")).toBeGreaterThanOrEqual(3);
    expect(worstOn("--control")).toBeGreaterThanOrEqual(3);
  });

  // Plan F3: marigold is the copilot's colour, cool is focus and hover.
  it("mark-accent is marigold and mark-cool is cool, far apart in hue", () => {
    const [, warmC, warmH] = toOklch(p.get("--mark-accent"));
    const [, coolC, coolH] = toOklch(p.get("--mark-cool"));
    expect(warmH).toBeGreaterThanOrEqual(55);
    expect(warmH).toBeLessThanOrEqual(85);
    expect(warmC).toBeGreaterThan(0.1);
    expect(coolH).toBeGreaterThanOrEqual(190);
    expect(coolH).toBeLessThanOrEqual(280);
    expect(coolC).toBeGreaterThan(0.06);
    expect(Math.abs(warmH - coolH)).toBeGreaterThan(110);
  });

  it("the accent text and the accent mark are the same marigold family", () => {
    const [, , textH] = toOklch(p.get("--accent"));
    const [, , markH] = toOklch(p.get("--mark-accent"));
    expect(Math.abs(textH - markH)).toBeLessThan(20);
  });

  it("hairlines fade at both ends and follow --hairline", () => {
    const fade = p.raw["--hairline-fade"];
    expect(fade).toMatch(/^linear-gradient\(90deg,\s*transparent\b/);
    expect(fade).toMatch(/\btransparent\)$/);
    expect(fade).toContain("var(--hairline)");
  });

  it("glass is the panel, tinted and translucent, with a highlight line", () => {
    expect(p.raw["--glass"]).toMatch(/^color-mix\(in oklab, var\(--surface-2\) \d+%, transparent\)$/);
    expect(p.raw["--glass-highlight"]).toMatch(/^color-mix\(in oklab, .+ \d+%, transparent\)$/);
  });
});

describe("night ladder", () => {
  const p = themes.dark.p;

  it("warms slightly as it rises: hue moves from indigo toward violet", () => {
    const H = RISING.map((name) => toOklch(p.get(name))[2]);
    for (let i = 1; i < H.length; i += 1) expect(H[i], RISING[i]).toBeGreaterThan(H[i - 1]);
    expect(H[H.length - 1] - H[0]).toBeLessThan(12);
  });

  it("uses marigold itself for marks", () => {
    expect(p.get("--mark-accent")).toBe(p.get("--accent"));
  });
});

describe("day ladder (plan F7)", () => {
  const p = themes.light.p;

  it("is warm paper, not lavender-grey", () => {
    for (const name of SURFACES.filter((s) => s !== "--surface-3")) {
      const [, C, H] = toOklch(p.get(name));
      expect(H, name).toBeGreaterThanOrEqual(60);
      expect(H, name).toBeLessThanOrEqual(100);
      expect(C, name).toBeGreaterThan(0.005);
    }
  });

  it("keeps deep indigo ink", () => {
    const [, C, H] = toOklch(p.get("--ink"));
    expect(H).toBeGreaterThan(250);
    expect(H).toBeLessThan(290);
    expect(C).toBeGreaterThan(0.04);
  });

  it("splits the three accents: text brown, brighter mark, brightest scene light", () => {
    const L = (name: string) => toOklch(p.get(name))[0];
    expect(L("--accent")).toBeLessThan(L("--mark-accent"));
    expect(L("--mark-accent")).toBeLessThan(L("--scene-accent"));
  });
});

describe("mixOklab", () => {
  it("returns either end at 0 and 1, and is symmetric", () => {
    expect(mixOklab("#5b6cff", "#eef2ff", 1)).toBe("#5b6cff");
    expect(mixOklab("#5b6cff", "#eef2ff", 0)).toBe("#eef2ff");
    expect(mixOklab("#000000", "#ffffff", 0.5)).toBe(mixOklab("#ffffff", "#000000", 0.5));
  });

  it("mixes black and white to oklab's mid grey (L 0.5), not sRGB's", () => {
    // oklab L = 0.5 is about #636363; an sRGB average would be #808080.
    expect(mixOklab("#000000", "#ffffff", 0.5)).toBe("#636363");
  });
});

describe("toOklch", () => {
  it("reads lightness, chroma and hue", () => {
    expect(toOklch("#ffffff")[0]).toBeCloseTo(1, 3);
    expect(toOklch("#000000")[0]).toBeCloseTo(0, 6);
    expect(toOklch("#808080")[1]).toBeLessThan(0.001);
    // Known hues: marigold ~76, cyan ~215, indigo ~270.
    expect(toOklch("#ffb21f")[2]).toBeCloseTo(76.2, 0);
    expect(toOklch("#7fe6ff")[2]).toBeCloseTo(215.4, 0);
    expect(toOklch("#060a1c")[2]).toBeCloseTo(270.4, 0);
  });
});

describe("over", () => {
  it("is the top colour at 1, the bottom at 0, and the sRGB average at 0.5", () => {
    expect(over("#ff0000", 1, "#0000ff")).toBe("#ff0000");
    expect(over("#ff0000", 0, "#0000ff")).toBe("#0000ff");
    expect(over("#ffffff", 0.5, "#000000")).toBe("#808080");
  });
});

// The night sky behind the page (globals.css --backdrop on body::before).
describe("backdrop model", () => {
  const ground = "#000000";
  const glow = (alpha: number) =>
    `radial-gradient(50vw 50vh at 50% 50%, color-mix(in srgb, #ffffff ${alpha}%, transparent) 0%, transparent 100%)`;

  it("reads the three stop colours it allows", () => {
    expect(parseStopColor("transparent")).toEqual({ rgb: [0, 0, 0], alpha: 0 });
    expect(parseStopColor("#102030")).toEqual({ rgb: [16, 32, 48], alpha: 1 });
    expect(parseStopColor("color-mix(in srgb, #ff8a1f 12%, transparent)")).toEqual({
      rgb: [255, 138, 31],
      alpha: 0.12,
    });
    expect(() => parseStopColor("rgb(0 0 0 / 50%)")).toThrow();
    expect(() => parseStopColor("color-mix(in oklab, #ffffff 10%, transparent)")).toThrow();
  });

  it("parses radial, linear and grain layers, top first", () => {
    const grain =
      "url(\"data:image/svg+xml,%3Csvg%3E%3Cfilter id='g'%3E%3CfeTurbulence/%3E%3C/filter%3E%3Crect filter='url(%23g)' opacity='0.03'/%3E%3C/svg%3E\") 0 0 / 180px 180px";
    const layers = parseBackdrop(
      [grain, glow(40), "linear-gradient(to bottom, #000000 0%, transparent 55%)"].join(", "),
    );
    expect(layers.map((l) => l.kind)).toEqual(["grain", "radial", "linear"]);
    expect(layers[0]).toEqual({ kind: "grain", opacity: 0.03 });
    expect(layers[1]).toMatchObject({ kind: "radial", cx: 50, cy: 50, rx: 50, ry: 50 });
    expect(layers[2]).toMatchObject({ kind: "linear", to: "bottom" });
  });

  it("throws on a layer or stop it cannot model, rather than skipping it", () => {
    expect(() => parseBackdrop("conic-gradient(#000000 0%, #ffffff 100%)")).toThrow();
    expect(() => parseBackdrop("radial-gradient(circle at 50% 50%, #000000 0%, transparent 70%)")).toThrow();
    expect(() => parseBackdrop("linear-gradient(45deg, #000000 0%, transparent 70%)")).toThrow();
    expect(() => parseBackdrop("linear-gradient(to bottom, #000000, transparent)")).toThrow();
    expect(() => parseBackdrop('url("data:image/svg+xml,%3Csvg%3E%3C/svg%3E")')).toThrow();
  });

  it("composites a glow's centre over ground, and nothing past its last stop", () => {
    const layers = parseBackdrop(glow(40));
    expect(backdropAt(layers, ground, 50, 50)).toBe(over("#ffffff", 0.4, ground));
    expect(backdropAt(layers, ground, 100, 100)).toBe(ground);
  });

  it("interpolates stops premultiplied: colour to transparent halves the alpha", () => {
    // Half way along the ray: white at 40% alpha -> transparent gives white at 20%.
    const layers = parseBackdrop(glow(40));
    expect(backdropAt(layers, ground, 75, 50)).toBe(over("#ffffff", 0.2, ground));
  });

  it("reads a vignette (transparent centre, colour at the edge)", () => {
    const layers = parseBackdrop(
      "radial-gradient(50vw 50vh at 50% 50%, transparent 50%, color-mix(in srgb, #ffffff 60%, transparent) 100%)",
    );
    expect(backdropAt(layers, ground, 50, 50)).toBe(ground);
    expect(backdropAt(layers, ground, 100, 50)).toBe(over("#ffffff", 0.6, ground));
  });

  it("runs a vertical falloff top to bottom", () => {
    const layers = parseBackdrop("linear-gradient(to bottom, #ffffff 0%, transparent 100%)");
    expect(backdropAt(layers, ground, 30, 0)).toBe("#ffffff");
    expect(backdropAt(layers, ground, 30, 100)).toBe(ground);
    const up = parseBackdrop("linear-gradient(to top, #ffffff 0%, transparent 100%)");
    expect(backdropAt(up, ground, 30, 100)).toBe("#ffffff");
  });

  it("bounds the grain by its lightest and darkest pixel", () => {
    const layers: BackdropLayer[] = [{ kind: "grain", opacity: 0.5 }];
    expect(backdropAt(layers, "#404040", 0, 0)).toBe("#404040");
    expect(backdropAt(layers, "#404040", 0, 0, "white")).toBe(over("#ffffff", 0.5, "#404040"));
    expect(backdropAt(layers, "#404040", 0, 0, "black")).toBe(over("#000000", 0.5, "#404040"));
  });

  it("finds the worst point, which a brighter glow makes lower than the ground", () => {
    const layers = parseBackdrop(glow(40));
    expect(worstBackdropContrast("#ffffff", layers, ground, 5)).toBeLessThan(
      contrastRatio("#ffffff", ground),
    );
    expect(worstBackdropContrast("#ffffff", layers, ground, 5)).toBeCloseTo(
      contrastRatio("#ffffff", over("#ffffff", 0.4, ground)),
      6,
    );
  });
});

// Plan F4: a graded field. Muted and tertiary text, the accent and the
// marks cross it, so each must hold its bar over the worst point of the
// stack (grain at its lightest and darkest included), not only over --ground.
describe.each(Object.entries(themes))("%s backdrop", (name, { p }) => {
  const layers = parseBackdrop(p.raw["--backdrop"]);
  const ground = p.get("--ground");
  const worst = (fg: string) => worstBackdropContrast(p.get(fg), layers, ground, 2);
  const radial = layers.filter((l): l is Extract<BackdropLayer, { kind: "radial" }> => l.kind === "radial");

  it("models every layer of --backdrop", () => {
    // Top-level layers only: the grain's SVG has a url() of its own inside.
    const declared = (p.raw["--backdrop"].match(/(radial-gradient|linear-gradient)\(|url\("/g) ?? []).length;
    expect(declared).toBeGreaterThan(0);
    expect(layers).toHaveLength(declared);
  });

  it("has one warm glow, behind the hero core (right of the copy)", () => {
    // A glow is lit at its centre (a vignette is clear there).
    const warm = radial.filter((l) => {
      const stop = l.stops[0];
      if (stop.alpha === 0) return false;
      const hex = `#${stop.rgb.map((c) => c.toString(16).padStart(2, "0")).join("")}`;
      const [, C, H] = toOklch(hex);
      return C > 0.05 && H >= 30 && H <= 100;
    });
    expect(warm).toHaveLength(1);
    expect(warm[0].cx).toBeGreaterThanOrEqual(55);
    expect(warm[0].stops[0].alpha).toBeLessThanOrEqual(0.3);
  });

  it("has a vertical falloff and a faint vignette", () => {
    expect(layers.some((l) => l.kind === "linear")).toBe(true);
    const vignette = radial.filter((l) => l.stops[0].alpha === 0 && l.stops.at(-1)!.alpha > 0);
    expect(vignette).toHaveLength(1);
    expect(vignette[0].stops.at(-1)!.alpha).toBeLessThanOrEqual(name === "dark" ? 0.6 : 0.1);
  });

  it("has a 2-3% static noise grain, top layer, sized as a tile", () => {
    expect(layers[0]).toMatchObject({ kind: "grain" });
    const grain = layers[0] as Extract<BackdropLayer, { kind: "grain" }>;
    expect(grain.opacity).toBeGreaterThanOrEqual(0.02);
    expect(grain.opacity).toBeLessThanOrEqual(0.03);
    expect(p.raw["--backdrop"]).toMatch(/"\)\s+0 0 \/ \d+px \d+px/);
  });

  it("finds a glow lower in contrast than the bare ground", () => {
    expect(worst("--muted")).toBeLessThan(contrastRatio(p.get("--muted"), ground));
  });

  it("ink >= 7:1, ink-2 >= 6:1, ink-3 and accent text >= 4.5:1 over the worst point", () => {
    expect(worst("--ink")).toBeGreaterThanOrEqual(7);
    expect(worst("--ink-2")).toBeGreaterThanOrEqual(6);
    expect(worst("--ink-3")).toBeGreaterThanOrEqual(4.5);
    expect(worst("--accent")).toBeGreaterThanOrEqual(4.5);
  });

  it("the marks are >= 3:1 over the worst point", () => {
    expect(worst("--mark-accent")).toBeGreaterThanOrEqual(3);
    expect(worst("--mark-cool")).toBeGreaterThanOrEqual(3);
  });
});

describe("night backdrop falloff", () => {
  const p = themes.dark.p;
  const layers = parseBackdrop(p.raw["--backdrop"]);
  const ground = p.get("--ground");

  it("runs from deep indigo at the top to near-black at the foot", () => {
    const top = backdropAt(layers, ground, 30, 0);
    // Bottom centre, clear of the cool glow at the bottom left.
    const foot = backdropAt(layers, ground, 50, 100);
    const [topL, topC, topH] = toOklch(top);
    expect(topH).toBeGreaterThan(255);
    expect(topH).toBeLessThan(290);
    expect(topC).toBeGreaterThan(toOklch(ground)[1]);
    expect(toOklch(foot)[0]).toBeLessThan(topL);
    expect(toOklch(foot)[0]).toBeLessThanOrEqual(toOklch(ground)[0]);
  });
});

// The Devanagari half of the hero lockup (hero.css .lockup-deva):
// color-mix(in oklab, var(--ink) 62%, var(--scene-edge)). Large text, but it
// is the name, so hold it to the body-text bar in both themes.
describe.each(Object.entries(themes))("%s lockup Devanagari", (_name, { p }) => {
  it("is >= 4.5:1 on ground", () => {
    const deva = mixOklab(p.get("--ink"), p.get("--scene-edge"), 0.62);
    expect(contrastRatio(deva, p.get("--ground"))).toBeGreaterThanOrEqual(4.5);
  });

  it("matches the mix hero.css declares", () => {
    const hero = readFileSync(fileURLToPath(new URL("../app/hero.css", import.meta.url)), "utf8");
    const block = hero.slice(hero.indexOf(".lockup-deva {"), hero.indexOf("}", hero.indexOf(".lockup-deva {")));
    expect(block).toContain("color: color-mix(in oklab, var(--ink) 62%, var(--scene-edge));");
  });
});

describe("global-error page", () => {
  // It replaces the root layout, so it cannot read the tokens: its inline
  // colours must be the night palette's values.
  const page = readFileSync(fileURLToPath(new URL("../app/global-error.tsx", import.meta.url)), "utf8");

  it("uses only the night palette's ground, ink and muted", () => {
    const p = themes.dark.p;
    const allowed = new Set(["--ground", "--ink", "--muted"].map((name) => p.get(name).toLowerCase()));
    const used = [...page.matchAll(/#[0-9a-f]{6}\b/gi)].map((m) => m[0].toLowerCase());
    expect(used.length).toBeGreaterThan(0);
    for (const hex of used) expect(allowed, hex).toContain(hex);
  });
});

// The mobile browser chrome (meta theme-color) must match the page ground,
// or a strip of the old colour sits above it.
describe("theme-color", () => {
  const read = (rel: string) => readFileSync(fileURLToPath(new URL(rel, import.meta.url)), "utf8");
  const layout = read("../app/layout.tsx");
  const toggle = read("../components/site/ThemeToggle.tsx");

  it("night chrome matches the night ground", () => {
    const ground = themes.dark.p.get("--ground");
    expect(layout).toContain(`themeColor: "${ground}"`);
    expect(toggle).toContain(`dark: "${ground}"`);
  });

  it("day chrome matches the day ground, in the first-paint script and the toggle", () => {
    const ground = themes.light.p.get("--ground");
    expect(layout).toMatch(new RegExp(`setAttribute\\("content","${ground}"\\)`));
    expect(toggle).toContain(`light: "${ground}"`);
  });
});
