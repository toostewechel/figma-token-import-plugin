import { describe, it, expect } from "vitest";
import { groupedFigmaName } from "@helpers/groupName";
import { normalizeName } from "@helpers/name";

describe("groupedFigmaName", () => {
  it("groups a 3-segment semantic token", () => {
    expect(groupedFigmaName("color-fg-muted")).toBe("color/fg/muted");
  });

  it("keeps multi-word leaves intact (2-level only, no over-nesting)", () => {
    expect(groupedFigmaName("color-fg-on-accent-subtle")).toBe("color/fg/on-accent-subtle");
    expect(groupedFigmaName("color-control-background-default")).toBe("color/control/background-default");
  });

  it("groups a primitive ramp token", () => {
    expect(groupedFigmaName("color-neutral-700")).toBe("color/neutral/700");
  });

  it("maps a 2-segment (bare) name to a single-level path", () => {
    expect(groupedFigmaName("color-fg")).toBe("color/fg");
  });

  it("returns a single-segment name unchanged", () => {
    expect(groupedFigmaName("color")).toBe("color");
  });

  it("is reversible for non-bare names: normalizeName(grouped(x)) === x", () => {
    for (const x of ["color-fg-muted", "color-fg-on-accent-subtle", "color-neutral-700", "color-bg-accent-subtle"]) {
      expect(normalizeName(groupedFigmaName(x))).toBe(x);
    }
  });
});
