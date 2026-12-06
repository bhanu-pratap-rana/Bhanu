import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { contrastRatio, toOklch } from "./contrast";
import { EXIT_GLOW } from "./core-stage";
import {
  FLOOR_SHADE_GLSL,
  PRISM_SHADE_GLSL,
  SHADE,
  type Rgb,
  type ShadeColors,
  type ShadeGeometry,
  type ShadeState,
  contactShadow,
  contactShadowColor,
  hexToLinear,
  hsv,
  linearToSrgb,
  shadeFloor,
  shadePrism,
  splitTone,
  toneCurve,
  toneMap,
  warmPath,
  warmth,
  withHalo,
} from "./core-shading";
import { approach } from "./scene-state";

// The real tokens, so the test guards what the page ships.
const css = readFileSync(fileURLToPath(new URL("../app/globals.css", import.meta.url)), "utf8");

function tokens(selector: string): Record<string, string> {
  const start = css.indexOf(`${selector} {`);
  if (start < 0) throw new Error(`no ${selector} block in globals.css`);
  const block = css.slice(start, css.indexOf("}", start));
  const out: Record<string, string> = {};
  for (const m of block.matchAll(/(--[\w-]+)\s*:\s*([^;]+);/g)) out[m[1]] = m[2].trim();
  return out;
}

function sceneColors(t: Record<string, string>): ShadeColors {
  return {
    body: hexToLinear(t["--scene-body"]),
    edge: hexToLinear(t["--scene-edge"]),
    mist: hexToLinear(t["--scene-mist"]),
    accent: hexToLinear(t["--scene-accent"]),
    hot: hexToLinear(t["--scene-hot"]),
    rim: hexToLinear(t["--scene-rim"]),
    add: Number(t["--scene-add"]),
  };
}

const themeTokens = {
  dark: tokens(":root"),
  light: tokens(':root[data-theme="light"]'),
};

const themes = {
  dark: sceneColors(themeTokens.dark),
  light: sceneColors(themeTokens.light),
};

// Geometry as the camera sees it at its resting elevation (0.62 rad): the
// top faces it at ~35 degrees (fresnel ~0.11), lit by the key light (~0.8).
const TOP = { top: 1, side: 0, y: 1, fres: 0.114, lambert: 0.8, edge: 0 };
const SIDE = { top: 0, side: 1, d: 1, fres: 0.03, lambert: 0.35, edge: 0 };

const litCases: Record<string, ShadeGeometry> = {
  "top centre": { ...TOP, d: 0 },
  "top middle": { ...TOP, d: 0.5 },
  "top edge": { ...TOP, d: 0.8 },
  "lit rim": { ...TOP, d: 0.95, edge: 1 },
  "side mid": { ...SIDE, y: 0.5 },
  "side in shadow": { ...SIDE, y: 0.5, lambert: 0, fres: 0.27 },
  "side foot": { ...SIDE, y: 0.1 },
  "side top rim": { ...SIDE, y: 1, edge: 1 },
  corner: { ...SIDE, y: 0.5, edge: 0.6 },
};

/** Every steady glow the core shows (scene-state's levels, pulled, cited). */
const GLOWS = [0.28, 0.45, 0.62, 0.8, 1];

const state = (s: Partial<ShadeState>): ShadeState => ({ glow: 0, glowScale: 1, sect: 0, hover: 0, dim: 1, ...s });
const display = (c: ShadeColors, g: ShadeGeometry, s: Partial<ShadeState>) =>
  linearToSrgb(shadePrism(c, g, state(s)));

describe.each(Object.entries(themes))("%s theme: a lit prism", (_name, colors) => {
  describe.each(Object.entries(litCases))("%s", (_case, geo) => {
    it.each(GLOWS)("is amber, saturated and never clipped at glow %s", (glow) => {
      for (const s of [{ glow }, { glow, hover: 1 }, { glow, sect: 1 }, { glow, dim: 0.3 }]) {
        const px = display(colors, geo, s);
        const { h, s: sat } = hsv(px);
        expect(h, JSON.stringify(s)).toBeGreaterThanOrEqual(25);
        expect(h, JSON.stringify(s)).toBeLessThanOrEqual(50);
        expect(sat, JSON.stringify(s)).toBeGreaterThanOrEqual(0.6);
        for (const ch of px) expect(ch, JSON.stringify(s)).toBeLessThan(0.995);
      }
    });

    // The hero exit dims a lit note's light (presence glow down to
    // EXIT_GLOW) and the core settles (dim 0.65): it must stay amber, only
    // darker. Hue comes from the note's own glow, never the dimmed one.
    it.each(GLOWS)("stays amber while the hero exit dims glow %s", (glow) => {
      for (const glowScale of [EXIT_GLOW, 0.7]) {
        for (const dim of [1, 0.65]) {
          const s = { glow, glowScale, dim };
          const px = display(colors, geo, s);
          const { h, s: sat } = hsv(px);
          expect(h, JSON.stringify(s)).toBeGreaterThanOrEqual(25);
          expect(h, JSON.stringify(s)).toBeLessThanOrEqual(50);
          expect(sat, JSON.stringify(s)).toBeGreaterThanOrEqual(0.6);
        }
      }
    });

    // A note switching off eases its glow from a level to 0 (every demo
    // step), passing every value between: it fades through deep amber and
    // deep indigo (the V4 block below), never through pink, mauve or purple.
    it("never turns pink or purple while its glow fades out", () => {
      for (let i = 1; i <= 64; i++) {
        const glow = i * 0.005;
        for (const glowScale of [1, EXIT_GLOW]) {
          for (const dim of [1, 0.65]) {
            const s = { glow, glowScale, dim };
            const { h, s: sat } = hsv(display(colors, geo, s));
            if (h >= 280 && h <= 360) expect(sat, JSON.stringify({ ...s, h })).toBeLessThan(0.2);
          }
        }
      }
    });
  });

  it("runs hot (pale gold) at the centre, marigold in the middle, saffron at the edge", () => {
    const hue = (d: number) => hsv(display(colors, { ...TOP, d }, { glow: 1 })).h;
    expect(hue(0)).toBeGreaterThan(hue(0.5));
    expect(hue(0.5)).toBeGreaterThan(hue(0.95));
    // The centre is the brightest and palest part of the top.
    const centre = display(colors, { ...TOP, d: 0 }, { glow: 1 });
    const edge = display(colors, { ...TOP, d: 0.8 }, { glow: 1 });
    expect(centre[1]).toBeGreaterThan(edge[1]);
    expect(Math.min(...centre)).toBeGreaterThan(Math.min(...edge));
  });

  it("is the brightest thing in the core", () => {
    const litTop = hsv(display(colors, { ...TOP, d: 0 }, { glow: 1 })).v;
    const unlitTop = hsv(display(colors, { ...TOP, d: 0 }, {})).v;
    if (colors.add) expect(litTop).toBeGreaterThan(unlitTop);
    else expect(litTop).toBeGreaterThan(0.9);
  });
});

describe.each(Object.entries(themes))("%s theme: an unlit prism", (_name, colors) => {
  it("keeps electric-indigo edges", () => {
    for (const geo of [litCases["lit rim"], litCases["side top rim"], litCases.corner]) {
      const { h } = hsv(display(colors, geo, {}));
      expect(h).toBeGreaterThanOrEqual(220);
      expect(h).toBeLessThanOrEqual(250);
    }
  });

  it("has an indigo top", () => {
    const { h } = hsv(display(colors, { ...TOP, d: 0 }, {}));
    expect(h).toBeGreaterThanOrEqual(220);
    expect(h).toBeLessThanOrEqual(250);
  });

  it("turns its edge cyan on hover", () => {
    const { h } = hsv(display(colors, litCases["lit rim"], { hover: 1 }));
    expect(h).toBeGreaterThanOrEqual(180);
    expect(h).toBeLessThanOrEqual(205);
  });
});

describe("the halo over a lit top (dark ground)", () => {
  it.each(GLOWS)("keeps the centre gold, not white, at glow %s", (glow) => {
    const c = themes.dark;
    const px = withHalo(display(c, { ...TOP, d: 0 }, { glow }), c.rim, glow);
    const { h, s } = hsv(px);
    expect(h).toBeGreaterThanOrEqual(25);
    expect(h).toBeLessThanOrEqual(50);
    expect(s).toBeGreaterThanOrEqual(0.6);
  });
});

describe("the shader source", () => {
  /** Values the renderer sets as uniforms (on the CPU), not written into the GLSL. */
  const UNIFORM_SET = new Set([
    "HALO_ALPHA",
    "FLOOR_ALPHA_DARK",
    "FLOOR_ALPHA_LIGHT",
    "CONTACT_SHADOW_DARK",
    "CONTACT_SHADOW_LIGHT",
    "CONTACT_DEPTH",
    "CONTACT_CHROMA",
  ]);

  it("is built from the same constants the mirror uses", () => {
    const glsl = PRISM_SHADE_GLSL + FLOOR_SHADE_GLSL;
    for (const [name, value] of Object.entries(SHADE)) {
      if (UNIFORM_SET.has(name)) continue;
      expect(glsl, name).toContain(Number.isInteger(value) ? value.toFixed(1) : String(value));
    }
    expect(glsl).not.toMatch(/\$\{/);
  });

  it("takes the hue from the undimmed glow and dims only the light", () => {
    expect(PRISM_SHADE_GLSL).toMatch(/smoothstep\([^;]*clamp\(glow, 0\.0, 1\.0\)\)/);
    expect(PRISM_SHADE_GLSL).toContain("glow * uGlowScale");
    expect(PRISM_SHADE_GLSL).toContain("warmPath(restBody, deepCold, warmBody, w)");
    expect(PRISM_SHADE_GLSL).not.toContain("crossWarm");
  });

  it("grades in order: split tone, then the tone curve, then the lit peak", () => {
    const at = (s: string) => PRISM_SHADE_GLSL.indexOf(s);
    expect(at("col = splitTone(")).toBeGreaterThan(0);
    expect(at("col = toneMap(col)")).toBeGreaterThan(at("col = splitTone("));
    expect(at("float peak = max(col.r")).toBeGreaterThan(at("col = toneMap(col)"));
  });

  // The renderer compiles these strings: it must call them as the mirror is
  // called, or the tests below guard a shader the page never runs.
  it("is what the renderer compiles and calls", () => {
    const renderer = readFileSync(
      fileURLToPath(new URL("../components/scene/core-renderer.ts", import.meta.url)),
      "utf8",
    );
    expect(renderer).toContain("${PRISM_SHADE_GLSL}");
    expect(renderer).toContain("${FLOOR_SHADE_GLSL}");
    expect(renderer).toMatch(/shadePrism\(top, side, d, across, vLocal\.y, fres, lambert, edge, vGlow, vSect, vHover\)/);
    expect(renderer).toContain("gl_FragColor = shadeFloor(r)");
    // The glass gradient runs toward the key light, the same light lambert uses.
    expect(renderer).toMatch(/normalize\(vec2\(-0\.45, 0\.4\)\)/);
    expect(renderer).toMatch(/normalize\(vec3\(-0\.45, 0\.8, 0\.4\)\)/);
  });
});

// ---- F6: the grade ------------------------------------------------------------

/** Seeded: the same colours every run. */
function* seeded(n: number, seed = 7): Generator<Rgb> {
  let s = seed;
  const next = () => {
    s = (s * 16807) % 2147483647;
    return s / 2147483647;
  };
  for (let i = 0; i < n; i++) yield [next() * 1.6, next() * 1.6, next() * 1.6];
}

describe("the tone curve (F6, ACES-style)", () => {
  it("starts at black and never decreases", () => {
    expect(toneCurve(0)).toBe(0);
    let prev = 0;
    for (let i = 1; i <= 3000; i++) {
      const y = toneCurve(i * 0.001);
      expect(y, String(i * 0.001)).toBeGreaterThanOrEqual(prev);
      prev = y;
    }
  });

  it("never passes 1: a bright input rolls off instead of clipping", () => {
    for (let i = 0; i <= 3000; i++) expect(toneCurve(i * 0.001)).toBeLessThanOrEqual(1);
    expect(toneCurve(SHADE.TONE_WHITE)).toBeCloseTo(1, 9);
    expect(toneCurve(1)).toBeLessThan(1);
    expect(toneCurve(1)).toBeGreaterThan(0.95);
  });

  it("deepens the shadows a little (the toe) and grades rather than replaces the mids", () => {
    expect(toneCurve(0.05)).toBeLessThan(0.05);
    expect(toneCurve(0.05)).toBeGreaterThan(0.035);
    for (let i = 15; i <= 85; i++) expect(Math.abs(toneCurve(i / 100) - i / 100)).toBeLessThanOrEqual(0.08);
  });

  it("is applied to the brightest channel, so hue and saturation hold and no channel clips", () => {
    for (const c of seeded(400)) {
      const out = toneMap(c);
      expect(Math.max(...out)).toBeLessThanOrEqual(1 + 1e-12);
      const peak = Math.max(...c);
      if (peak < 1e-3) continue;
      const before = hsv(c.map((x) => x / peak) as unknown as Rgb);
      const after = hsv(out.map((x) => x / Math.max(...out)) as unknown as Rgb);
      expect(after.h).toBeCloseTo(before.h, 6);
      expect(after.s).toBeCloseTo(before.s, 6);
    }
    expect(toneMap([0, 0, 0])).toEqual([0, 0, 0]);
  });
});

describe("the split tone (F6): cooler shadows, warmer highlights", () => {
  const grey: Rgb = [0.4, 0.4, 0.4];

  it("leaves a colour alone at zero", () => {
    expect(splitTone(grey, 0, 0)).toEqual(grey);
  });

  it("cools a shadow (more blue than red) and warms a highlight (more red than blue)", () => {
    const [r1, , b1] = splitTone(grey, 1, 0);
    expect(b1).toBeGreaterThan(r1);
    const [r2, , b2] = splitTone(grey, 0, 1);
    expect(r2).toBeGreaterThan(b2);
  });

  it("is slight: no channel moves more than 10%", () => {
    for (const [s, h] of [[1, 0], [0, 1], [1, 1]]) {
      const out = splitTone(grey, s, h);
      for (const ch of out) expect(Math.abs(ch / 0.4 - 1)).toBeLessThanOrEqual(0.1);
    }
  });
});

const toHex = (rgb: Rgb) =>
  `#${rgb.map((c) => Math.round(Math.min(1, Math.max(0, c)) * 255).toString(16).padStart(2, "0")).join("")}`;
const oklab = (hex: string) => {
  const [L, C, h] = toOklch(hex);
  return [L, C * Math.cos((h * Math.PI) / 180), C * Math.sin((h * Math.PI) / 180)];
};
/** OKLab distance: about 0.02 is a just-visible step. */
const deltaE = (a: string, b: string) => {
  const [x, y] = [oklab(a), oklab(b)];
  return Math.hypot(x[0] - y[0], x[1] - y[1], x[2] - y[2]);
};

// The side stage (core-stage SIDE_EL 0.96 rad): cells about 30px across,
// tops seen from about 55 degrees (fresnel ~0.014). Its reading cell is
// sect 0.5 + hover 1, the rest of the section sect 0.5 (S-STAGE's contract).
const SIDE_TOP: ShadeGeometry = { top: 1, side: 0, y: 1, d: 0.3, fres: 0.014, lambert: 0.8, edge: 0 };
const SIDE_RIM: ShadeGeometry = { ...SIDE_TOP, d: 0.97, edge: 1 };
const SIDE_FACE: ShadeGeometry = { top: 0, side: 1, d: 1, y: 0.5, fres: 0.1, lambert: 0.35, edge: 0 };

describe.each(Object.entries(themes))("%s theme: the side stage reads at 30px", (name, colors) => {
  const ground = themeTokens[name as keyof typeof themeTokens]["--ground"];
  const px = (geo: ShadeGeometry, s: Partial<ShadeState>) => toHex(display(colors, geo, s));
  const unlit = px(SIDE_TOP, {});
  const section = px(SIDE_TOP, { sect: 0.5 });
  const reading = px(SIDE_TOP, { sect: 0.5, hover: 1 });

  it("separates unlit, section and reading cells by visible steps", () => {
    expect(deltaE(section, unlit), `${section} vs ${unlit}`).toBeGreaterThanOrEqual(0.035);
    expect(deltaE(reading, section), `${reading} vs ${section}`).toBeGreaterThanOrEqual(0.08);
  });

  it("keeps the reading cell cool: the raised cell is never warm", () => {
    const [, , h] = toOklch(reading);
    expect(h).toBeGreaterThanOrEqual(190);
    expect(h).toBeLessThanOrEqual(285);
  });

  it("draws the resting edges as a mark (3:1 on the ground)", () => {
    expect(contrastRatio(px(SIDE_RIM, {}), ground)).toBeGreaterThanOrEqual(3);
  });

  it("lifts the unlit body off the ground", () => {
    expect(contrastRatio(unlit, ground)).toBeGreaterThanOrEqual(name === "light" ? 1.4 : 1.6);
    expect(contrastRatio(px(SIDE_FACE, {}), ground)).toBeGreaterThanOrEqual(name === "light" ? 1.8 : 1.1);
  });
});

describe("light theme: the darker unlit body", () => {
  it("is the reviewer's deeper lavender (about #c3cbf0), not near-white on paper", () => {
    // A side face, lit so the body's shading factor (0.55 + 0.75 x lambert)
    // is 1, at its top (y 1), facing the camera: the body colour itself.
    const geo: ShadeGeometry = { top: 0, side: 1, d: 1, y: 1, fres: 0, lambert: 0.6, edge: 0 };
    const [L] = toOklch(toHex(linearToSrgb(shadePrism(themes.light, geo, state({})))));
    expect(L).toBeLessThanOrEqual(toOklch("#cbd2f3")[0]);
    expect(L).toBeGreaterThanOrEqual(toOklch("#b4bde8")[0]);
  });

  it("leaves the dark theme's body as it was", () => {
    const geo = { ...SIDE_TOP, lambert: 0.6 };
    const px = shadePrism(themes.dark, geo, state({}));
    // Same body token, same shading: only the tone curve's toe may move it.
    expect(hsv(linearToSrgb(px)).h).toBeGreaterThanOrEqual(220);
    expect(hsv(linearToSrgb(px)).h).toBeLessThanOrEqual(250);
  });
});

describe.each(Object.entries(themes))("%s theme: glass tops (F6)", (_name, colors) => {
  it("an unlit top runs lighter toward the key light, like glass", () => {
    const near = hsv(display(colors, { ...SIDE_TOP, across: 1 }, {})).v;
    const far = hsv(display(colors, { ...SIDE_TOP, across: -1 }, {})).v;
    expect(near).toBeGreaterThan(far * 1.04);
  });

  it("a lit top keeps its own gradient: the glass sheen is for unlit cells only", () => {
    const near = display(colors, { ...SIDE_TOP, across: 1 }, { glow: 1 });
    const far = display(colors, { ...SIDE_TOP, across: -1 }, { glow: 1 });
    for (let i = 0; i < 3; i++) expect(near[i]).toBeCloseTo(far[i], 9);
  });
});

describe("the floor's contact shadow", () => {
  it("is darkest under the core and gone before the floor ring", () => {
    expect(SHADE.CONTACT_OUT).toBeLessThan(SHADE.FLOOR_RING);
    let prev = Infinity;
    for (let i = 0; i <= 100; i++) {
      const r = i / 100;
      const a = contactShadow(r, 0);
      expect(a).toBeLessThanOrEqual(prev);
      prev = a;
      if (r >= SHADE.CONTACT_OUT) expect(a).toBe(0);
    }
    expect(contactShadow(0, 0)).toBeCloseTo(SHADE.CONTACT_SHADOW_LIGHT, 9);
  });

  it("is a light-theme shadow: on a dark ground the core stands in its own light", () => {
    for (let i = 0; i <= 100; i++) expect(contactShadow(i / 100, 1)).toBe(0);
  });

  it("darkens the paper under the light-theme core, and only there", () => {
    const ground = themeTokens.light["--ground"];
    const g = linearToSrgb(hexToLinear(ground));
    const at = (r: number) => {
      const { color, alpha } = shadeFloor(themes.light, r, 1);
      const c = linearToSrgb(color);
      return toHex([0, 1, 2].map((i) => c[i] * alpha + g[i] * (1 - alpha)) as unknown as Rgb);
    };
    expect(contrastRatio(at(0.3), ground)).toBeGreaterThanOrEqual(1.25);
    expect(contrastRatio(at(0.97), ground)).toBeLessThan(1.05);
  });

  it("leaves the dark floor exactly as it was: the edge-coloured pool and ring", () => {
    for (const r of [0, 0.3, 0.86, 0.95]) {
      const { color, alpha } = shadeFloor(themes.dark, r, 1);
      for (let i = 0; i < 3; i++) expect(color[i]).toBeCloseTo(themes.dark.edge[i], 9);
      // The floor fragment as it was before the contact shadow.
      const smooth = (e0: number, e1: number, x: number) => {
        const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0)));
        return t * t * (3 - 2 * t);
      };
      const pool = (1 - smooth(0, 1, r)) * SHADE.FLOOR_ALPHA_DARK;
      const ring = (1 - smooth(0, 0.01, Math.abs(r - SHADE.FLOOR_RING))) * 0.35 * SHADE.FLOOR_ALPHA_DARK;
      expect(alpha).toBeCloseTo(pool + ring, 9);
    }
  });

  it("is a cool, mostly grey shadow: darker than the edge and far less saturated", () => {
    const edge = linearToSrgb(themes.light.edge);
    const shadow = linearToSrgb(contactShadowColor(themes.light.edge));
    expect(hsv(shadow).s).toBeLessThan(hsv(edge).s * 0.5);
    expect(hsv(shadow).v).toBeLessThan(hsv(edge).v * 0.5);
    const { h } = hsv(shadow);
    expect(h).toBeGreaterThanOrEqual(200);
    expect(h).toBeLessThanOrEqual(260);
  });

  it("fades with the core", () => {
    expect(shadeFloor(themes.light, 0.2, 0.5).alpha).toBeCloseTo(shadeFloor(themes.light, 0.2, 1).alpha / 2, 1);
    expect(shadeFloor(themes.light, 0.2, 0).alpha).toBe(0);
  });
});

// V4 (red-team critique): partially lit and fading prisms read as grey or
// muddy brown. A prism crossing between cold and warm now runs
// dim amber -> deep amber -> (valley) -> deep indigo -> indigo, saturated
// all the way. The one exception is the light theme's last stretch into the
// resting prism itself, which is pale lavender by design (--scene-body,
// HSV saturation ~0.12-0.29): there the prism is a light indigo tint, never
// greyer than at rest.
describe.each(Object.entries(themes))("%s theme: the cold-warm path (V4)", (name, colors) => {
  const MIN_SAT = 0.35;
  /** Below this glow a light-theme prism may be the pale tint of its resting colour. */
  const LIGHT_TINT_GLOW = 0.08;
  const WARM_HUE: [number, number] = [10, 55];
  const COOL_HUE: [number, number] = [180, 255];
  const inBand = (h: number, [lo, hi]: [number, number]) => h >= lo && h <= hi;

  /** Why this step fails, or null. (One expect per sweep: thousands of samples.) */
  function fault(geo: ShadeGeometry, s: ShadeState, label: string): string | null {
    const { h, s: sat, v } = hsv(linearToSrgb(shadePrism(colors, geo, s)));
    const why = () => JSON.stringify({ label, ...s, h: Math.round(h), sat: +sat.toFixed(3), v: +v.toFixed(3) });
    if (!inBand(h, WARM_HUE) && !inBand(h, COOL_HUE)) return why();
    let floor = MIN_SAT;
    if (name === "light" && s.glow < LIGHT_TINT_GLOW && inBand(h, COOL_HUE)) {
      const rest = hsv(linearToSrgb(shadePrism(colors, geo, { ...s, glow: 0 })));
      floor = Math.min(MIN_SAT, rest.s) - 1e-9;
    }
    return sat >= floor ? null : why();
  }

  const variants: Partial<ShadeState>[] = [
    {},
    { glowScale: EXIT_GLOW },
    { glowScale: 0.7, dim: 0.65 },
    { glowScale: EXIT_GLOW, dim: 0.65 },
    { hover: 1 },
    { sect: 1 },
  ];

  it.each(Object.entries(litCases))("%s: every glow from 0 to 0.3 (dense sweep)", (label, geo) => {
    const faults: string[] = [];
    for (let i = 0; i <= 600; i++) {
      const glow = i * 0.0005;
      for (const v of variants) {
        const f = fault(geo, state({ ...v, glow }), label);
        if (f) faults.push(f);
      }
    }
    expect(faults.slice(0, 5)).toEqual([]);
  });

  // The renderer eases glow at rate 6/s (core-renderer approach(..., 6, dt)):
  // walk every steady level out to dark and back in, frame by frame.
  it.each(Object.entries(litCases))("%s: fades out and in, frame by frame", (label, geo) => {
    const RATE = 6;
    const faults: string[] = [];
    for (const dt of [1 / 120, 1 / 60, 1 / 30]) {
      for (const level of GLOWS) {
        for (const [from, to] of [[level, 0], [0, level]]) {
          let glow = from;
          for (let t = 0; t < 2.5; t += dt) {
            glow = approach(glow, to, RATE, dt);
            for (const v of variants.slice(0, 4)) {
              const f = fault(geo, state({ ...v, glow }), `${label} ${from}->${to}`);
              if (f) faults.push(f);
            }
          }
        }
      }
    }
    expect(faults.slice(0, 5)).toEqual([]);
  });

  it("darkens through the valley: the hand-over is the darkest point of the path", () => {
    const geo = litCases["side mid"];
    const value = (glow: number) => hsv(display(colors, geo, { glow })).v;
    const valley = Math.min(value(0.1249), value(0.1251));
    for (const glow of [0, 0.03, 0.06, 0.2, 0.25, 0.28]) expect(value(glow)).toBeGreaterThan(valley);
  });

  it("hands over at the midpoint, cool below it and warm above it", () => {
    const geo = litCases["top middle"];
    expect(inBand(hsv(display(colors, geo, { glow: 0.12 })).h, COOL_HUE)).toBe(true);
    expect(inBand(hsv(display(colors, geo, { glow: 0.13 })).h, WARM_HUE)).toBe(true);
  });
});

describe("warmPath", () => {
  const cold = [0.1, 0.2, 0.9] as const;
  const deep = [0.01, 0.02, 0.1] as const;
  const warm = [0.9, 0.4, 0.05] as const;

  it("starts cold and ends warm, exactly", () => {
    expect(warmPath(cold, deep, warm, 0)).toEqual(cold);
    expect(warmPath(cold, deep, warm, 1)).toEqual(warm);
  });

  it("never mixes the two sides: each half is a scaled blend of its own colours", () => {
    for (let i = 0; i <= 100; i++) {
      const t = i / 100;
      const [r, , b] = warmPath(cold, deep, warm, t);
      if (t < 0.5) expect(b).toBeGreaterThan(r);
      else expect(r).toBeGreaterThan(b);
    }
  });

  it("is darkest at the hand-over", () => {
    const lum = (t: number) => warmPath(cold, deep, warm, t).reduce((a, x) => a + x, 0);
    const valley = Math.min(lum(0.4999), lum(0.5));
    for (const t of [0, 0.2, 0.4, 0.6, 0.8, 1]) expect(lum(t)).toBeGreaterThanOrEqual(valley - 1e-12);
    expect(warmth(SHADE.WARM_ONSET / 2)).toBeCloseTo(0.5, 9);
  });
});
