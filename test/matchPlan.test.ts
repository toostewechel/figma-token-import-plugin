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
});
