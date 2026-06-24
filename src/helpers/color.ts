import { clampChroma, converter } from "culori";
import { FigmaRGBA } from "@typings/color";

const toRgb = converter("rgb");
const clamp01 = (n: number): number => Math.min(1, Math.max(0, n));

// Convert an OKLCH triple to an sRGB RGBA in 0..1. The engine already
// P3-clamps; here we reduce chroma until the color is inside the sRGB
// gamut, then convert and clamp channels. P3->sRGB clipping is by design.
export function oklchToRgba(l: number, c: number, h: number, alpha: number): FigmaRGBA {
  const clamped = clampChroma({ mode: "oklch", l, c, h }, "oklch", "rgb");
  const rgb = toRgb(clamped);
  return {
    r: clamp01(rgb.r),
    g: clamp01(rgb.g),
    b: clamp01(rgb.b),
    a: alpha,
  };
}
