/**
 * Validate the production frontend, dependencies and release metadata.
 * Use Node's filesystem and SHA-256 to bind staging to the tested source and output.
 */
import { existsSync, readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { dirname, join, relative, resolve, sep } from "node:path";
import { createHash } from "node:crypto";
import assert from "node:assert/strict";

export const revision = "54edf6af83e72fefa86c2977afdd762b9075101c";
const project = resolve(import.meta.dirname, "..");
const receipt = "threadwall-build.json";
const hash = data => createHash("sha256").update(data).digest("hex");

export function sourceDigest() {
  const inputs = ["package.json", "themes/source/spaceship.json"];
  for (const dir of ["src", "tests", "scripts"]) {
    for (const path of readdirSync(join(project, dir), { recursive: true })) {
      if (/\.(?:tsx?|mjs|css)$/.test(path)) inputs.push(join(dir, path));
    }
  }
  return hash(JSON.stringify(inputs.sort().map(name => [name, hash(readFileSync(join(project, name)))])));
}

function inventory(base) {
  const files = {};
  for (const item of readdirSync(base, { recursive: true, withFileTypes: true })) {
    const path = join(item.parentPath, item.name);
    const name = relative(base, path);
    assert.ok(item.isDirectory() || item.isFile(), "Unexpected file type " + name);
    if (item.isDirectory() || name === receipt) continue;
    assert.ok(!name.endsWith(".map"), "Unexpected source map " + name);
    const bytes = readFileSync(path);
    files[name] = hash(bytes);
    if (!/\.(js|html)$/.test(name)) continue;
    const code = bytes.toString("utf8");
    assert.ok(!/threadwall-harness|fixtureShells|fixtureProjects/.test(code), "Fixture code in " + name);
    if (name.endsWith(".js")) {
      // Rolldown uses backticks for dynamic imports and quotes for static ones.
      for (const [, ref] of code.matchAll(/\b(?:from\s*|import\s*(?:\(\s*)?)["'`](\.\.?\/[^"'`\s$]+\.js)["'`]/g)) {
        const target = resolve(dirname(path), ref);
        assert.ok(target.startsWith(base + sep) && existsSync(target), name + " requires " + ref);
      }
    }
  }
  return files;
}

function inspect(folder) {
  const base = resolve(folder);
  const read = name => readFileSync(join(base, name), "utf8");
  const files = inventory(base);
  const scripts = Object.keys(files).filter(name => name.endsWith(".js"));
  for (const key of ["threadwall.view.v1", "threadwall.enabled.v1"]) {
    assert.ok(scripts.some(name => read(name).includes(key)), "Missing Threadwall home " + key);
  }
  for (const name of ["index.html", "epub-preview.html"]) {
    const html = read(name);
    for (const [, ref] of html.matchAll(/(?:src|href)="(\/[^"]+)"/g)) {
      const file = resolve(base, "." + ref.split(/[?#]/)[0]);
      assert.ok(file.startsWith(base + sep) && existsSync(file), "Missing asset " + ref);
    }
    assert.doesNotMatch(html, /https?:\/\/(localhost|127\.0\.0\.1):\d/);
  }
  assert.ok(statSync(join(base, "third-party-licenses.json")).size > 0);
  assert.ok(read("T3-LICENSE.txt").includes("T3 Tools"));
  const { version } = JSON.parse(readFileSync(join(project, "package.json"), "utf8"));
  return { version, revision, source: sourceDigest(), files };
}

export function recordBuild(folder, verified, source) {
  const result = { ...inspect(folder), verified };
  assert.equal(result.source, source, "Source changed during build");
  writeFileSync(join(folder, receipt), JSON.stringify(result, null, 2) + "\n", { flag: "wx" });
}

/** Checks a build against its receipt, and by default that it passed the browser tests. */
export function verify(folder, requireTests = true) {
  const current = inspect(folder);
  const saved = JSON.parse(readFileSync(join(folder, receipt), "utf8"));
  if (requireTests) assert.ok(saved.verified, "This build has not passed the browser tests");
  for (const key of ["version", "revision", "source"]) {
    assert.equal(saved[key], current[key], "Build metadata mismatch for " + key);
  }
  assert.equal(Object.keys(saved.files).length, Object.keys(current.files).length, "File count changed");
  for (const [name, digest] of Object.entries(current.files)) {
    assert.equal(saved.files[name], digest, "Changed build file " + name);
  }
  console.log("Verified Threadwall " + current.version + " with " + Object.keys(current.files).length + " files");
}
