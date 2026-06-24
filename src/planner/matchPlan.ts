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
    const segs = normalizeName(t.name).split("-");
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
      figmaName: groupedFigmaName(norm),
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
    const segs = norm.split("-");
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

  const dedupedWarnings = [...new Set(warnings)];
  return { entries, summary, warnings: dedupedWarnings };
}
