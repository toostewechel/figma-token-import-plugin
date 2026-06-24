import { TokenBundle, BundleManifest, TokenFile, DtcgToken, ParsedBundle, ParsedToken } from "@typings/bundle";
import { resolveManifest } from "@parsers/manifestReader";

function isObject(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

function isManifest(v: unknown): v is BundleManifest {
  return isObject(v) && typeof v.name === "string" && isObject(v.collections);
}

function isToken(v: unknown): v is DtcgToken {
  return isObject(v) && typeof v.$type === "string" && "$value" in v;
}

// Accept either a studio bundle {manifest, files} or a loose-files object
// (filename -> file content, including "manifest.json").
export function coerceToBundle(raw: unknown): TokenBundle {
  if (isObject(raw) && isManifest(raw.manifest) && isObject(raw.files)) {
    return { manifest: raw.manifest, files: raw.files as Record<string, TokenFile> };
  }
  if (isObject(raw) && isManifest(raw["manifest.json"])) {
    const manifest = raw["manifest.json"] as BundleManifest;
    const files: Record<string, TokenFile> = {};
    for (const [key, value] of Object.entries(raw)) {
      if (key === "manifest.json") continue;
      if (isObject(value)) files[key] = value as TokenFile;
    }
    return { manifest, files };
  }
  throw new Error(
    "Unrecognized input: expected a Figma token bundle ({ manifest, files }) or a set of token files including manifest.json.",
  );
}

// Validate + flatten a raw JSON value into a ParsedBundle.
export function parseBundle(raw: unknown): ParsedBundle {
  const bundle = coerceToBundle(raw);
  const warnings: string[] = [];
  const tokens: ParsedToken[] = [];

  for (const { collection, mode, files } of resolveManifest(bundle.manifest)) {
    for (const filename of files) {
      const file = bundle.files[filename];
      if (!file) {
        warnings.push(`Manifest references "${filename}" (${collection}/${mode}) but it is not in the bundle.`);
        continue;
      }
      for (const [name, entry] of Object.entries(file)) {
        if (name === "$description") continue; // top-level banner, not a token
        if (!isToken(entry)) continue;
        const value = entry.$value;
        const isAlias = typeof value === "string" && value.startsWith("{") && value.endsWith("}");
        tokens.push({
          collection,
          mode,
          name,
          type: entry.$type,
          rawValue: value,
          isAlias,
          aliasTarget: isAlias ? (value as string).slice(1, -1) : undefined,
        });
      }
    }
  }

  // Warn about bundle files never referenced by the manifest.
  const referenced = new Set(resolveManifest(bundle.manifest).flatMap((r) => r.files));
  for (const filename of Object.keys(bundle.files)) {
    if (!referenced.has(filename)) {
      warnings.push(`File "${filename}" is in the bundle but not referenced by the manifest; ignored.`);
    }
  }

  return { name: bundle.manifest.name, tokens, warnings };
}
