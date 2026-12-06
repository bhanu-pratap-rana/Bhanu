// The memory core's prism colour, in one place: the GLSL the renderer
// compiles and a JS mirror of the same maths, so tests can check what a lit
// prism looks like (amber, never pink, never clipped to white) without a GPU.
// Both read the constants below; change one and both change.
//
// Colours are linear RGB, as three.js hands them to a shader (Color.set
// decodes sRGB); the renderer's <colorspace_fragment> encodes the result.

export type Rgb = readonly [number, number, number];

/** The theme's scene colours, linear RGB. `add` is 1 on dark grounds (light adds), 0 on light. */
export type ShadeColors = {
  body: Rgb;
  edge: Rgb;
  mist: Rgb;
  accent: Rgb;
  hot: Rgb;
  rim: Rgb;
  add: number;
};

/** Where on the prism a fragment is, as the renderer's main() works it out. */
export type ShadeGeometry = {
  /** 1 on the top face. */
  top: number;
  /** 1 on a side face. */
  side: number;
  /** 0 at the centre of the top hexagon, 1 on its edge. */
  d: number;
  /** Height up the side, 0 at the foot, 1 at the top. */
  y: number;
  fres: number;
  lambert: number;
  /** 0..1: how much this fragment is a drawn edge (the top's rim, a corner). */
  edge: number;
  /**
   * Across the top face, -1 on the side away from the key light, 1 on the
   * side toward it (the glass sheen). 0 when left out.
   */
  across?: number;
};

export type ShadeState = {
  /**
   * The note's own glow, undimmed: it alone decides how warm (amber) the
   * prism is, so dimming a lit note never shifts its hue.
   */
  glow: number;
  /**
   * How much of that glow's light shows (the core's presence glow: the hero
   * exit lowers it). Scales brightness only, never hue.
   */
  glowScale: number;
  sect: number;
  hover: number;
  dim: number;
};

/**
 * Tuning. A lit prism leaves the cool body behind entirely: its body and its
 * edge tint become a warm dark taken from the rim, so mixing warm light into
 * it stays amber. (Mixing marigold into indigo is what made it pink.)
 */
export const SHADE = {
  /** A note's own (undimmed) glow at which its prism is fully warm. Below the dimmest steady glow (0.28). */
  WARM_ONSET: 0.25,
  /** Lit body = rim x this on a dark ground: a deep amber-brown. */
  WARM_BODY_DARK: 0.16,
  /** Lit body = rim x this on a light ground: a lighter amber. */
  WARM_BODY_LIGHT: 0.42,
  /** Lit fresnel / top tint = rim x this. */
  WARM_TINT: 0.5,
  /** Where the top's gradient is pure accent: hot inside it, rim beyond. */
  MID_STOP: 0.5,
  /** How far the warm gradient replaces the shaded body at full glow. */
  WARM_MIX: 0.85,
  /** Light added on dark grounds (accent x glow x this). */
  ADD_LIGHT: 0.3,
  /** Warm light up the sides, at the top of a side. */
  SIDE_INNER: 0.45,
  /** A lit fragment's brightest channel stays at or under this (linear): hue kept, never white. */
  LIT_PEAK: 0.9,
  /** Halo over a lit top (dark grounds): rim x glow x this, added on screen. */
  HALO_ALPHA: 0.24,
  /**
   * The deep indigo a fading prism passes through: edge x this. Dark
   * grounds: about the body's own depth. Light grounds: the edge itself, a
   * saturated indigo (darkening the pale body would only make it grey).
   */
  DEEP_INDIGO_DARK: 0.07,
  DEEP_INDIGO_LIGHT: 0.85,
  /** The deep amber a fading prism passes through: its warm colour x this. */
  DEEP_AMBER: 0.55,
  /**
   * Light left at the valley, where deep amber hands over to deep indigo.
   * The hand-over is a step between two dark, saturated colours: any blend
   * of the two would be grey (they are near complements) or magenta.
   */
  VALLEY: 0.35,

  // ---- F6 grade ---------------------------------------------------------------
  /**
   * Light grounds: the resting body moves this far (linear) toward the edge
   * indigo, so #dfe4fb shades as about #c3cbf0: an unlit prism reads on warm
   * paper instead of disappearing into it. Dark grounds keep the token.
   */
  BODY_DEEPEN_LIGHT: 0.28,
  /** How much of a resting edge is drawn, before any lift. Dark: as before. */
  EDGE_REST_DARK: 0.45,
  /** Light grounds draw the resting edges at near full strength: they are the cell's outline there. */
  EDGE_REST_LIGHT: 0.85,
  /** Section (cool) light on a top: mist x sect x this. */
  SECT_MIST_DARK: 0.08,
  SECT_MIST_LIGHT: 0.45,
  /** Hover / reading-row lift on a top: mist x hover x this. */
  HOVER_MIST_DARK: 0.18,
  HOVER_MIST_LIGHT: 0.5,
  /** Glass sheen on an unlit top: brightness x (1 + this x across). */
  GLASS_TOP: 0.12,
  /** Dark grounds: rim light up the sides at grazing angles (fresnel), edge indigo when unlit, the accent when lit. */
  RIM_LIGHT: 0.35,
  /** Split tone: how far an unlit shadow leans blue, and a lit highlight leans warm. */
  SHADOW_COOL: 0.06,
  HIGHLIGHT_WARM: 0.05,
  /**
   * The tone curve: Narkowicz's ACES fit, with his 0.6 exposure, normalised
   * so TONE_WHITE maps to 1, applied to the brightest channel (hue holds)
   * and blended TONE_MIX of the way in: a deeper toe and a soft shoulder,
   * a grade of the tuned colours, not a new look.
   */
  TONE_EXPOSURE: 0.6,
  TONE_WHITE: 1.2,
  TONE_MIX: 0.4,

  // ---- Floor --------------------------------------------------------------------
  /** The floor pool's strength (edge colour, fading out from the centre). */
  FLOOR_ALPHA_DARK: 0.16,
  FLOOR_ALPHA_LIGHT: 0.22,
  /** The floor ring, as a fraction of the floor disc's radius. */
  FLOOR_RING: 0.86,
  /** Contact shadow under the core: full strength inside CONTACT_IN, gone by CONTACT_OUT (disc radius units). */
  CONTACT_IN: 0.35,
  CONTACT_OUT: 0.8,
  /** Its strength. Dark grounds: none, the core stands in its own light pool. */
  CONTACT_SHADOW_DARK: 0,
  CONTACT_SHADOW_LIGHT: 0.3,
  /** Its colour: the edge indigo x this, a deep cool shadow... */
  CONTACT_DEPTH: 0.3,
  /** ...kept this much of the indigo's chroma (the rest grey): a cool shadow on paper, not a lavender halo. */
  CONTACT_CHROMA: 0.15,
} as const;

function glslFloat(n: number): string {
  return Number.isInteger(n) ? n.toFixed(1) : String(n);
}

/**
 * The prism's shading, GLSL (warmPath, the F6 grade and shadePrism). Expects the uniforms uBody,
 * uEdge, uMist, uAccent, uHot, uRim, uAdd, uDim and uGlowScale to be declared before it.
 * `glow` is the note's undimmed glow; uGlowScale dims its light only.
 */
export const PRISM_SHADE_GLSL = /* glsl */ `
  // Cold to warm along darker values, never through a neutral grey nor a
  // mix of the two (indigo plus marigold is magenta): the cold colour turns
  // deep indigo and darkens to the valley; there it steps to a dark amber,
  // which deepens back up to the warm colour. Both sides of the step are
  // dark and saturated, so the step reads as the prism dimming and coming
  // back warm. Fading out runs the same path backwards.
  vec3 warmPath(vec3 cold, vec3 deepCold, vec3 warm, float t) {
    float valley = ${glslFloat(SHADE.VALLEY)};
    if (t < 0.5) {
      float u = t * 2.0;
      vec3 c = mix(cold, deepCold, smoothstep(0.0, 0.6, u));
      return c * mix(1.0, valley, smoothstep(0.4, 1.0, u));
    }
    float u = t * 2.0 - 1.0;
    vec3 c = mix(warm * ${glslFloat(SHADE.DEEP_AMBER)}, warm, smoothstep(0.4, 1.0, u));
    return c * mix(valley, 1.0, smoothstep(0.0, 0.6, u));
  }

  // Narkowicz's ACES fit, one channel.
  float acesFit(float x) {
    return x * (2.51 * x + 0.03) / (x * (2.43 * x + 0.59) + 0.14);
  }

  // The tone curve: ACES-style toe and shoulder, normalised so the white
  // point maps to 1, blended part of the way in from the plain (clamped)
  // value. Never above 1 and never decreasing.
  float toneCurve(float x) {
    float e = ${glslFloat(SHADE.TONE_EXPOSURE)};
    float t = min(1.0, acesFit(max(x, 0.0) * e) / acesFit(${glslFloat(SHADE.TONE_WHITE)} * e));
    return mix(min(max(x, 0.0), 1.0), t, ${glslFloat(SHADE.TONE_MIX)});
  }

  // Applied to the brightest channel and scaled through: hue and saturation
  // hold, and no channel clips on its own.
  vec3 toneMap(vec3 c) {
    float peak = max(c.r, max(c.g, c.b));
    if (peak <= 1e-5) return c;
    return c * (toneCurve(peak) / peak);
  }

  // Shadows lean blue, highlights lean warm, each by a few percent.
  vec3 splitTone(vec3 c, float shadow, float highlight) {
    c *= vec3(1.0) + vec3(-1.0, -0.4, 1.0) * (${glslFloat(SHADE.SHADOW_COOL)} * shadow);
    c *= vec3(1.0) + vec3(1.0, 0.2, -1.0) * (${glslFloat(SHADE.HIGHLIGHT_WARM)} * highlight);
    return c;
  }

  vec3 shadePrism(float top, float side, float d, float across, float y, float fres, float lambert,
                  float edge, float glow, float sect, float hover) {
    // Hue from the note's own glow, light from its glow as shown.
    float w = smoothstep(0.0, ${glslFloat(SHADE.WARM_ONSET)}, clamp(glow, 0.0, 1.0));
    float g = clamp(glow * uGlowScale, 0.0, 1.0);
    // 1 on the cold side of the path, 0 once it has crossed to warm.
    float cold = 1.0 - smoothstep(0.0, 0.5, w);
    vec3 warmBody = uRim * mix(${glslFloat(SHADE.WARM_BODY_LIGHT)}, ${glslFloat(SHADE.WARM_BODY_DARK)}, uAdd);
    vec3 warmTint = uRim * ${glslFloat(SHADE.WARM_TINT)};
    vec3 deepCold = uEdge * mix(${glslFloat(SHADE.DEEP_INDIGO_LIGHT)}, ${glslFloat(SHADE.DEEP_INDIGO_DARK)}, uAdd);
    // On paper the resting body is a step deeper, toward the edge indigo.
    vec3 restBody = mix(uBody, uEdge, ${glslFloat(SHADE.BODY_DEEPEN_LIGHT)} * (1.0 - uAdd));
    vec3 body = warmPath(restBody, deepCold, warmBody, w);
    vec3 tint = warmPath(uEdge, deepCold, warmTint, w);

    vec3 col = body * (0.55 + 0.75 * lambert);
    col = mix(col, tint, fres * 0.4);
    col *= mix(1.0, mix(0.45, 1.0, y), side);
    col = mix(col, tint, top * 0.18);
    // An unlit top is glass: lighter toward the key light, deeper away.
    col *= 1.0 + ${glslFloat(SHADE.GLASS_TOP)} * across * top * cold;
    // Dark grounds: rim light up the sides at grazing angles, from the
    // prism's own light (edge indigo, or the accent once it is lit).
    col += warmPath(uEdge, deepCold, uAccent, w) * (fres * side * ${glslFloat(SHADE.RIM_LIGHT)} * uAdd);

    float lift = max(max(sect * 0.7, g), hover);
    vec3 edgeCol = mix(uEdge, uMist, max(sect, hover));
    edgeCol = warmPath(edgeCol, deepCold, uRim, w);
    float edgeRest = mix(${glslFloat(SHADE.EDGE_REST_LIGHT)}, ${glslFloat(SHADE.EDGE_REST_DARK)}, uAdd);
    col = mix(col, edgeCol, edge * (edgeRest + (1.0 - edgeRest) * lift));

    // Warm light from inside a note the copilot touched: on the top hot at
    // the centre, accent, rim at the edge; up the sides rim to accent.
    float mid = ${glslFloat(SHADE.MID_STOP)};
    vec3 warmTop = mix(mix(uHot, uAccent, smoothstep(0.0, mid, d)), uRim, smoothstep(mid, 1.0, d));
    vec3 warm = top * warmTop + side * mix(uRim, uAccent, y);
    // Only once the body has crossed to the warm side: light on indigo is pink.
    float inner = (top * (0.45 + 0.55 * (1.0 - d)) + side * ${glslFloat(SHADE.SIDE_INNER)} * y) * smoothstep(0.5, 1.0, w);
    col = mix(col, warm, clamp(g * inner, 0.0, 1.0) * ${glslFloat(SHADE.WARM_MIX)});
    col += uAccent * g * inner * ${glslFloat(SHADE.ADD_LIGHT)} * uAdd;
    float sectMist = mix(${glslFloat(SHADE.SECT_MIST_LIGHT)}, ${glslFloat(SHADE.SECT_MIST_DARK)}, uAdd);
    float hoverMist = mix(${glslFloat(SHADE.HOVER_MIST_LIGHT)}, ${glslFloat(SHADE.HOVER_MIST_DARK)}, uAdd);
    col = mix(col, uMist, (sect * sectMist + hover * hoverMist) * top * cold);

    // As the core settles it dims, but what the copilot touched stays lit.
    col = mix(body * 0.6 + col * 0.4, col, mix(uDim, 1.0, g * 0.7));

    // The grade: cool shadows on the cold side, warm highlights on the lit
    // side (never both on one fragment past the hand-over), then the curve.
    float shade = clamp((1.0 - lambert) * (side + top * 0.3), 0.0, 1.0) * cold;
    float bright = clamp(g * inner, 0.0, 1.0) * w;
    col = splitTone(col, shade, bright);
    col = toneMap(col);

    // A lit fragment is scaled, not clipped: its hue holds and it never
    // reaches white.
    float peak = max(col.r, max(col.g, col.b));
    col *= mix(1.0, min(1.0, ${glslFloat(SHADE.LIT_PEAK)} / max(peak, 1e-4)), w);
    return col;
  }
`;

/**
 * The floor fragment (shadeFloor): the edge-coloured pool and ring, over a
 * contact shadow under the core. Expects the uniforms uColor (edge), uAlpha
 * (pool strength x fade), uShadowColor and uShadow (shadow strength x fade).
 * `r` is 0 at the centre of the floor disc, 1 at its rim.
 */
export const FLOOR_SHADE_GLSL = /* glsl */ `
  vec4 shadeFloor(float r) {
    float pool = (1.0 - smoothstep(0.0, 1.0, r)) * uAlpha;
    float ring = (1.0 - smoothstep(0.0, 0.01, abs(r - ${glslFloat(SHADE.FLOOR_RING)}))) * 0.35 * uAlpha;
    float a = pool + ring;
    float sh = (1.0 - smoothstep(${glslFloat(SHADE.CONTACT_IN)}, ${glslFloat(SHADE.CONTACT_OUT)}, r)) * uShadow;
    // The pool's light lies over the shadow.
    float alpha = a + sh * (1.0 - a);
    vec3 col = (uColor * a + uShadowColor * (sh * (1.0 - a))) / max(alpha, 1e-4);
    return vec4(col, alpha);
  }
`;

// ---- JS mirror ---------------------------------------------------------------

const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
const mixN = (a: number, b: number, t: number) => a + (b - a) * t;
const mix = (a: Rgb, b: Rgb, t: number): Rgb => [mixN(a[0], b[0], t), mixN(a[1], b[1], t), mixN(a[2], b[2], t)];
const scale = (a: Rgb, k: number): Rgb => [a[0] * k, a[1] * k, a[2] * k];
const add = (a: Rgb, b: Rgb): Rgb => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
function smoothstep(e0: number, e1: number, x: number): number {
  const t = clamp01((x - e0) / (e1 - e0));
  return t * t * (3 - 2 * t);
}

/** PRISM_SHADE_GLSL's warmPath: cold -> deep indigo -> valley | dark amber -> warm. */
export function warmPath(cold: Rgb, deepCold: Rgb, warm: Rgb, t: number): Rgb {
  if (t < 0.5) {
    const u = t * 2;
    const c = mix(cold, deepCold, smoothstep(0, 0.6, u));
    return scale(c, mixN(1, SHADE.VALLEY, smoothstep(0.4, 1, u)));
  }
  const u = t * 2 - 1;
  const c = mix(scale(warm, SHADE.DEEP_AMBER), warm, smoothstep(0.4, 1, u));
  return scale(c, mixN(SHADE.VALLEY, 1, smoothstep(0, 0.6, u)));
}

/** How warm (0..1) a note's own glow makes its prism: the path's t. */
export function warmth(glow: number): number {
  return smoothstep(0, SHADE.WARM_ONSET, clamp01(glow));
}

/** PRISM_SHADE_GLSL's acesFit: Narkowicz's ACES fit, one channel. */
function acesFit(x: number): number {
  return (x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14);
}

/** PRISM_SHADE_GLSL's toneCurve: 0 -> 0, never decreasing, never above 1 (TONE_WHITE -> 1). */
export function toneCurve(x: number): number {
  const v = Math.max(x, 0);
  const e = SHADE.TONE_EXPOSURE;
  const t = Math.min(1, acesFit(v * e) / acesFit(SHADE.TONE_WHITE * e));
  return mixN(Math.min(v, 1), t, SHADE.TONE_MIX);
}

/** PRISM_SHADE_GLSL's toneMap: the curve on the brightest channel, scaled through (hue holds). */
export function toneMap(c: Rgb): Rgb {
  const peak = Math.max(c[0], c[1], c[2]);
  if (peak <= 1e-5) return c;
  return scale(c, toneCurve(peak) / peak);
}

/** PRISM_SHADE_GLSL's splitTone: shadow (0..1) leans blue, highlight (0..1) leans warm. */
export function splitTone(c: Rgb, shadow: number, highlight: number): Rgb {
  const k = SHADE.SHADOW_COOL * shadow;
  const h = SHADE.HIGHLIGHT_WARM * highlight;
  return [c[0] * (1 - k) * (1 + h), c[1] * (1 - 0.4 * k) * (1 + 0.2 * h), c[2] * (1 + k) * (1 - h)];
}

/** PRISM_SHADE_GLSL's shadePrism, line for line. Linear RGB in and out. */
export function shadePrism(c: ShadeColors, geo: ShadeGeometry, s: ShadeState): Rgb {
  const { top, side, d, y, fres, lambert, edge } = geo;
  const across = geo.across ?? 0;
  const w = warmth(s.glow);
  const g = clamp01(s.glow * s.glowScale);
  const cold = 1 - smoothstep(0, 0.5, w);
  const warmBody = scale(c.rim, mixN(SHADE.WARM_BODY_LIGHT, SHADE.WARM_BODY_DARK, c.add));
  const warmTint = scale(c.rim, SHADE.WARM_TINT);
  const deepCold = scale(c.edge, mixN(SHADE.DEEP_INDIGO_LIGHT, SHADE.DEEP_INDIGO_DARK, c.add));
  const restBody = mix(c.body, c.edge, SHADE.BODY_DEEPEN_LIGHT * (1 - c.add));
  const body = warmPath(restBody, deepCold, warmBody, w);
  const tint = warmPath(c.edge, deepCold, warmTint, w);

  let col = scale(body, 0.55 + 0.75 * lambert);
  col = mix(col, tint, fres * 0.4);
  col = scale(col, mixN(1, mixN(0.45, 1, y), side));
  col = mix(col, tint, top * 0.18);
  col = scale(col, 1 + SHADE.GLASS_TOP * across * top * cold);
  col = add(col, scale(warmPath(c.edge, deepCold, c.accent, w), fres * side * SHADE.RIM_LIGHT * c.add));

  const lift = Math.max(Math.max(s.sect * 0.7, g), s.hover);
  let edgeCol = mix(c.edge, c.mist, Math.max(s.sect, s.hover));
  edgeCol = warmPath(edgeCol, deepCold, c.rim, w);
  const edgeRest = mixN(SHADE.EDGE_REST_LIGHT, SHADE.EDGE_REST_DARK, c.add);
  col = mix(col, edgeCol, edge * (edgeRest + (1 - edgeRest) * lift));

  const mid = SHADE.MID_STOP;
  const warmTop = mix(mix(c.hot, c.accent, smoothstep(0, mid, d)), c.rim, smoothstep(mid, 1, d));
  const warm = add(scale(warmTop, top), scale(mix(c.rim, c.accent, y), side));
  const inner = (top * (0.45 + 0.55 * (1 - d)) + side * SHADE.SIDE_INNER * y) * smoothstep(0.5, 1, w);
  col = mix(col, warm, clamp01(g * inner) * SHADE.WARM_MIX);
  col = add(col, scale(c.accent, g * inner * SHADE.ADD_LIGHT * c.add));
  const sectMist = mixN(SHADE.SECT_MIST_LIGHT, SHADE.SECT_MIST_DARK, c.add);
  const hoverMist = mixN(SHADE.HOVER_MIST_LIGHT, SHADE.HOVER_MIST_DARK, c.add);
  col = mix(col, c.mist, (s.sect * sectMist + s.hover * hoverMist) * top * cold);

  col = mix(add(scale(body, 0.6), scale(col, 0.4)), col, mixN(s.dim, 1, g * 0.7));

  const shade = clamp01((1 - lambert) * (side + top * 0.3)) * cold;
  const bright = clamp01(g * inner) * w;
  col = splitTone(col, shade, bright);
  col = toneMap(col);

  const peak = Math.max(col[0], col[1], col[2]);
  return scale(col, mixN(1, Math.min(1, SHADE.LIT_PEAK / Math.max(peak, 1e-4)), w));
}

/** The contact shadow's strength at floor radius r (0 centre, 1 rim), before the core's fade. `add` as in ShadeColors. */
export function contactShadow(r: number, add: number): number {
  return (1 - smoothstep(SHADE.CONTACT_IN, SHADE.CONTACT_OUT, r)) * mixN(SHADE.CONTACT_SHADOW_LIGHT, SHADE.CONTACT_SHADOW_DARK, add);
}

/**
 * The contact shadow's colour (the renderer's uShadowColor), linear: the
 * edge indigo, mostly greyed (CONTACT_CHROMA) and darkened (CONTACT_DEPTH).
 */
export function contactShadowColor(edge: Rgb): Rgb {
  const lum = 0.2126 * edge[0] + 0.7152 * edge[1] + 0.0722 * edge[2];
  return scale(mix([lum, lum, lum], edge, SHADE.CONTACT_CHROMA), SHADE.CONTACT_DEPTH);
}

/**
 * FLOOR_SHADE_GLSL's shadeFloor, with the uniforms the renderer sets:
 * pool = edge at FLOOR_ALPHA x fade, shadow = contactShadowColor(edge) at
 * contactShadow x fade. Linear colour and straight (not premultiplied) alpha.
 */
export function shadeFloor(c: Pick<ShadeColors, "edge" | "add">, r: number, fade: number): { color: Rgb; alpha: number } {
  const uAlpha = mixN(SHADE.FLOOR_ALPHA_LIGHT, SHADE.FLOOR_ALPHA_DARK, c.add) * fade;
  const uShadow = mixN(SHADE.CONTACT_SHADOW_LIGHT, SHADE.CONTACT_SHADOW_DARK, c.add) * fade;
  const shadowColor = contactShadowColor(c.edge);
  const pool = (1 - smoothstep(0, 1, r)) * uAlpha;
  const ring = (1 - smoothstep(0, 0.01, Math.abs(r - SHADE.FLOOR_RING))) * 0.35 * uAlpha;
  const a = pool + ring;
  const sh = (1 - smoothstep(SHADE.CONTACT_IN, SHADE.CONTACT_OUT, r)) * uShadow;
  const alpha = a + sh * (1 - a);
  const color = scale(add(scale(c.edge, a), scale(shadowColor, sh * (1 - a))), 1 / Math.max(alpha, 1e-4));
  return { color, alpha };
}

// ---- Colour helpers (three.js's sRGB transfer functions) -----------------------

export function hexToLinear(hex: string): Rgb {
  const n = Number.parseInt(hex.replace("#", ""), 16);
  const dec = (v: number) => {
    const c = v / 255;
    return c < 0.04045 ? c * 0.0773993808 : Math.pow(c * 0.9478672986 + 0.0521327014, 2.4);
  };
  return [dec((n >> 16) & 255), dec((n >> 8) & 255), dec(n & 255)];
}

/** Linear to display sRGB, clamped as the framebuffer clamps it. */
export function linearToSrgb(rgb: Rgb): Rgb {
  const enc = (v: number) => {
    const c = Math.max(0, v);
    return clamp01(c < 0.0031308 ? c * 12.92 : 1.055 * Math.pow(c, 0.41666) - 0.055);
  };
  return [enc(rgb[0]), enc(rgb[1]), enc(rgb[2])];
}

/**
 * The halo's light at its centre (just above a lit top), added on screen
 * over the prism's display colour as the renderer's blend adds it. Dark
 * grounds only.
 */
export function withHalo(display: Rgb, rim: Rgb, glow: number): Rgb {
  const h = linearToSrgb(rim);
  const k = SHADE.HALO_ALPHA * clamp01(glow);
  return [clamp01(display[0] + h[0] * k), clamp01(display[1] + h[1] * k), clamp01(display[2] + h[2] * k)];
}

/** Hue in degrees, HSV saturation (chroma / value) and value, of a display colour. */
export function hsv(rgb: Rgb): { h: number; s: number; v: number } {
  const [r, g, b] = rgb;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const c = max - min;
  let h = 0;
  if (c > 0) {
    if (max === r) h = 60 * (((g - b) / c) % 6);
    else if (max === g) h = 60 * ((b - r) / c + 2);
    else h = 60 * ((r - g) / c + 4);
  }
  if (h < 0) h += 360;
  return { h, s: max === 0 ? 0 : c / max, v: max };
}
