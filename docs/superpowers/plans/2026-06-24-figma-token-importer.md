# Figma Token Importer Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build a Figma plugin that reads the theme-generation pipeline's `{ manifest, files }` token bundle and writes the updated color values back into Figma, updating existing variables in place (preserving IDs and bindings) and creating only what is new.

**Architecture:** Inverts the existing exporter plugin. A React UI thread parses/validates the bundle and renders a preview; the sandbox thread reads existing Figma variables, builds an update/create/skip plan, and applies it on confirm. The conversion/matching/planning core is Figma-API-free and unit-tested with Vitest; only `variableImporter.ts` touches `figma.*`. Two-pass apply (create-all-then-wire) makes cross-collection aliases resolve.

**Tech Stack:** TypeScript, Webpack 5 (dual bundle: `plugin.ts` + `ui.tsx`), React 19 + `@emotion/css`, `culori` (OKLCH→sRGB), `@figma/plugin-typings`, Vitest (pure-logic tests), ESLint + Prettier.

## Global Constraints

- **Reference spec:** `docs/superpowers/specs/2026-06-24-figma-token-import-design.md`. The plan implements that spec.
- **Mirror the exporter's stack and conventions.** Exporter source: `/Users/tomoostewechel/Documents/GitHub/figma-token-export-plugin`. Same Webpack/TS/ESLint/Prettier setup, same folder pattern (`parsers`/`converters`/`importers`/`planner`/`helpers`/`types`), same `postMessage` protocol style, same path aliases.
- **`networkAccess` = none.** `manifest.json` declares `"networkAccess": { "allowedDomains": ["none"] }`.
- **Scope: color only.** Only `$type: "color"` tokens are written. Non-color tokens are classified `skip` with a warning — never an error.
- **Update in place, never prune.** Match by collection name + mode name + normalized variable name. Existing matches are overwritten (keep variable ID). Unmatched tokens are created. Variables absent from the bundle are left untouched.
- **`helpers/name.ts` must be byte-identical to the exporter's** so name matching is the exact inverse of export naming.
- **Pure core is Figma-API-free.** `parsers/`, `converters/`, `planner/`, `helpers/` must not import or call `figma.*` and must not import UI code. Only `importers/variableImporter.ts` and `plugin.ts` touch the Figma API.
- **All Figma variable I/O uses async APIs:** `getLocalVariableCollectionsAsync`, `getVariableByIdAsync`, `setValueForMode`.
- **TDD for pure logic.** Tasks 2, 4, 5, 6 are test-first. `variableImporter`/`plugin`/`ui` are validated manually in Figma (Task 9 checklist).

---

## File Structure

```
design-token-importer/
  package.json            # scripts, deps (Task 1)
  tsconfig.json           # path aliases (Task 1)
  webpack.config.js       # dual bundle (Task 1)
  eslint.config.js        # (Task 1)
  .prettierrc             # (Task 1)
  vitest.config.ts        # test runner + path aliases (Task 1)
  manifest.json           # Figma plugin manifest (Task 1)
  src/
    plugin.ts             # sandbox entry: message handling + plan cache (Task 8)
    ui/
      ui.html             # iframe root (Task 9)
      ui.tsx              # React UI: upload/paste/preview/report (Task 9)
      css/ui.css          # styles (Task 9)
    types/
      messageType.ts      # MessageType enum + payload interfaces (Task 3)
      color.ts            # color value + FigmaRGBA interfaces (Task 3)
      bundle.ts           # TokenBundle, ParsedBundle, ParsedToken (Task 3)
      plan.ts             # Plan, PlanEntry, ExistingSnapshot, ExistingVariable (Task 3)
      css.d.ts            # CSS module declaration (Task 3)
    helpers/
      name.ts             # normalizeName — verbatim from exporter (Task 2)
      color.ts            # culori wrappers, gamut clamp (Task 4)
    converters/
      colorConverter.ts   # TokenColorValue -> FigmaRGBA (Task 4)
    parsers/
      manifestReader.ts   # manifest -> [{collection, mode, files}] (Task 5)
      bundleParser.ts     # raw JSON -> ParsedBundle (validate) (Task 5)
    planner/
      matchPlan.ts        # ParsedBundle + ExistingSnapshot -> Plan (Task 6)
    importers/
      variableImporter.ts # snapshot read + two-pass apply (Task 7)
  test/
    name.test.ts          # (Task 2)
    colorConverter.test.ts# (Task 4)
    bundleParser.test.ts  # (Task 5)
    matchPlan.test.ts     # (Task 6)
  README.md               # (Task 10)
```

---

## Task 1: Project scaffolding & build pipeline

**Files:**
- Create: `package.json`, `tsconfig.json`, `webpack.config.js`, `eslint.config.js`, `.prettierrc`, `vitest.config.ts`, `manifest.json`, `.gitignore`
- Create: `src/plugin.ts` (temporary stub), `src/ui/ui.tsx` (temporary stub), `src/ui/ui.html`

**Interfaces:**
- Consumes: nothing.
- Produces: a buildable, lintable, testable skeleton. Path aliases `@helpers/*`, `@typings/*`, `@converters/*`, `@parsers/*`, `@planner/*`, `@importers/*`, `@ui/*`, `@src/*`.

- [ ] **Step 1: Create `package.json`**

```json
{
  "name": "design-token-importer",
  "version": "1.0.0",
  "description": "Framna design token importer — writes pipeline tokens back into Figma",
  "main": "dist/plugin.js",
  "scripts": {
    "start": "npx webpack --mode=development --watch",
    "build": "npx webpack --mode=production",
    "lint": "eslint .",
    "lint:fix": "eslint --fix .",
    "test": "vitest run",
    "test:watch": "vitest"
  },
  "author": "",
  "license": "",
  "devDependencies": {
    "@emotion/css": "^11.1.3",
    "@figma/eslint-plugin-figma-plugins": "*",
    "@figma/plugin-typings": "*",
    "@types/react": "^19.0.0",
    "@types/react-dom": "^19.0.0",
    "@typescript-eslint/eslint-plugin": "^8.58.0",
    "@typescript-eslint/parser": "^8.58.0",
    "css-loader": "^7.1.0",
    "eslint": "^10.1.0",
    "html-inline-script-webpack-plugin": "^3.2.0",
    "html-webpack-plugin": "^5.6.0",
    "prettier": "^3.8.0",
    "react": "^19.0.0",
    "react-dom": "^19.0.0",
    "style-loader": "^4.0.0",
    "ts-loader": "^9.5.0",
    "tsconfig-paths-webpack-plugin": "^4.2.0",
    "typescript": "^6.0.0",
    "vite-tsconfig-paths": "^5.1.0",
    "vitest": "^2.1.9",
    "webpack": "^5.105.0",
    "webpack-cli": "^7.0.0"
  },
  "dependencies": {
    "culori": "^4.0.2"
  }
}
```

- [ ] **Step 2: Create `tsconfig.json`** (exporter's config + the new aliases)

```json
{
  "compilerOptions": {
    "jsx": "react-jsx",
    "lib": ["dom", "es2020", "dom.iterable"],
    "target": "es6",
    "module": "es2020",
    "moduleResolution": "bundler",
    "esModuleInterop": true,
    "types": ["@figma/plugin-typings"],
    "paths": {
      "@src/*": ["./src/*"],
      "@ui/*": ["./src/ui/*"],
      "@helpers/*": ["./src/helpers/*"],
      "@converters/*": ["./src/converters/*"],
      "@parsers/*": ["./src/parsers/*"],
      "@planner/*": ["./src/planner/*"],
      "@importers/*": ["./src/importers/*"],
      "@typings/*": ["./src/types/*"]
    }
  },
  "include": ["src/**/*"],
  "files": ["src/plugin.ts"]
}
```

- [ ] **Step 3: Create `webpack.config.js`** (verbatim from exporter — it is stack-identical)

```javascript
const HtmlWebpackPlugin = require('html-webpack-plugin')
const HtmlInlineScriptPlugin = require('html-inline-script-webpack-plugin')
const TsconfigPathsPlugin = require('tsconfig-paths-webpack-plugin')
const path = require('path')
const webpack = require('webpack')

module.exports = (env, argv) => ({
    mode: argv.mode === 'production' ? 'production' : 'development',
    devtool: argv.mode === 'production' ? false : 'inline-source-map',
    entry: {
        ui: './src/ui/ui.tsx',
        plugin: './src/plugin.ts'
    },
    module: {
        rules: [
            { test: /\.tsx?$/, use: 'ts-loader', exclude: /node_modules/ },
            { test: /\.css$/, use: ['style-loader', 'css-loader'] },
            { test: /\.(png|jpg|gif|webp|svg|zip)$/, type: 'asset/inline' }
        ]
    },
    resolve: {
        extensions: ['.tsx', '.ts', '.jsx', '.js'],
        plugins: [new TsconfigPathsPlugin({})]
    },
    output: {
        filename: '[name].js',
        path: path.resolve(__dirname, 'dist')
    },
    plugins: [
        new webpack.DefinePlugin({ global: {} }),
        new HtmlWebpackPlugin({
            inject: 'body',
            template: './src/ui/ui.html',
            filename: 'ui.html',
            chunks: ['ui']
        }),
        new HtmlInlineScriptPlugin({ scriptMatchPattern: [/ui/] })
    ]
})
```

- [ ] **Step 4: Create `eslint.config.js`** (verbatim from exporter)

```javascript
const tseslint = require("@typescript-eslint/eslint-plugin");
const tsparser = require("@typescript-eslint/parser");
const figmaPlugin = require("@figma/eslint-plugin-figma-plugins");

module.exports = [
  { ignores: ["node_modules/**", "dist/**"] },
  {
    files: ["**/*.ts", "**/*.tsx"],
    languageOptions: {
      parser: tsparser,
      parserOptions: { project: "./tsconfig.json" },
    },
    plugins: { "@typescript-eslint": tseslint },
    rules: {
      ...tseslint.configs.recommended.rules,
      "@typescript-eslint/no-unused-vars": [
        "error",
        { argsIgnorePattern: "^_", varsIgnorePattern: "^_", caughtErrorsIgnorePattern: "^_" },
      ],
    },
  },
  figmaPlugin.flatConfigs.recommended,
];
```

- [ ] **Step 5: Create `.prettierrc`**

```json
{}
```

- [ ] **Step 6: Create `vitest.config.ts`** (resolves the same path aliases for tests)

```typescript
import { defineConfig } from "vitest/config";
import tsconfigPaths from "vite-tsconfig-paths";

export default defineConfig({
  plugins: [tsconfigPaths()],
  test: {
    environment: "node",
    include: ["test/**/*.test.ts"],
  },
});
```

- [ ] **Step 7: Create `manifest.json`** (no `id` — Figma assigns one on first import; no `inspect` capability — this plugin writes variables)

```json
{
  "name": "Framna Token Importer",
  "api": "1.0.0",
  "main": "dist/plugin.js",
  "editorType": ["figma"],
  "documentAccess": "dynamic-page",
  "ui": "dist/ui.html",
  "networkAccess": {
    "allowedDomains": ["none"]
  }
}
```

- [ ] **Step 8: Create `.gitignore`**

```
node_modules/
dist/
```

- [ ] **Step 9: Create temporary stubs so the build has entry points**

`src/ui/ui.html`:
```html
<div id="pluginUI"></div>
```

`src/plugin.ts`:
```typescript
// Replaced in Task 8.
figma.showUI(__html__, { width: 460, height: 600 });
```

`src/ui/ui.tsx`:
```tsx
// Replaced in Task 9.
import { createRoot } from "react-dom/client";
const container = document.getElementById("pluginUI");
if (container) createRoot(container).render(<div>Token Importer</div>);
```

- [ ] **Step 10: Install dependencies**

Run: `npm install`
Expected: completes without error; `node_modules/` populated.

- [ ] **Step 11: Verify build and test runner**

Run: `npm run build && npm run test -- --passWithNoTests`
Expected: webpack writes `dist/plugin.js` and `dist/ui.html`; Vitest reports "no test files found" but exits 0.

- [ ] **Step 12: Commit**

```bash
git add -A
git commit -m "chore: scaffold importer plugin (webpack, ts, eslint, vitest, manifest)"
```

---

## Task 2: `normalizeName` helper + parity test

**Files:**
- Create: `src/helpers/name.ts`
- Test: `test/name.test.ts`

**Interfaces:**
- Produces: `normalizeName(name: string): string` — `/`→`-`, whitespace→`-`, lowercase. Used by `manifestReader`, `matchPlan`, and `variableImporter` to match token keys against Figma variable names.

- [ ] **Step 1: Write the failing test**

`test/name.test.ts`:
```typescript
import { describe, it, expect } from "vitest";
import { normalizeName } from "@helpers/name";

describe("normalizeName", () => {
  it("replaces slashes with dashes and lowercases", () => {
    expect(normalizeName("color/neutral/700")).toBe("color-neutral-700");
  });

  it("replaces whitespace with dashes", () => {
    expect(normalizeName("Font Weight Bold")).toBe("font-weight-bold");
  });

  it("is idempotent on already-normalized names (matching invariant)", () => {
    // A token key from the bundle, fed back through, must be unchanged —
    // this is what lets a created variable re-match on a later import.
    expect(normalizeName("color-neutral-700")).toBe("color-neutral-700");
  });

  it("round-trips a grouped Figma name to its bundle token key", () => {
    // Export normalized "color/accent/500" -> "color-accent-500"; the
    // importer must derive the same key from the existing Figma variable.
    const figmaName = "color/accent/500";
    const tokenKey = "color-accent-500";
    expect(normalizeName(figmaName)).toBe(tokenKey);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npm run test -- name`
Expected: FAIL — cannot resolve `@helpers/name`.

- [ ] **Step 3: Write the implementation** (verbatim from exporter)

`src/helpers/name.ts`:
```typescript
export function normalizeName(name: string): string {
  return name.replace(/\//g, "-").replace(/\s+/g, "-").toLowerCase();
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npm run test -- name`
Expected: PASS (4 tests).

- [ ] **Step 5: Commit**

```bash
git add src/helpers/name.ts test/name.test.ts
git commit -m "feat: add normalizeName helper (verbatim from exporter) with parity tests"
```

---

## Task 3: Shared types

**Files:**
- Create: `src/types/color.ts`, `src/types/bundle.ts`, `src/types/plan.ts`, `src/types/messageType.ts`, `src/types/css.d.ts`

**Interfaces:**
- Produces: the data contracts every later task imports. These are the canonical names — later tasks must use them exactly.

- [ ] **Step 1: Create `src/types/color.ts`**

```typescript
// A DTCG color value as it appears in the bundle (oklch from the engine,
// or srgb for static passthrough palettes).
export interface OklchColorValue {
  colorSpace: "oklch";
  components: [number, number, number]; // [l, c, h]
  alpha?: number;
}
export interface SrgbColorValue {
  colorSpace: "srgb";
  components: [number, number, number]; // [r, g, b] in 0..1
  alpha?: number;
  hex?: string;
}
export type TokenColorValue = OklchColorValue | SrgbColorValue;

// The value shape Figma's setValueForMode expects for a COLOR variable.
export interface FigmaRGBA {
  r: number;
  g: number;
  b: number;
  a: number;
}
```

- [ ] **Step 2: Create `src/types/bundle.ts`**

```typescript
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
```

- [ ] **Step 3: Create `src/types/plan.ts`**

```typescript
import { FigmaRGBA } from "@typings/color";

export type PlanAction = "update" | "create" | "skip";

export interface PlanEntry {
  collection: string;
  mode: string;
  tokenName: string; // raw token key
  action: PlanAction;
  figmaValue?: FigmaRGBA; // present for non-alias color writes
  aliasTargetName?: string; // present for alias writes (resolved at apply time)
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
```

- [ ] **Step 4: Create `src/types/messageType.ts`** (mirrors exporter's enum + payloads)

```typescript
import { TokenBundle } from "@typings/bundle";
import { PlanSummary } from "@typings/plan";

export enum MessageType {
  PlanRequest = "PLAN_REQUEST", // UI -> sandbox: here is the parsed bundle
  PlanReady = "PLAN_READY", // sandbox -> UI: preview summary + warnings
  ApplyRequest = "APPLY_REQUEST", // UI -> sandbox: apply the cached plan
  ApplyDone = "APPLY_DONE", // sandbox -> UI: result report
  Error = "ERROR", // sandbox -> UI: fatal error message
}

// UI -> sandbox
export interface PlanRequestPayload {
  bundle: TokenBundle;
}
// sandbox -> UI
export interface PlanReadyPayload {
  summary: PlanSummary;
  warnings: string[];
}
// sandbox -> UI
export interface ApplyDonePayload {
  updated: number;
  created: number;
  skipped: number;
  failed: { tokenName: string; mode: string; message: string }[];
}
// sandbox -> UI
export interface ErrorPayload {
  message: string;
}
```

- [ ] **Step 5: Create `src/types/css.d.ts`**

```typescript
declare module "*.css";
```

- [ ] **Step 6: Verify types compile**

Run: `npx tsc --noEmit`
Expected: no errors.

- [ ] **Step 7: Commit**

```bash
git add src/types
git commit -m "feat: add shared types (color, bundle, plan, messages)"
```

---

## Task 4: Color conversion (OKLCH/sRGB → Figma RGBA)

**Files:**
- Create: `src/helpers/color.ts`, `src/converters/colorConverter.ts`
- Test: `test/colorConverter.test.ts`

**Interfaces:**
- Consumes: `TokenColorValue`, `FigmaRGBA` from `@typings/color`.
- Produces:
  - `helpers/color.ts`: `oklchToRgba(l: number, c: number, h: number, alpha: number): FigmaRGBA` — culori conversion + sRGB-gamut chroma clamp + channel clamp to 0..1.
  - `converters/colorConverter.ts`: `convertColorValue(value: TokenColorValue): FigmaRGBA` — dispatches on `colorSpace` (oklch → convert; srgb → passthrough).

- [ ] **Step 1: Write the failing test**

`test/colorConverter.test.ts`:
```typescript
import { describe, it, expect } from "vitest";
import { convertColorValue } from "@converters/colorConverter";
import { oklchToRgba } from "@helpers/color";

const close = (a: number, b: number, eps = 0.01) => Math.abs(a - b) <= eps;

describe("oklchToRgba", () => {
  it("converts white (L=1) to rgb ~1,1,1", () => {
    const { r, g, b, a } = oklchToRgba(1, 0, 75, 1);
    expect(close(r, 1) && close(g, 1) && close(b, 1)).toBe(true);
    expect(a).toBe(1);
  });

  it("converts pure black (L=0) to rgb ~0,0,0", () => {
    const { r, g, b } = oklchToRgba(0, 0, 0, 1);
    expect(close(r, 0) && close(g, 0) && close(b, 0)).toBe(true);
  });

  it("keeps all channels within the sRGB gamut [0,1]", () => {
    // A high-chroma oklch that is out of sRGB gamut must be clamped, not NaN/over 1.
    const { r, g, b } = oklchToRgba(0.65, 0.3, 145, 1);
    for (const ch of [r, g, b]) {
      expect(ch).toBeGreaterThanOrEqual(0);
      expect(ch).toBeLessThanOrEqual(1);
    }
  });

  it("preserves alpha", () => {
    expect(oklchToRgba(0.5, 0.05, 75, 0.48).a).toBe(0.48);
  });
});

describe("convertColorValue", () => {
  it("converts an oklch token value", () => {
    const out = convertColorValue({ colorSpace: "oklch", components: [1, 0, 75] });
    expect(close(out.r, 1) && close(out.g, 1) && close(out.b, 1)).toBe(true);
    expect(out.a).toBe(1);
  });

  it("passes srgb components straight through", () => {
    const out = convertColorValue({ colorSpace: "srgb", components: [0.2, 0.4, 0.8], alpha: 0.5 });
    expect(out).toEqual({ r: 0.2, g: 0.4, b: 0.8, a: 0.5 });
  });

  it("defaults alpha to 1 when absent", () => {
    const out = convertColorValue({ colorSpace: "srgb", components: [0.1, 0.1, 0.1] });
    expect(out.a).toBe(1);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npm run test -- colorConverter`
Expected: FAIL — cannot resolve `@converters/colorConverter` / `@helpers/color`.

- [ ] **Step 3: Implement `src/helpers/color.ts`**

```typescript
import { clampChroma, converter } from "culori";
import { FigmaRGBA } from "@typings/color";

const toRgb = converter("rgb");
const clamp01 = (n: number): number => Math.min(1, Math.max(0, n));

// Convert an OKLCH triple to an sRGB RGBA in 0..1. The engine already
// P3-clamps; here we reduce chroma until the color is inside the sRGB
// gamut, then convert and clamp channels. P3->sRGB clipping is by design.
export function oklchToRgba(l: number, c: number, h: number, alpha: number): FigmaRGBA {
  const clamped = clampChroma({ mode: "oklch", l, c, h }, "oklch", "rgb");
  const rgb = toRgb(clamped);
  return {
    r: clamp01(rgb.r),
    g: clamp01(rgb.g),
    b: clamp01(rgb.b),
    a: alpha,
  };
}
```

- [ ] **Step 4: Implement `src/converters/colorConverter.ts`**

```typescript
import { TokenColorValue, FigmaRGBA } from "@typings/color";
import { oklchToRgba } from "@helpers/color";

// Convert a DTCG color value (oklch or srgb object) to a Figma RGBA.
export function convertColorValue(value: TokenColorValue): FigmaRGBA {
  const alpha = value.alpha ?? 1;
  if (value.colorSpace === "oklch") {
    const [l, c, h] = value.components;
    return oklchToRgba(l, c, h, alpha);
  }
  // srgb: components are already r,g,b in 0..1
  const [r, g, b] = value.components;
  return { r, g, b, a: alpha };
}
```

- [ ] **Step 5: Run test to verify it passes**

Run: `npm run test -- colorConverter`
Expected: PASS (7 tests).

- [ ] **Step 6: Commit**

```bash
git add src/helpers/color.ts src/converters/colorConverter.ts test/colorConverter.test.ts
git commit -m "feat: add color conversion (oklch/srgb -> Figma RGBA) with culori gamut clamp"
```

---

## Task 5: Bundle parser & manifest reader

**Files:**
- Create: `src/parsers/manifestReader.ts`, `src/parsers/bundleParser.ts`
- Test: `test/bundleParser.test.ts`

**Interfaces:**
- Consumes: `TokenBundle`, `ParsedBundle`, `ParsedToken`, `BundleManifest` from `@typings/bundle`; `normalizeName` (not needed here — names kept raw).
- Produces:
  - `manifestReader.ts`: `resolveManifest(manifest: BundleManifest): { collection: string; mode: string; files: string[] }[]` — flattens collections→modes→files in order.
  - `bundleParser.ts`:
    - `parseBundle(raw: unknown): ParsedBundle` — validates shape, flattens tokens, records warnings. Throws `Error` with a clear message on invalid input.
    - `coerceToBundle(raw: unknown): TokenBundle` — accepts either a studio bundle `{manifest, files}` OR a loose-files object `{ "manifest.json": {...}, "x.tokens.json": {...} }` and returns a `TokenBundle`. (Loose-files support enables uploading repo `tokens/*.json` + `manifest.json`.)

- [ ] **Step 1: Write the failing test**

`test/bundleParser.test.ts`:
```typescript
import { describe, it, expect } from "vitest";
import { parseBundle, coerceToBundle } from "@parsers/bundleParser";
import { resolveManifest } from "@parsers/manifestReader";

const studioBundle = {
  manifest: {
    name: "Design Tokens",
    collections: {
      "primitives-color": { modes: { "mode-1": ["primitives-color.mode-1.tokens.json"] } },
      color: { modes: { light: ["color.light.tokens.json"], dark: ["color.dark.tokens.json"] } },
    },
  },
  files: {
    "primitives-color.mode-1.tokens.json": {
      $description: "auto-generated by build:theme — do not edit",
      "color-accent-500": { $type: "color", $value: { colorSpace: "oklch", components: [0.54, 0.19, 151] } },
    },
    "color.light.tokens.json": {
      "color-bg-accent": { $type: "color", $value: "{color-accent-500}" },
      "color-state-hover-intensity": { $type: "dimension", $value: { value: 0.92, unit: "px" } },
    },
    "color.dark.tokens.json": {
      "color-bg-accent": { $type: "color", $value: "{color-accent-500}" },
    },
  },
};

describe("resolveManifest", () => {
  it("flattens collections/modes/files in order", () => {
    const rows = resolveManifest(studioBundle.manifest as any);
    expect(rows).toContainEqual({ collection: "color", mode: "light", files: ["color.light.tokens.json"] });
    expect(rows).toContainEqual({ collection: "color", mode: "dark", files: ["color.dark.tokens.json"] });
    expect(rows.length).toBe(3);
  });
});

describe("parseBundle", () => {
  it("flattens every token with collection/mode/name/type", () => {
    const parsed = parseBundle(studioBundle);
    expect(parsed.name).toBe("Design Tokens");
    const t = parsed.tokens.find((x) => x.collection === "color" && x.mode === "light" && x.name === "color-bg-accent");
    expect(t).toBeDefined();
    expect(t!.type).toBe("color");
    expect(t!.isAlias).toBe(true);
    expect(t!.aliasTarget).toBe("color-accent-500");
  });

  it("marks object color values as non-alias", () => {
    const parsed = parseBundle(studioBundle);
    const t = parsed.tokens.find((x) => x.name === "color-accent-500")!;
    expect(t.isAlias).toBe(false);
    expect(t.type).toBe("color");
  });

  it("ignores the top-level $description banner (not a token)", () => {
    const parsed = parseBundle(studioBundle);
    expect(parsed.tokens.some((x) => x.name === "$description")).toBe(false);
  });

  it("carries non-color tokens through (planner decides to skip them)", () => {
    const parsed = parseBundle(studioBundle);
    const dim = parsed.tokens.find((x) => x.name === "color-state-hover-intensity");
    expect(dim).toBeDefined();
    expect(dim!.type).toBe("dimension");
  });

  it("warns when the manifest references a missing file", () => {
    const broken = JSON.parse(JSON.stringify(studioBundle));
    broken.manifest.collections.color.modes.light = ["does-not-exist.json"];
    const parsed = parseBundle(broken);
    expect(parsed.warnings.some((w) => w.includes("does-not-exist.json"))).toBe(true);
  });

  it("throws on input that is neither a bundle nor loose files", () => {
    expect(() => parseBundle({ foo: "bar" })).toThrow();
  });
});

describe("coerceToBundle", () => {
  it("accepts a studio bundle unchanged", () => {
    const b = coerceToBundle(studioBundle);
    expect(b.manifest.name).toBe("Design Tokens");
    expect(Object.keys(b.files)).toContain("color.light.tokens.json");
  });

  it("accepts loose files keyed by filename (manifest.json + token files)", () => {
    const loose: Record<string, unknown> = {
      "manifest.json": studioBundle.manifest,
      "primitives-color.mode-1.tokens.json": studioBundle.files["primitives-color.mode-1.tokens.json"],
      "color.light.tokens.json": studioBundle.files["color.light.tokens.json"],
      "color.dark.tokens.json": studioBundle.files["color.dark.tokens.json"],
    };
    const b = coerceToBundle(loose);
    expect(b.manifest.name).toBe("Design Tokens");
    expect(b.files["color.light.tokens.json"]).toBeDefined();
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npm run test -- bundleParser`
Expected: FAIL — modules not found.

- [ ] **Step 3: Implement `src/parsers/manifestReader.ts`**

```typescript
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
```

- [ ] **Step 4: Implement `src/parsers/bundleParser.ts`**

```typescript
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
```

- [ ] **Step 5: Run test to verify it passes**

Run: `npm run test -- bundleParser`
Expected: PASS (all `resolveManifest`, `parseBundle`, `coerceToBundle` tests).

- [ ] **Step 6: Commit**

```bash
git add src/parsers test/bundleParser.test.ts
git commit -m "feat: add bundle parser + manifest reader (studio bundle & loose files)"
```

---

## Task 6: Match planner (the core)

**Files:**
- Create: `src/planner/matchPlan.ts`
- Test: `test/matchPlan.test.ts`

**Interfaces:**
- Consumes: `ParsedBundle`, `ParsedToken` from `@typings/bundle`; `Plan`, `PlanEntry`, `ExistingSnapshot`, `ExistingVariable` from `@typings/plan`; `convertColorValue` from `@converters/colorConverter`; `normalizeName` from `@helpers/name`; `TokenColorValue` from `@typings/color`.
- Produces: `buildPlan(bundle: ParsedBundle, snapshot: ExistingSnapshot): Plan`. Pure — no `figma.*`. Classifies each token `update`/`create`/`skip`, converts color values, records alias targets and warnings.

- [ ] **Step 1: Write the failing test**

`test/matchPlan.test.ts`:
```typescript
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
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npm run test -- matchPlan`
Expected: FAIL — `@planner/matchPlan` not found.

- [ ] **Step 3: Implement `src/planner/matchPlan.ts`**

```typescript
import { ParsedBundle, ParsedToken } from "@typings/bundle";
import { Plan, PlanEntry, ExistingSnapshot } from "@typings/plan";
import { TokenColorValue } from "@typings/color";
import { convertColorValue } from "@converters/colorConverter";
import { normalizeName } from "@helpers/name";

// Set of all token names present anywhere in the bundle (for alias validation).
function bundleTokenNames(bundle: ParsedBundle): Set<string> {
  return new Set(bundle.tokens.map((t) => normalizeName(t.name)));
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
  const allNames = bundleTokenNames(bundle);
  const touchedCollections = new Set<string>();

  for (const token of bundle.tokens) {
    touchedCollections.add(token.collection);
    const norm = normalizeName(token.name);
    const existing = snapshot.collections[token.collection]?.variables[norm];

    const base: PlanEntry = {
      collection: token.collection,
      mode: token.mode,
      tokenName: token.name,
      action: "create",
    };

    // 1. Non-color tokens are out of scope -> skip with a warning.
    if (token.type !== "color") {
      entries.push({ ...base, action: "skip", reason: `unsupported type "${token.type}"` });
      continue;
    }

    // 2. Type conflict: a same-named existing variable that is not COLOR.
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

    // 3. Alias token.
    if (token.isAlias) {
      const target = token.aliasTarget ? normalizeName(token.aliasTarget) : "";
      if (!target || !allNames.has(target)) {
        entries.push({ ...base, action: "skip", reason: `unresolvable alias "{${token.aliasTarget}}"` });
        warnings.push(`Skipped "${token.name}" (${token.collection}/${token.mode}): alias target "{${token.aliasTarget}}" not found in bundle.`);
        continue;
      }
      entries.push({ ...base, action, existingVariableId, aliasTargetName: token.aliasTarget });
      continue;
    }

    // 4. Direct color value.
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

- [ ] **Step 4: Run test to verify it passes**

Run: `npm run test -- matchPlan`
Expected: PASS (all buildPlan tests).

- [ ] **Step 5: Run the full suite + lint**

Run: `npm run test && npm run lint`
Expected: all tests pass; lint clean.

- [ ] **Step 6: Commit**

```bash
git add src/planner test/matchPlan.test.ts
git commit -m "feat: add match planner (update/create/skip classification + alias resolution)"
```

---

## Task 7: Variable importer (Figma snapshot + two-pass apply)

**Files:**
- Create: `src/importers/variableImporter.ts`

**Interfaces:**
- Consumes: `ExistingSnapshot`, `ExistingVariable`, `Plan`, `PlanEntry` from `@typings/plan`; `ParsedBundle` from `@typings/bundle`; `buildPlan` from `@planner/matchPlan`; `normalizeName` from `@helpers/name`; `ApplyDonePayload` from `@typings/messageType`.
- Produces:
  - `readSnapshot(): Promise<ExistingSnapshot>` — reads all local collections/variables into the pure snapshot shape.
  - `planImport(bundle: ParsedBundle): Promise<Plan>` — `buildPlan(bundle, await readSnapshot())`.
  - `applyPlan(plan: Plan): Promise<ApplyDonePayload>` — two-pass create-then-wire, per-entry error capture.

This task is validated manually in Figma (Task 9). It cannot be unit-tested without the Figma API.

- [ ] **Step 1: Implement `readSnapshot`**

`src/importers/variableImporter.ts`:
```typescript
import { ExistingSnapshot, ExistingVariable, Plan, PlanEntry } from "@typings/plan";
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
```

- [ ] **Step 2: Implement `planImport`** (append to the same file)

```typescript
export async function planImport(bundle: ParsedBundle): Promise<Plan> {
  const snapshot = await readSnapshot();
  return buildPlan(bundle, snapshot);
}
```

- [ ] **Step 3: Implement the two-pass `applyPlan`** (append to the same file)

```typescript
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
        // Resolve the alias target across all touched collections.
        const targetNorm = normalizeName(entry.aliasTargetName);
        let target: Variable | undefined;
        for (const map of varMaps.values()) {
          const found = map.get(targetNorm);
          if (found) {
            target = found;
            break;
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
```

- [ ] **Step 4: Verify it compiles**

Run: `npx tsc --noEmit && npm run lint`
Expected: no type errors; lint clean.

- [ ] **Step 5: Commit**

```bash
git add src/importers/variableImporter.ts
git commit -m "feat: add variable importer (snapshot read + two-pass create/wire apply)"
```

---

## Task 8: Sandbox entry (`plugin.ts`) with plan caching

**Files:**
- Modify: `src/plugin.ts` (replace the Task 1 stub)

**Interfaces:**
- Consumes: `MessageType`, `PlanRequestPayload`, `PlanReadyPayload`, `ApplyDonePayload`, `ErrorPayload` from `@typings/messageType`; `parseBundle` from `@parsers/bundleParser`; `planImport`, `applyPlan` from `@importers/variableImporter`; `Plan` from `@typings/plan`.
- Produces: the running sandbox. Handles `PLAN_REQUEST` (build + cache plan, post summary) and `APPLY_REQUEST` (apply cached plan, post report).

- [ ] **Step 1: Replace `src/plugin.ts`**

```typescript
import { MessageType, PlanRequestPayload } from "@typings/messageType";
import { Plan } from "@typings/plan";
import { parseBundle } from "@parsers/bundleParser";
import { planImport, applyPlan } from "@importers/variableImporter";

figma.showUI(__html__, { themeColors: true, width: 460, height: 600 });

// The plan previewed in PLAN_READY is cached here so APPLY_REQUEST executes
// exactly what the user confirmed. A new PLAN_REQUEST replaces it.
let cachedPlan: Plan | null = null;

figma.ui.onmessage = async (msg: { type: MessageType; payload?: unknown }) => {
  try {
    if (msg.type === MessageType.PlanRequest) {
      const { bundle } = msg.payload as PlanRequestPayload;
      const parsed = parseBundle(bundle); // throws on invalid input
      cachedPlan = await planImport(parsed);
      figma.ui.postMessage({
        type: MessageType.PlanReady,
        payload: { summary: cachedPlan.summary, warnings: cachedPlan.warnings },
      });
      return;
    }

    if (msg.type === MessageType.ApplyRequest) {
      if (!cachedPlan) {
        figma.ui.postMessage({ type: MessageType.Error, payload: { message: "No plan to apply. Parse a bundle first." } });
        return;
      }
      const report = await applyPlan(cachedPlan);
      cachedPlan = null;
      figma.ui.postMessage({ type: MessageType.ApplyDone, payload: report });
      return;
    }
  } catch (e) {
    figma.ui.postMessage({ type: MessageType.Error, payload: { message: e instanceof Error ? e.message : String(e) } });
  }
};
```

Note: `parseBundle` accepts the raw bundle; the UI sends the raw parsed JSON object as `bundle`. `coerceToBundle` inside `parseBundle` handles both bundle and loose-files shapes, so `PlanRequestPayload.bundle` is typed loosely as `TokenBundle` but tolerates loose files at runtime.

- [ ] **Step 2: Verify it compiles**

Run: `npx tsc --noEmit && npm run lint`
Expected: no errors.

- [ ] **Step 3: Build**

Run: `npm run build`
Expected: `dist/plugin.js` rebuilt without error.

- [ ] **Step 4: Commit**

```bash
git add src/plugin.ts
git commit -m "feat: add sandbox entry with plan/apply message handling and plan cache"
```

---

## Task 9: React UI (upload, paste, preview, report)

**Files:**
- Modify: `src/ui/ui.tsx` (replace stub)
- Create: `src/ui/css/ui.css`
- (Keep `src/ui/ui.html` from Task 1.)

**Interfaces:**
- Consumes: `MessageType`, `PlanReadyPayload`, `ApplyDonePayload`, `ErrorPayload` from `@typings/messageType`.
- Produces: the iframe UI. Reads a file or pasted text, parses JSON in the UI, posts `PLAN_REQUEST`, renders the summary + warnings, posts `APPLY_REQUEST` on confirm, renders the report.

- [ ] **Step 1: Create `src/ui/css/ui.css`**

```css
:root { color-scheme: light dark; }
body { font-family: Inter, sans-serif; font-size: 12px; margin: 0; }
.wrap { padding: 16px; display: flex; flex-direction: column; gap: 12px; }
.dropzone { border: 1px dashed #888; border-radius: 6px; padding: 20px; text-align: center; cursor: pointer; }
.dropzone.dragover { border-color: #0d99ff; background: rgba(13,153,255,0.06); }
textarea { width: 100%; min-height: 120px; font-family: monospace; font-size: 11px; box-sizing: border-box; }
button { padding: 8px 14px; border-radius: 6px; border: none; cursor: pointer; font-weight: 600; }
button.primary { background: #0d99ff; color: #fff; }
button.secondary { background: transparent; border: 1px solid #888; }
button:disabled { opacity: 0.5; cursor: not-allowed; }
.row { display: flex; gap: 8px; }
.summary { background: rgba(127,127,127,0.1); border-radius: 6px; padding: 12px; }
.summary b { font-size: 14px; }
.warnings { color: #b35900; max-height: 160px; overflow: auto; }
.warnings ul { margin: 4px 0; padding-left: 18px; }
.error { color: #d92d20; font-weight: 600; }
.muted { opacity: 0.7; }
```

- [ ] **Step 2: Replace `src/ui/ui.tsx`**

```tsx
import { createRoot } from "react-dom/client";
import { useEffect, useRef, useState } from "react";
import {
  MessageType,
  PlanReadyPayload,
  ApplyDonePayload,
  ErrorPayload,
} from "@typings/messageType";
import "./css/ui.css";

type Phase = "input" | "preview" | "applying" | "done";

function post(type: MessageType, payload?: unknown) {
  parent.postMessage({ pluginMessage: { type, payload } }, "*");
}

function App() {
  const [phase, setPhase] = useState<Phase>("input");
  const [text, setText] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [summary, setSummary] = useState<PlanReadyPayload["summary"] | null>(null);
  const [warnings, setWarnings] = useState<string[]>([]);
  const [report, setReport] = useState<ApplyDonePayload | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const [dragover, setDragover] = useState(false);

  useEffect(() => {
    window.onmessage = (event) => {
      const msg = event.data?.pluginMessage;
      if (!msg) return;
      if (msg.type === MessageType.PlanReady) {
        const p = msg.payload as PlanReadyPayload;
        setSummary(p.summary);
        setWarnings(p.warnings);
        setPhase("preview");
        setError(null);
      } else if (msg.type === MessageType.ApplyDone) {
        setReport(msg.payload as ApplyDonePayload);
        setPhase("done");
      } else if (msg.type === MessageType.Error) {
        setError((msg.payload as ErrorPayload).message);
        setPhase("input");
      }
    };
  }, []);

  function submit(raw: string) {
    setError(null);
    let parsed: unknown;
    try {
      parsed = JSON.parse(raw);
    } catch {
      setError("That is not valid JSON. Paste or upload the bundle from the color studio.");
      return;
    }
    post(MessageType.PlanRequest, { bundle: parsed });
  }

  function onFile(file: File) {
    const reader = new FileReader();
    reader.onload = () => {
      const content = String(reader.result ?? "");
      setText(content);
      submit(content);
    };
    reader.readAsText(file);
  }

  function reset() {
    setPhase("input");
    setText("");
    setSummary(null);
    setWarnings([]);
    setReport(null);
    setError(null);
  }

  return (
    <div className="wrap">
      <div>
        <b>Framna Token Importer</b>
        <div className="muted">Bring updated colors from the theme pipeline back into Figma.</div>
      </div>

      {phase === "input" && (
        <>
          <div
            className={`dropzone${dragover ? " dragover" : ""}`}
            onClick={() => fileRef.current?.click()}
            onDragOver={(e) => { e.preventDefault(); setDragover(true); }}
            onDragLeave={() => setDragover(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragover(false);
              const f = e.dataTransfer.files?.[0];
              if (f) onFile(f);
            }}
          >
            Drop a bundle .json here, or click to choose a file
          </div>
          <input
            ref={fileRef}
            type="file"
            accept="application/json,.json"
            style={{ display: "none" }}
            onChange={(e) => { const f = e.target.files?.[0]; if (f) onFile(f); }}
          />
          <div className="muted">…or paste the studio's "Copy tokens for Figma" output:</div>
          <textarea value={text} onChange={(e) => setText(e.target.value)} placeholder='{ "manifest": ..., "files": ... }' />
          <button className="primary" disabled={!text.trim()} onClick={() => submit(text)}>Parse & preview</button>
          {error && <div className="error">{error}</div>}
        </>
      )}

      {phase === "preview" && summary && (
        <>
          <div className="summary">
            <b>{summary.update + summary.create} variables will be written</b>
            <div>{summary.collections} collection(s)</div>
            <div>{summary.update} updated · {summary.create} created · {summary.skip} skipped</div>
          </div>
          {warnings.length > 0 && (
            <div className="warnings">
              {warnings.length} warning(s):
              <ul>{warnings.map((w, i) => <li key={i}>{w}</li>)}</ul>
            </div>
          )}
          <div className="row">
            <button className="secondary" onClick={reset}>Cancel</button>
            <button className="primary" onClick={() => { setPhase("applying"); post(MessageType.ApplyRequest); }}>
              Apply to Figma
            </button>
          </div>
        </>
      )}

      {phase === "applying" && <div>Applying…</div>}

      {phase === "done" && report && (
        <>
          <div className="summary">
            <b>Done</b>
            <div>{report.updated} updated · {report.created} created · {report.skipped} skipped</div>
            {report.failed.length > 0 && (
              <div className="warnings">
                {report.failed.length} failed:
                <ul>{report.failed.map((f, i) => <li key={i}>{f.tokenName} ({f.mode}): {f.message}</li>)}</ul>
              </div>
            )}
          </div>
          <button className="primary" onClick={reset}>Import another</button>
        </>
      )}
    </div>
  );
}

const container = document.getElementById("pluginUI");
if (container) createRoot(container).render(<App />);
```

- [ ] **Step 3: Build**

Run: `npm run build`
Expected: `dist/ui.html` (with inlined script) and `dist/plugin.js` produced without error.

- [ ] **Step 4: Lint**

Run: `npm run lint`
Expected: clean.

- [ ] **Step 5: Commit**

```bash
git add src/ui
git commit -m "feat: add React UI (upload/paste, preview summary, apply, report)"
```

---

## Task 10: Manual verification in Figma + README

**Files:**
- Create: `README.md`

**Interfaces:**
- Consumes: the built `dist/`.
- Produces: a documented, manually-verified plugin.

- [ ] **Step 1: Generate a real bundle to test with**

In the pipeline repo, run the studio and click **"Copy tokens for Figma"**, OR build a bundle file from disk:
```bash
cd /Users/tomoostewechel/Documents/GitHub/theme-generation-pipeline
npm run build:theme
```
Save the clipboard contents (or assemble `manifest.json` + the three color `*.tokens.json` files) to a file `~/Desktop/bundle.json` for upload testing.

- [ ] **Step 2: Load the plugin in Figma**

Figma desktop → Plugins → Development → Import plugin from manifest → select `design-token-importer/manifest.json`. Run it in a test file.

- [ ] **Step 3: Verify first-import (empty file) path**

In a blank file, upload `bundle.json`. Expected: preview shows `create` counts equal to the token count, `0` updated. Apply. Expected: `primitives-color` and `color` collections appear; `color` has `light`/`dark` modes (no orphan "Mode 1"); semantic variables are aliases pointing into `primitives-color`; primitive swatches match the studio.

- [ ] **Step 4: Verify update-in-place path**

Bind a frame's fill to a `color` variable. Re-import a bundle generated from a *different* `theme.config.ts` (change the brand hue, re-run `build:theme`). Expected: preview shows mostly `updated`, `0`/few created; after Apply the bound frame's color changes **without** re-binding (variable IDs preserved).

- [ ] **Step 5: Verify the guardrails**

- Upload non-JSON / a random JSON object → clear error, nothing written.
- Confirm the preview lists skipped non-color tokens (e.g. `color-state-hover-intensity`) and any unmatched-token warnings.
- Cancel from preview → nothing written.

- [ ] **Step 6: Write `README.md`**

```markdown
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
```

- [ ] **Step 7: Final full verification**

Run: `npm run test && npm run lint && npm run build`
Expected: all tests pass, lint clean, `dist/` built.

- [ ] **Step 8: Commit**

```bash
git add README.md
git commit -m "docs: add README and manual verification checklist"
```

---

## Self-Review

**Spec coverage:**
- Update-in-place, preserve IDs, never prune → Task 6 (`update` keeps `existingVariableId`), Task 7 (reuses existing variable). ✓
- Input: file upload + paste, both shapes → Task 5 (`coerceToBundle`), Task 9 (dropzone + textarea). ✓
- Color only, extensible → Task 6 skips non-color; converter/importer folders mirror exporter. ✓
- Summary + confirm preview → Task 8 (`PLAN_READY` summary), Task 9 (preview phase + Apply). ✓
- Name-based matching via verbatim `normalizeName` → Task 2. ✓
- Two-pass create-then-wire for cross-collection aliases → Task 7. ✓
- OKLCH→sRGB with culori, sRGB passthrough, gamut clip by design → Task 4. ✓
- Mode handling (rename default, add rest, no orphan) → Task 7 (`ensureModes`). ✓
- Plan cached in sandbox between preview and apply → Task 8. ✓
- Edge cases (invalid JSON, manifest/file mismatch, unresolvable alias, unmatched=create, type conflict, partial-failure isolation) → Tasks 5/6/7 with tests in 5/6. ✓
- Pure core Figma-API-free (enables MCP path) → Tasks 2,4,5,6 import no `figma.*`; only Task 7 + plugin.ts do. ✓
- Vitest for pure logic, manual for sandbox → Tasks 2,4,5,6 tests; Task 10 manual. ✓
- `networkAccess: none` → Task 1 manifest. ✓

**Placeholder scan:** No TBDs; every code step shows complete code; every test step shows assertions; every run step states expected output.

**Type consistency:** `normalizeName`, `convertColorValue`, `oklchToRgba`, `parseBundle`, `coerceToBundle`, `resolveManifest`, `buildPlan`, `readSnapshot`, `planImport`, `applyPlan`, and the `MessageType`/`Plan`/`PlanEntry`/`ExistingSnapshot`/`ParsedBundle`/`ParsedToken` shapes are used identically across the tasks that define and consume them.
