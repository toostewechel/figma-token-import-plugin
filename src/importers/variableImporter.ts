import { ExistingSnapshot, ExistingVariable, Plan } from "@typings/plan";
import { ParsedBundle } from "@typings/bundle";
import { ApplyDonePayload } from "@typings/messageType";
import { buildPlan } from "@planner/matchPlan";
import { normalizeName } from "@helpers/name";

// Read every local variable collection + variable into the pure snapshot
// shape the planner consumes. Keyed by collection name, then normalized
// variable name (matching the bundle's token keys).
export async function readSnapshot(): Promise<ExistingSnapshot> {
  const snapshot: ExistingSnapshot = { collections: {} };
  const collections = await figma.variables.getLocalVariableCollectionsAsync();

  for (const collection of collections) {
    const variables: { [normalizedName: string]: ExistingVariable } = {};
    for (const variableId of collection.variableIds) {
      const variable = await figma.variables.getVariableByIdAsync(variableId);
      if (!variable) continue;
      const normalizedName = normalizeName(variable.name);
      variables[normalizedName] = {
        id: variable.id,
        name: variable.name,
        normalizedName,
        resolvedType: variable.resolvedType,
        collectionName: collection.name,
      };
    }
    snapshot.collections[collection.name] = { exists: true, variables };
  }
  return snapshot;
}

export async function planImport(bundle: ParsedBundle): Promise<Plan> {
  const snapshot = await readSnapshot();
  return buildPlan(bundle, snapshot);
}

// Resolve (or create) a collection by name.
async function ensureCollection(
  name: string,
  cache: Map<string, VariableCollection>,
): Promise<VariableCollection> {
  const cached = cache.get(name);
  if (cached) return cached;
  const existing = (await figma.variables.getLocalVariableCollectionsAsync()).find((c) => c.name === name);
  const collection = existing ?? figma.variables.createVariableCollection(name);
  cache.set(name, collection);
  return collection;
}

// Ensure every mode named in the plan exists on the collection; return a
// name->modeId map. Renames the auto-created default mode to the first
// requested mode so no orphan "Mode 1" is left behind on new collections.
function ensureModes(collection: VariableCollection, modeNames: string[], createdFresh: boolean): Map<string, string> {
  const modeMap = new Map<string, string>();
  for (const mode of collection.modes) modeMap.set(mode.name, mode.modeId);

  modeNames.forEach((modeName, index) => {
    if (modeMap.has(modeName)) return;
    if (createdFresh && index === 0 && collection.modes.length === 1) {
      // Repurpose the default mode rather than adding a second one.
      const def = collection.modes[0];
      collection.renameMode(def.modeId, modeName);
      modeMap.clear();
      collection.modes.forEach((m) => modeMap.set(m.name, m.modeId));
    } else {
      const modeId = collection.addMode(modeName);
      modeMap.set(modeName, modeId);
    }
  });
  return modeMap;
}

export async function applyPlan(plan: Plan): Promise<ApplyDonePayload> {
  const failed: ApplyDonePayload["failed"] = [];
  let updated = 0;
  let created = 0;
  let skipped = plan.entries.filter((e) => e.action === "skip").length;

  const collectionCache = new Map<string, VariableCollection>();
  // collectionName -> (modeName -> modeId)
  const modeMaps = new Map<string, Map<string, string>>();
  // collectionName -> (normalizedTokenName -> Variable)
  const varMaps = new Map<string, Map<string, Variable>>();

  const writable = plan.entries.filter((e) => e.action !== "skip");

  // ---- Pass 1: ensure collections, modes, and variables exist ----
  const existingCollectionNames = new Set((await figma.variables.getLocalVariableCollectionsAsync()).map((c) => c.name));

  for (const entry of writable) {
    const collection = await ensureCollection(entry.collection, collectionCache);

    if (!modeMaps.has(entry.collection)) {
      const wasFresh = !existingCollectionNames.has(entry.collection);
      const modeNames = [...new Set(writable.filter((e) => e.collection === entry.collection).map((e) => e.mode))];
      modeMaps.set(entry.collection, ensureModes(collection, modeNames, wasFresh));
    }

    if (!varMaps.has(entry.collection)) varMaps.set(entry.collection, new Map());
    const varMap = varMaps.get(entry.collection)!;
    const norm = normalizeName(entry.tokenName);
    if (varMap.has(norm)) continue; // one variable serves all its modes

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
  }

  // ---- Pass 2: set values and wire aliases (all variables now exist) ----
  const findVariable = (collectionName: string, normName: string): Variable | undefined =>
    varMaps.get(collectionName)?.get(normName);

  for (const entry of writable) {
    const norm = normalizeName(entry.tokenName);
    const variable = findVariable(entry.collection, norm);
    const modeId = modeMaps.get(entry.collection)?.get(entry.mode);
    if (!variable || !modeId) {
      failed.push({ tokenName: entry.tokenName, mode: entry.mode, message: "variable or mode missing after pass 1" });
      continue;
    }

    try {
      if (entry.aliasTargetName) {
        // Resolve the alias target: prefer the recorded collection, then fall back to a global scan.
        const targetNorm = normalizeName(entry.aliasTargetName);
        let target: Variable | undefined = entry.aliasTargetCollection
          ? varMaps.get(entry.aliasTargetCollection)?.get(targetNorm)
          : undefined;
        if (!target) {
          // fallback: scan all collections (robustness if recorded collection missing)
          for (const map of varMaps.values()) {
            const found = map.get(targetNorm);
            if (found) { target = found; break; }
          }
        }
        if (!target) {
          failed.push({ tokenName: entry.tokenName, mode: entry.mode, message: `alias target "${entry.aliasTargetName}" not found` });
          continue;
        }
        variable.setValueForMode(modeId, figma.variables.createVariableAlias(target));
      } else if (entry.figmaValue) {
        variable.setValueForMode(modeId, entry.figmaValue);
      } else {
        failed.push({ tokenName: entry.tokenName, mode: entry.mode, message: "no value to write" });
        continue;
      }
      if (entry.action === "update") updated += 1;
      else created += 1;
    } catch (e) {
      failed.push({ tokenName: entry.tokenName, mode: entry.mode, message: String(e) });
    }
  }

  return { updated, created, skipped, failed };
}
