import { TokenColorValue } from "@typings/color";

// ---- Raw bundle shape (as parsed from JSON) ----
export interface DtcgToken {
  $type: string;
  $value: TokenColorValue | string | unknown; // string => alias "{ref}"
  $description?: string;
}
// A token file is a map of token name -> token, plus a possible top-level
// "$description" string banner that is NOT a token.
export interface TokenFile {
  [key: string]: DtcgToken | string;
}
export interface BundleManifestCollection {
  modes: { [modeName: string]: string[] };
}
export interface BundleManifest {
  name: string;
  collections: { [collectionName: string]: BundleManifestCollection };
}
export interface TokenBundle {
  manifest: BundleManifest;
  files: { [filename: string]: TokenFile };
}

// ---- Parsed, validated, flattened representation ----
export interface ParsedToken {
  collection: string; // e.g. "color"
  mode: string; // e.g. "light"
  name: string; // raw token key, e.g. "color-neutral-700"
  type: string; // $type, e.g. "color"
  rawValue: TokenColorValue | string | unknown; // verbatim $value
  isAlias: boolean; // true when rawValue is a "{ref}" string
  aliasTarget?: string; // referenced token name without braces
}
export interface ParsedBundle {
  name: string;
  tokens: ParsedToken[];
  warnings: string[]; // manifest/file mismatches surfaced to the preview
}
