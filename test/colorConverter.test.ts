import { describe, it, expect } from "vitest";
import { convertColorValue } from "@converters/colorConverter";
import { oklchToRgba } from "@helpers/color";

const close = (a: number, b: number, eps = 0.01) => Math.abs(a - b) <= eps;

describe("oklchToRgba", () => {
  it("converts white (L=1) to rgb ~1,1,1", () => {
    const { r, g, b, a } = oklchToRgba(1, 0, 75, 1);
    expect(close(r, 1) && close(g, 1) && close(b, 1)).toBe(true);
    expect(a).toBe(1);
  });

  it("converts pure black (L=0) to rgb ~0,0,0", () => {
    const { r, g, b } = oklchToRgba(0, 0, 0, 1);
    expect(close(r, 0) && close(g, 0) && close(b, 0)).toBe(true);
  });

  it("keeps all channels within the sRGB gamut [0,1]", () => {
    // A high-chroma oklch that is out of sRGB gamut must be clamped, not NaN/over 1.
    const { r, g, b } = oklchToRgba(0.65, 0.3, 145, 1);
    for (const ch of [r, g, b]) {
      expect(ch).toBeGreaterThanOrEqual(0);
      expect(ch).toBeLessThanOrEqual(1);
    }
  });

  it("preserves alpha", () => {
    expect(oklchToRgba(0.5, 0.05, 75, 0.48).a).toBe(0.48);
  });
});

describe("convertColorValue", () => {
  it("converts an oklch token value", () => {
    const out = convertColorValue({ colorSpace: "oklch", components: [1, 0, 75] });
    expect(close(out.r, 1) && close(out.g, 1) && close(out.b, 1)).toBe(true);
    expect(out.a).toBe(1);
  });

  it("passes srgb components straight through", () => {
    const out = convertColorValue({ colorSpace: "srgb", components: [0.2, 0.4, 0.8], alpha: 0.5 });
    expect(out).toEqual({ r: 0.2, g: 0.4, b: 0.8, a: 0.5 });
  });

  it("defaults alpha to 1 when absent", () => {
    const out = convertColorValue({ colorSpace: "srgb", components: [0.1, 0.1, 0.1] });
    expect(out.a).toBe(1);
  });
});
