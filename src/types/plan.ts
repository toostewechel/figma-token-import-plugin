import { FigmaRGBA } from "@typings/color";

export type PlanAction = "update" | "create" | "skip";

export interface PlanEntry {
  collection: string;
  mode: string;
  tokenName: string; // raw token key
  figmaName?: string; // grouped Figma variable name (slash-path); falls back to tokenName at apply time
  action: PlanAction;
  figmaValue?: FigmaRGBA; // present for non-alias color writes
  aliasTargetName?: string; // present for alias writes (resolved at apply time)
  aliasTargetCollection?: string; // collection that defines the alias target (paired with aliasTargetName)
  existingVariableId?: string; // present when action === "update"
  reason?: string; // present when action === "skip"
}

export interface PlanSummary {
  collections: number;
  update: number;
  create: number;
  skip: number;
}

export interface Plan {
  entries: PlanEntry[];
  summary: PlanSummary;
  warnings: string[];
}

// ---- Figma-API-free snapshot of what already exists in the file ----
export type FigmaResolvedType = "COLOR" | "FLOAT" | "STRING" | "BOOLEAN";

export interface ExistingVariable {
  id: string;
  name: string; // raw Figma name, e.g. "color/neutral/700"
  normalizedName: string; // normalizeName(name)
  resolvedType: FigmaResolvedType;
  collectionName: string;
}

export interface ExistingCollection {
  exists: boolean;
  // normalizedName -> variable
  variables: { [normalizedName: string]: ExistingVariable };
}

export interface ExistingSnapshot {
  // collectionName -> collection
  collections: { [collectionName: string]: ExistingCollection };
}
