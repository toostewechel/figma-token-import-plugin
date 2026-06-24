import { describe, it, expect } from "vitest";
import { buildPlan } from "@planner/matchPlan";
import { ParsedBundle } from "@typings/bundle";
import { ExistingSnapshot } from "@typings/plan";

const bundle: ParsedBundle = {
  name: "Design Tokens",
  warnings: [],
  tokens: [
    { collection: "primitives-color", mode: "mode-1", name: "color-accent-500", type: "color",
      rawValue: { colorSpace: "oklch", components: [0.54, 0.19, 151] }, isAlias: false },
    { collection: "primitives-color", mode: "mode-1", name: "color-accent-900", type: "color",
      rawValue: { colorSpace: "oklch", components: [0.3, 0.1, 151] }, isAlias: false },
    { collection: "color", mode: "light", name: "color-bg-accent", type: "color",
      rawValue: "{color-accent-500}", isAlias: true, aliasTarget: "color-accent-500" },
    { collection: "color", mode: "light", name: "color-bg-missing", type: "color",
      rawValue: "{color-does-not-exist}", isAlias: true, aliasTarget: "color-does-not-exist" },
    { collection: "color", mode: "light", name: "color-state-hover-intensity", type: "dimension",
      rawValue: { value: 0.92, unit: "px" }, isAlias: false },
  ],
};

const snapshot: ExistingSnapshot = {
  collections: {
    "primitives-color": {
      exists: true,
      variables: {
        "color-accent-500": { id: "VAR:1", name: "color/accent/500", normalizedName: "color-accent-500", resolvedType: "COLOR", collectionName: "primitives-color" },
        // color-accent-900 is absent -> create
      },
    },
    // "color" collection absent entirely -> created; its variables are new
  },
};

describe("buildPlan", () => {
  it("classifies an existing color variable as update and keeps its id", () => {
    const plan = buildPlan(bundle, snapshot);
    const e = plan.entries.find((x) => x.tokenName === "color-accent-500")!;
    expect(e.action).toBe("update");
    expect(e.existingVariableId).toBe("VAR:1");
    expect(e.figmaValue).toBeDefined();
  });

  it("classifies an absent variable as create", () => {
    const plan = buildPlan(bundle, snapshot);
    expect(plan.entries.find((x) => x.tokenName === "color-accent-900")!.action).toBe("create");
  });

  it("classifies a resolvable alias as create/update with aliasTargetName set", () => {
    const plan = buildPlan(bundle, snapshot);
    const e = plan.entries.find((x) => x.tokenName === "color-bg-accent")!;
    expect(e.aliasTargetName).toBe("color-accent-500");
    expect(e.figmaValue).toBeUndefined();
    expect(e.action).toBe("create"); // "color" collection did not exist
  });

  it("skips an alias whose target is nowhere in the bundle, with a warning", () => {
    const plan = buildPlan(bundle, snapshot);
    const e = plan.entries.find((x) => x.tokenName === "color-bg-missing")!;
    expect(e.action).toBe("skip");
    expect(plan.warnings.some((w) => w.includes("color-does-not-exist"))).toBe(true);
  });

  it("skips a non-color token with a warning", () => {
    const plan = buildPlan(bundle, snapshot);
    const e = plan.entries.find((x) => x.tokenName === "color-state-hover-intensity")!;
    expect(e.action).toBe("skip");
    expect(e.reason).toMatch(/dimension|unsupported/i);
  });

  it("skips on a type conflict (existing FLOAT vs incoming color)", () => {
    const conflict: ExistingSnapshot = {
      collections: {
        "primitives-color": {
          exists: true,
          variables: {
            "color-accent-500": { id: "VAR:9", name: "color/accent/500", normalizedName: "color-accent-500", resolvedType: "FLOAT", collectionName: "primitives-color" },
          },
        },
      },
    };
    const plan = buildPlan(bundle, conflict);
    const e = plan.entries.find((x) => x.tokenName === "color-accent-500")!;
    expect(e.action).toBe("skip");
    expect(e.reason).toMatch(/type/i);
  });

  it("produces accurate summary counts", () => {
    const plan = buildPlan(bundle, snapshot);
    expect(plan.summary.update + plan.summary.create + plan.summary.skip).toBe(plan.entries.length);
    expect(plan.summary.collections).toBe(2); // primitives-color, color
  });

  it("stores the normalized alias target name (not the raw authored form)", () => {
    const b: ParsedBundle = {
      name: "T",
      warnings: [],
      tokens: [
        { collection: "primitives-color", mode: "mode-1", name: "color-accent-500", type: "color",
          rawValue: { colorSpace: "oklch", components: [0.54, 0.19, 151] }, isAlias: false },
        { collection: "color", mode: "light", name: "color-bg", type: "color",
          rawValue: "{Color/Accent/500}", isAlias: true, aliasTarget: "Color/Accent/500" },
      ],
    };
    const snapshot_local: ExistingSnapshot = { collections: {} };
    const plan = buildPlan(b, snapshot_local);
    const e = plan.entries.find((x) => x.tokenName === "color-bg")!;
    expect(e.action).not.toBe("skip"); // resolves despite non-normalized authoring
    expect(e.aliasTargetName).toBe("color-accent-500");
  });

  it("records the alias target's collection on the plan entry", () => {
    // color-bg-accent (collection "color") aliases color-accent-500 (collection "primitives-color")
    const plan = buildPlan(bundle, snapshot);
    const e = plan.entries.find((x) => x.tokenName === "color-bg-accent")!;
    expect(e.aliasTargetName).toBe("color-accent-500");
    expect(e.aliasTargetCollection).toBe("primitives-color");
  });

  it("skips a color token whose value is malformed (not a color object)", () => {
    const b: ParsedBundle = {
      name: "T",
      warnings: [],
      tokens: [
        { collection: "color", mode: "light", name: "color-broken", type: "color",
          rawValue: "#ff0000", isAlias: false },
      ],
    };
    const snapshot_local: ExistingSnapshot = { collections: {} };
    const plan = buildPlan(b, snapshot_local);
    const e = plan.entries.find((x) => x.tokenName === "color-broken")!;
    expect(e.action).toBe("skip");
    expect(e.reason).toMatch(/malformed/i);
  });

  it("attaches the grouped figmaName to entries", () => {
    const plan = buildPlan(bundle, snapshot);
    expect(plan.entries.find((x) => x.tokenName === "color-accent-500")!.figmaName).toBe("color/accent/500");
    expect(plan.entries.find((x) => x.tokenName === "color-bg-accent")!.figmaName).toBe("color/bg/accent");
  });

  it("skips a bare token that collides with a group, with a warning", () => {
    const b = {
      name: "T",
      warnings: [],
      tokens: [
        { collection: "color", mode: "light", name: "color-fg", type: "color",
          rawValue: { colorSpace: "oklch", components: [0.5, 0.01, 75] }, isAlias: false },
        { collection: "color", mode: "light", name: "color-fg-muted", type: "color",
          rawValue: { colorSpace: "oklch", components: [0.6, 0.01, 75] }, isAlias: false },
      ],
    };
    const plan = buildPlan(b as unknown as ParsedBundle, { collections: {} } as ExistingSnapshot);
    const bare = plan.entries.find((x) => x.tokenName === "color-fg")!;
    expect(bare.action).toBe("skip");
    expect(bare.reason).toMatch(/bare name collides/i);
    expect(plan.warnings.some((w) => w.includes("color-fg-default"))).toBe(true);
    // the child still imports, grouped
    const child = plan.entries.find((x) => x.tokenName === "color-fg-muted")!;
    expect(child.action).not.toBe("skip");
    expect(child.figmaName).toBe("color/fg/muted");
  });

  it("does NOT skip a bare token when it has no children (named as a plain leaf)", () => {
    const b = {
      name: "T",
      warnings: [],
      tokens: [
        { collection: "color", mode: "light", name: "color-fg", type: "color",
          rawValue: { colorSpace: "oklch", components: [0.5, 0.01, 75] }, isAlias: false },
      ],
    };
    const plan = buildPlan(b as unknown as ParsedBundle, { collections: {} } as ExistingSnapshot);
    const bare = plan.entries.find((x) => x.tokenName === "color-fg")!;
    expect(bare.action).not.toBe("skip");
    expect(bare.figmaName).toBe("color/fg");
  });

  it("does NOT skip a bare token when the colliding child is in a DIFFERENT collection", () => {
    const b = {
      name: "T",
      warnings: [],
      tokens: [
        { collection: "color", mode: "light", name: "color-fg", type: "color",
          rawValue: { colorSpace: "oklch", components: [0.5, 0.01, 75] }, isAlias: false },
        { collection: "primitives-color", mode: "mode-1", name: "color-fg-muted", type: "color",
          rawValue: { colorSpace: "oklch", components: [0.6, 0.01, 75] }, isAlias: false },
      ],
    };
    const plan = buildPlan(b as unknown as ParsedBundle, { collections: {} } as ExistingSnapshot);
    const bare = plan.entries.find((x) => x.tokenName === "color-fg")!;
    expect(bare.action).not.toBe("skip"); // child is in a different collection -> no collision
    expect(bare.figmaName).toBe("color/fg");
  });

  it("canonicalizes the grouped figmaName for non-canonical authored keys", () => {
    const b = {
      name: "T",
      warnings: [],
      tokens: [
        { collection: "color", mode: "light", name: "Color-Fg-Muted", type: "color",
          rawValue: { colorSpace: "oklch", components: [0.6, 0.01, 75] }, isAlias: false },
      ],
    };
    const plan = buildPlan(b as unknown as ParsedBundle, { collections: {} } as ExistingSnapshot);
    const e = plan.entries.find((x) => x.tokenName === "Color-Fg-Muted")!;
    expect(e.figmaName).toBe("color/fg/muted");
  });
});
