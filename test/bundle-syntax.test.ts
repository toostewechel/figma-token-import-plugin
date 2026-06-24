import { describe, it, expect, beforeAll } from "vitest";
import { execSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import * as acorn from "acorn";

// Regression guard for the "Syntax error on line 1: Unexpected token ..." crash.
//
// The Figma plugin sandbox parses its code at ~ES2017 and rejects newer syntax
// (e.g. ES2018 object spread). ts-loader transpiles only our own .ts and skips
// node_modules, and terser minifies without down-levelling syntax — so an
// untranspiled dependency (culori uses object spread) leaked ES2018 into the
// sandbox bundle and crashed the plugin on load. webpack now runs node_modules
// JS through esbuild-loader at target es2015; this test fails if that ever
// regresses or a new dependency reintroduces too-new syntax in dist/plugin.js.

const ROOT = resolve(__dirname, "..");
const PLUGIN_BUNDLE = resolve(ROOT, "dist/plugin.js");

describe("sandbox bundle syntax level", () => {
  beforeAll(() => {
    // Build the real production bundle so we assert on what actually ships.
    execSync("npm run build", { cwd: ROOT, stdio: "ignore" });
  }, 180_000);

  it("dist/plugin.js parses as ES2015 (Figma sandbox compatible)", () => {
    const code = readFileSync(PLUGIN_BUNDLE, "utf8");
    expect(() => acorn.parse(code, { ecmaVersion: 2015, sourceType: "script" })).not.toThrow();
  });
});
