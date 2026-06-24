import { BundleManifest } from "@typings/bundle";

export interface ManifestRow {
  collection: string;
  mode: string;
  files: string[];
}

// Flatten manifest.collections -> modes -> files into ordered rows.
export function resolveManifest(manifest: BundleManifest): ManifestRow[] {
  const rows: ManifestRow[] = [];
  for (const [collection, def] of Object.entries(manifest.collections)) {
    for (const [mode, files] of Object.entries(def.modes)) {
      rows.push({ collection, mode, files });
    }
  }
  return rows;
}
