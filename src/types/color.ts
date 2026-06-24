// A DTCG color value as it appears in the bundle (oklch from the engine,
// or srgb for static passthrough palettes).
export interface OklchColorValue {
  colorSpace: "oklch";
  components: [number, number, number]; // [l, c, h]
  alpha?: number;
}
export interface SrgbColorValue {
  colorSpace: "srgb";
  components: [number, number, number]; // [r, g, b] in 0..1
  alpha?: number;
  hex?: string;
}
export type TokenColorValue = OklchColorValue | SrgbColorValue;

// The value shape Figma's setValueForMode expects for a COLOR variable.
export interface FigmaRGBA {
  r: number;
  g: number;
  b: number;
  a: number;
}
