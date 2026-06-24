import { describe, it, expect } from "vitest";
import { normalizeName } from "../src/helpers/name";

describe("normalizeName", () => {
  it("replaces slashes with dashes and lowercases", () => {
    expect(normalizeName("color/neutral/700")).toBe("color-neutral-700");
  });

  it("replaces whitespace with dashes", () => {
    expect(normalizeName("Font Weight Bold")).toBe("font-weight-bold");
  });

  it("is idempotent on already-normalized names (matching invariant)", () => {
    // A token key from the bundle, fed back through, must be unchanged —
    // this is what lets a created variable re-match on a later import.
    expect(normalizeName("color-neutral-700")).toBe("color-neutral-700");
  });

  it("round-trips a grouped Figma name to its bundle token key", () => {
    // Export normalized "color/accent/500" -> "color-accent-500"; the
    // importer must derive the same key from the existing Figma variable.
    const figmaName = "color/accent/500";
    const tokenKey = "color-accent-500";
    expect(normalizeName(figmaName)).toBe(tokenKey);
  });
});
