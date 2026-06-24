import { TokenColorValue, FigmaRGBA } from "@typings/color";
import { oklchToRgba } from "@helpers/color";

// Convert a DTCG color value (oklch or srgb object) to a Figma RGBA.
export function convertColorValue(value: TokenColorValue): FigmaRGBA {
  const alpha = value.alpha ?? 1;
  if (value.colorSpace === "oklch") {
    const [l, c, h] = value.components;
    return oklchToRgba(l, c, h, alpha);
  }
  // srgb: components are already r,g,b in 0..1
  const [r, g, b] = value.components;
  return { r, g, b, a: alpha };
}
