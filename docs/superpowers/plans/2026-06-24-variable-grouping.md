# Variable Grouping Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Name imported Figma variables with a slash-path (`color/fg/muted`) derived from the flat token key, so the Variables panel shows a navigable group hierarchy instead of a flat list — losslessly and round-trip-safe.

**Architecture:** A pure, Figma-free helper computes the grouped name from a token key; the planner attaches it to each `PlanEntry` as `figmaName` and flags bare-name collisions as `skip`; the importer creates variables with `figmaName` and renames matched variables in place (preserving IDs/bindings). Matching is unchanged because a grouped name normalizes straight back to the flat token key.

**Tech Stack:** TypeScript, Vitest (pure-logic tests), Figma Plugin API (variable create/rename), webpack/ts-loader.

## Global Constraints

- Spec: `docs/superpowers/specs/2026-06-24-variable-grouping-design.md`.
- Grouping rule: `color / <role> / <leaf>` — `segs = name.split("-")`; if `segs.length <= 2` → `segs.join("/")`, else `` `${segs[0]}/${segs[1]}/${segs.slice(2).join("-")}` ``.
- Reversibility invariant: `normalizeName(groupedFigmaName(x)) === x` for every non-bare name. Matching logic must NOT change.
- Pure core stays Figma-API-free: `src/helpers/groupName.ts` and `src/planner/matchPlan.ts` must not reference `figma.*`. Only `src/importers/variableImporter.ts` applies the name.
- Bare-name collision (a 2-segment token whose `seg0/seg1` is also a group used by ≥3-segment tokens in the same collection): classify `skip` with a warning. No auto-modifier.
- Migration: on update, rename a matched variable to `figmaName` in place; Figma preserves the variable ID. Idempotent (already-grouped → no-op).
- Applies to all color tokens regardless of collection (`color` and `primitives-color`).
- Prerequisite (DONE): the pipeline already renamed `color-fg`→`color-fg-default`, `color-bg`→`color-bg-default`, so fresh bundles have no bare collisions; the skip+warn is defensive.

---

## File Structure

```
src/
  helpers/groupName.ts        # NEW: groupedFigmaName(tokenName) — pure (Task 1)
  types/plan.ts               # MODIFY: add PlanEntry.figmaName (Task 2)
  planner/matchPlan.ts        # MODIFY: attach figmaName + bare-collision skip (Task 2)
  importers/variableImporter.ts # MODIFY: create with figmaName + rename on update (Task 3)
test/
  groupName.test.ts           # NEW (Task 1)
  matchPlan.test.ts           # MODIFY: append grouping tests (Task 2)
```

---

## Task 1: `groupedFigmaName` helper

**Files:**
- Create: `src/helpers/groupName.ts`
- Test: `test/groupName.test.ts`

**Interfaces:**
- Consumes: `normalizeName` from `@helpers/name` (test only, for the reversibility assertion).
- Produces: `groupedFigmaName(tokenName: string): string` — maps a flat token key to its grouped Figma name (slash-path).

- [ ] **Step 1: Write the failing test**

`test/groupName.test.ts`:
```typescript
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
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npm run test -- groupName`
Expected: FAIL — cannot resolve `@helpers/groupName`.

- [ ] **Step 3: Implement the helper**

`src/helpers/groupName.ts`:
```typescript
// Map a flat token key (e.g. "color-fg-muted") to its grouped Figma variable
// name (e.g. "color/fg/muted"). Role-based, 2 levels: color / <role> / <leaf>,
// where the leaf keeps its remaining dashes so multi-word leaves don't
// over-nest. Reversible: normalizeName(groupedFigmaName(x)) === x for every
// non-bare name, which is why the importer's matching needs no change.
export function groupedFigmaName(tokenName: string): string {
  const segs = tokenName.split("-");
  if (segs.length <= 2) return segs.join("/");
  return `${segs[0]}/${segs[1]}/${segs.slice(2).join("-")}`;
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npm run test -- groupName`
Expected: PASS (6 tests).

- [ ] **Step 5: Commit**

```bash
git add src/helpers/groupName.ts test/groupName.test.ts
git commit -m "feat: add groupedFigmaName helper (flat token key -> grouped slash-path)"
```

---

## Task 2: Planner attaches `figmaName` + flags bare collisions

**Files:**
- Modify: `src/types/plan.ts` (add one field to `PlanEntry`)
- Modify: `src/planner/matchPlan.ts` (attach `figmaName`; add bare-collision skip)
- Test: `test/matchPlan.test.ts` (append cases)

**Interfaces:**
- Consumes: `groupedFigmaName` from `@helpers/groupName`; existing `ParsedBundle`, `ExistingSnapshot`, `Plan`, `PlanEntry`, `normalizeName`, `convertColorValue`.
- Produces: every `PlanEntry` now carries `figmaName: string` (the grouped name). Bare-name-colliding tokens are `action: "skip"` with `reason` starting `"bare name collides"` and a warning. No other classification behavior changes.

- [ ] **Step 1: Add the `figmaName` field to `PlanEntry`**

In `src/types/plan.ts`, add the field to the `PlanEntry` interface (place it right after `tokenName`):
```typescript
  figmaName?: string; // grouped Figma variable name (slash-path); falls back to tokenName at apply time
```

- [ ] **Step 2: Write the failing tests**

Append to `test/matchPlan.test.ts` inside the existing `describe("buildPlan", ...)` block:
```typescript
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
```

(If `ParsedBundle` / `ExistingSnapshot` are not yet imported in the test file, add them to the existing `@typings/bundle` / `@typings/plan` imports at the top.)

- [ ] **Step 3: Run tests to verify they fail**

Run: `npm run test -- matchPlan`
Expected: FAIL — `figmaName` is undefined and the bare token is not yet skipped.

- [ ] **Step 4: Implement the planner changes**

Replace the entire contents of `src/planner/matchPlan.ts` with:
```typescript
import { ParsedBundle } from "@typings/bundle";
import { Plan, PlanEntry, ExistingSnapshot } from "@typings/plan";
import { TokenColorValue } from "@typings/color";
import { convertColorValue } from "@converters/colorConverter";
import { groupedFigmaName } from "@helpers/groupName";
import { normalizeName } from "@helpers/name";

// Map of normalizedName -> collection for all tokens in the bundle (for alias validation).
// If the same normalized name appears in multiple collections, first occurrence wins;
// the importer falls back to a global scan if the recorded collection is missing at apply time.
function bundleTokenCollectionMap(bundle: ParsedBundle): Map<string, string> {
  const map = new Map<string, string>();
  for (const t of bundle.tokens) {
    const norm = normalizeName(t.name);
    if (!map.has(norm)) map.set(norm, t.collection);
  }
  return map;
}

// Per collection, the set of "seg0/seg1" group prefixes implied by tokens with
// >=3 segments (the groups those tokens nest under). A 2-segment token whose
// own path equals one of these prefixes would collide with that group.
function groupPrefixesByCollection(bundle: ParsedBundle): Map<string, Set<string>> {
  const map = new Map<string, Set<string>>();
  for (const t of bundle.tokens) {
    const segs = t.name.split("-");
    if (segs.length < 3) continue;
    const prefix = `${segs[0]}/${segs[1]}`;
    if (!map.has(t.collection)) map.set(t.collection, new Set());
    map.get(t.collection)!.add(prefix);
  }
  return map;
}

function isColorValue(v: unknown): v is TokenColorValue {
  return (
    typeof v === "object" &&
    v !== null &&
    "colorSpace" in v &&
    ((v as TokenColorValue).colorSpace === "oklch" || (v as TokenColorValue).colorSpace === "srgb")
  );
}

export function buildPlan(bundle: ParsedBundle, snapshot: ExistingSnapshot): Plan {
  const entries: PlanEntry[] = [];
  const warnings: string[] = [...bundle.warnings];
  const allTokenCollections = bundleTokenCollectionMap(bundle);
  const groupPrefixes = groupPrefixesByCollection(bundle);
  const touchedCollections = new Set<string>();

  for (const token of bundle.tokens) {
    touchedCollections.add(token.collection);
    const norm = normalizeName(token.name);
    const existing = snapshot.collections[token.collection]?.variables[norm];

    const base: PlanEntry = {
      collection: token.collection,
      mode: token.mode,
      tokenName: token.name,
      figmaName: groupedFigmaName(token.name),
      action: "create",
    };

    // 1. Non-color tokens are out of scope -> skip with a warning.
    if (token.type !== "color") {
      entries.push({ ...base, action: "skip", reason: `unsupported type "${token.type}"` });
      continue;
    }

    // 2. Bare-name collision: a 2-segment token whose group path is also a group
    //    used by >=3-segment tokens (e.g. "color-fg" alongside "color-fg-muted").
    //    Cannot create both a variable and a group at the same path -> skip + warn.
    const segs = token.name.split("-");
    if (segs.length === 2) {
      const prefix = `${segs[0]}/${segs[1]}`;
      if (groupPrefixes.get(token.collection)?.has(prefix)) {
        entries.push({ ...base, action: "skip", reason: `bare name collides with group "${prefix}"` });
        warnings.push(`Skipped "${token.name}" (${token.collection}): can't be grouped because "${token.name}-*" tokens exist. Rename it to "${token.name}-default" in the source.`);
        continue;
      }
    }

    // 3. Type conflict: a same-named existing variable that is not COLOR.
    if (existing && existing.resolvedType !== "COLOR") {
      entries.push({
        ...base,
        action: "skip",
        reason: `type conflict: existing variable is ${existing.resolvedType}, token is color`,
      });
      warnings.push(`Skipped "${token.name}" (${token.collection}/${token.mode}): existing variable is ${existing.resolvedType}, not COLOR.`);
      continue;
    }

    const action = existing ? "update" : "create";
    const existingVariableId = existing?.id;

    // 4. Alias token.
    if (token.isAlias) {
      const target = token.aliasTarget ? normalizeName(token.aliasTarget) : "";
      if (!target || !allTokenCollections.has(target)) {
        entries.push({ ...base, action: "skip", reason: `unresolvable alias "{${token.aliasTarget}}"` });
        warnings.push(`Skipped "${token.name}" (${token.collection}/${token.mode}): alias target "{${token.aliasTarget}}" not found in bundle.`);
        continue;
      }
      entries.push({ ...base, action, existingVariableId, aliasTargetName: target, aliasTargetCollection: allTokenCollections.get(target) });
      continue;
    }

    // 5. Direct color value.
    if (!isColorValue(token.rawValue)) {
      entries.push({ ...base, action: "skip", reason: "malformed color value" });
      warnings.push(`Skipped "${token.name}" (${token.collection}/${token.mode}): malformed color value.`);
      continue;
    }
    entries.push({ ...base, action, existingVariableId, figmaValue: convertColorValue(token.rawValue) });
  }

  const summary = {
    collections: touchedCollections.size,
    update: entries.filter((e) => e.action === "update").length,
    create: entries.filter((e) => e.action === "create").length,
    skip: entries.filter((e) => e.action === "skip").length,
  };

  return { entries, summary, warnings };
}
```

- [ ] **Step 5: Run tests to verify they pass**

Run: `npm run test -- matchPlan`
Expected: PASS (all prior matchPlan tests plus the 3 new ones).

- [ ] **Step 6: Run full suite + lint + types**

Run: `npm run test && npm run lint && npx tsc --noEmit`
Expected: all green (the `bundle-syntax` test rebuilds and re-parses; existing tests unaffected since `figmaName` is additive).

- [ ] **Step 7: Commit**

```bash
git add src/types/plan.ts src/planner/matchPlan.ts test/matchPlan.test.ts
git commit -m "feat: planner attaches grouped figmaName and skips bare-name collisions"
```

---

## Task 3: Importer creates with `figmaName` and renames matched variables

**Files:**
- Modify: `src/importers/variableImporter.ts` (pass-1 variable create/resolve block only)

**Interfaces:**
- Consumes: `PlanEntry.figmaName` from Task 2.
- Produces: variables created with their grouped name; matched variables renamed in place to the grouped name (ID preserved). No change to pass 2, modes, or alias wiring.

This task has no unit test (the Figma API is unavailable in Vitest). It is verified by `tsc`/`lint`/`build` here and manually in Figma. The planner tests from Task 2 cover the `figmaName` values and skip decisions that drive this code.

- [ ] **Step 1: Replace the pass-1 per-entry `try/catch` block**

In `src/importers/variableImporter.ts`, replace this block (inside the `for (const entry of writable)` loop in `applyPlan`):
```typescript
    try {
      if (entry.action === "update" && entry.existingVariableId) {
        const v = await figma.variables.getVariableByIdAsync(entry.existingVariableId);
        if (v) varMap.set(norm, v);
        else varMap.set(norm, figma.variables.createVariable(entry.tokenName, collection, "COLOR"));
      } else {
        varMap.set(norm, figma.variables.createVariable(entry.tokenName, collection, "COLOR"));
      }
    } catch (e) {
      failed.push({ tokenName: entry.tokenName, mode: entry.mode, message: String(e) });
    }
```
with:
```typescript
    const targetName = entry.figmaName ?? entry.tokenName;
    try {
      let variable: Variable | undefined;
      if (entry.action === "update" && entry.existingVariableId) {
        variable = (await figma.variables.getVariableByIdAsync(entry.existingVariableId)) ?? undefined;
      }
      if (variable) {
        // Migrate flat -> grouped in place. Figma preserves the variable id
        // across a rename, so existing bindings stay intact. Grouped names
        // contain "/", flat names don't, so a rename target never collides
        // with another variable's current flat name. Idempotent.
        if (variable.name !== targetName) variable.name = targetName;
      } else {
        variable = figma.variables.createVariable(targetName, collection, "COLOR");
      }
      varMap.set(norm, variable);
    } catch (e) {
      failed.push({ tokenName: entry.tokenName, mode: entry.mode, message: String(e) });
    }
```

- [ ] **Step 2: Verify types, lint, and build**

Run: `npx tsc --noEmit && npm run lint && npm run build`
Expected: `tsc` exit 0; lint clean; webpack compiles `dist/plugin.js` + `dist/ui.html`.

- [ ] **Step 3: Run the full test suite**

Run: `npm run test`
Expected: all pass (no behavior change to tested pure code; the `bundle-syntax` guard rebuilds and re-parses the bundle at ES2015).

- [ ] **Step 4: Commit**

```bash
git add src/importers/variableImporter.ts
git commit -m "feat: import variables with grouped names; rename matched variables in place"
```

- [ ] **Step 5: Manual verification in Figma**

Build is already produced. In Figma desktop: Plugins → Development → Hotreload (or re-run the plugin). Then:
- **Fresh file:** import a current bundle. Expected: the Variables panel shows nested groups — `color` collection with `color/fg/…`, `color/bg/…`, `color/border/…`; `primitives-color` with `color/neutral/…`, `color/accent/…`, etc. `color-fg-default` appears as `color/fg/default` (no collision).
- **Existing flat file:** in a file already imported flat, re-import the same bundle. Expected: preview shows mostly `updated`; after Apply the previously-flat variables are now grouped (renamed in place), and any frame bound to one still resolves (binding preserved, ID unchanged).
- **Re-run idempotence:** import again. Expected: names already grouped → no spurious renames; counts stable.

---

## Self-Review

**Spec coverage:**
- Grouping rule (`color/<role>/<leaf>`, leaf keeps dashes) → Task 1 `groupedFigmaName` + tests. ✓
- Reversibility invariant → Task 1 test asserts `normalizeName(groupedFigmaName(x)) === x`. ✓
- Both collections / generic transform → applied per entry in Task 2 regardless of `collection`. ✓
- Bare-collision skip + warning, per collection, only 2-segment tokens → Task 2 `groupPrefixesByCollection` + skip block + tests (collision and non-collision cases). ✓
- Matching unchanged → no edit to the match key (`norm`/`normalizeName`); `figmaName` is additive. ✓
- Importer creates with grouped name + renames matched in place, ID preserved, idempotent → Task 3 block. ✓
- No pruning / stale bare var lingers → unchanged (no delete path added). ✓
- Pure core Figma-free → Task 1 helper and Task 2 planner import no `figma.*`; only Task 3 touches the API. ✓
- Prerequisite done (pipeline rename) → noted in Global Constraints; skip+warn is defensive. ✓

**Placeholder scan:** No TBDs; every code step shows complete code; every run step states expected output; Task 3's no-unit-test rationale is explicit with a manual checklist.

**Type consistency:** `groupedFigmaName(tokenName: string): string`, `PlanEntry.figmaName?: string`, and `targetName = entry.figmaName ?? entry.tokenName` are used consistently across Tasks 1–3. The planner sets `figmaName` on every entry; the importer reads it with a `?? entry.tokenName` fallback.
