/**
 * Checks the finished themes against their source and checks both colour variants.
 * Runs in Node's test runner without reading or changing the desktop profile.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { buildTheme, themeFile, themeIds } from "../scripts/build-themes.mjs";

for (const id of themeIds) {
  test(id + " is built from its source and resolves every colour", () => {
    const text = readFileSync(themeFile(id), "utf8");
    assert.equal(text, buildTheme(id), "Run npm run themes");
    const { version, css, colors, variants } = JSON.parse(text);
    assert.equal(version, 1);
    const [light, dark, ...rules] = css.split("\n");
    assert.match(light, /^:root:not\(\.dark\)/);
    assert.match(dark, /^:root\.dark/);
    assert.deepEqual(Object.keys(colors).sort(), Object.keys(variants.light).sort());
    assert.doesNotMatch(css, /undefined|NaN|\/\*@/);
    for (const palette of [light, dark]) {
      const sheet = [palette, ...rules].join("\n");
      const defined = new Set(Array.from(sheet.matchAll(/(--wall-[\w-]+)\s*:/g), match => match[1]));
      // Only references without a CSS fallback need a declaration.
      for (const [, token] of sheet.matchAll(/var\(\s*(--wall-[\w-]+)\s*\)/g)) assert.ok(defined.has(token), "Missing " + token);
    }
  });
}
