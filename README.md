# Framna Token Importer

A Figma plugin that writes the theme-generation pipeline's color tokens back into Figma, **updating existing variables in place** so bound components pick up new values automatically. It is the inverse of the token exporter plugin.

## Usage
1. In the color studio, click **Copy tokens for Figma** (or save the repo's `manifest.json` + color `*.tokens.json` to one folder).
2. In Figma, run **Framna Token Importer**.
3. Upload the bundle `.json` (or the loose token files), or paste the studio output.
4. Review the preview (updated / created / skipped + warnings), then **Apply to Figma**.

## How it works
- Parses the `{ manifest, files }` bundle (or loose files) in the UI.
- The sandbox reads existing variables, matches by collection + mode + normalized name, and builds an update/create/skip plan.
- OKLCH values are converted to sRGB (P3→sRGB clipping at import is by design).
- Two-pass apply creates all variables first, then wires values and cross-collection aliases.

## Scope & limitations
- **Color only** (`primitives-color`, `color`). Non-color tokens are skipped with a warning.
- **Name-based matching:** renaming/reorganizing variables in Figma after export makes those tokens import as *new* instead of updating. The preview surfaces this.
- **No pruning:** variables absent from the bundle are left untouched.

## Develop
- `npm install`
- `npm run start` (watch) / `npm run build` (production)
- `npm run test` (Vitest, pure logic) / `npm run lint`

See `docs/superpowers/specs/2026-06-24-figma-token-import-design.md` for the full design.
