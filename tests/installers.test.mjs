/**
 * Exercises the two POSIX installer modes in private home directories with small fixtures.
 * Uses only Node and system commands. Windows launcher checks here are static.
 */
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { themeIds } from "../scripts/build-themes.mjs";

const { version } = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8"));
const template = name => readFileSync(new URL("../scripts/" + name, import.meta.url), "utf8");
const forbidden = /\b(curl|wget|node|npm|npx|pnpm|git|sudo|Invoke-WebRequest|Start-Process|Set-ExecutionPolicy|Invoke-Expression)\b|desktop-settings\.json|customFrontend/i;
const names = themeIds.map(id => id + ".json");
const text = path => readFileSync(path, "utf8");
const made = dir => { mkdirSync(dir, { recursive: true }); return dir; };

function fixture(t, platform) {
  const root = mkdtempSync(join(tmpdir(), "threadwall QA & test-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const home = made(join(root, "home user's folder"));
  const mac = platform === "macOS";
  const env = { HOME: home, PATH: "/usr/bin:/bin:/sbin" };
  if (!mac) Object.assign(env, { T3CODE_HOME: join(home, "T3 data"), XDG_DATA_HOME: join(home, "local") });
  const target = join(mac ? join(home, "Library/Application Support") : env.XDG_DATA_HOME, "Threadwall", version);
  const data = join(env.T3CODE_HOME ?? join(home, ".t3"), "userdata");
  const themes = join(data, "themes");
  const source = made(join(root, "Files/Frontend"));
  made(join(source, "assets"));
  const archiveThemes = made(join(root, "Files/Themes"));
  writeFileSync(join(source, "index.html"), "board");
  writeFileSync(join(source, "assets/app.js"), "chunk");
  for (const name of names) writeFileSync(join(archiveThemes, name), name);
  const files = ["Frontend/index.html", "Frontend/assets/app.js", ...names.map(n => "Themes/" + n)];
  const hashes = files.map(file => createHash("sha256").update(text(join(root, "Files", file))).digest("hex") + "  " + file);
  writeFileSync(join(root, "Files/SHA256SUMS"), hashes.join("\n") + "\n");
  const path = join(root, mac ? "Install Threadwall.command" : "Install Threadwall.sh");
  const script = template("install.sh").replaceAll("@PLATFORM@", platform).replaceAll("@VERSION@", version);
  assert.doesNotMatch(script, forbidden);
  writeFileSync(path, script, { mode: 0o755 });
  const run = (ok = true) => {
    const result = spawnSync(!mac && existsSync("/bin/dash") ? "/bin/dash" : "/bin/sh", [path],
      { cwd: home, env, encoding: "utf8", timeout: 15000 });
    assert.ifError(result.error);
    assert.equal(result.status, ok ? 0 : 1, result.stdout + result.stderr);
    return result.stdout + result.stderr;
  };
  return { run, home, data, themes, target, source };
}

for (const os of ["macOS", "Linux"]) {
  test(os + " copies only the frontend and three themes, preserving edits and settings", t => {
    const { run, home, data, themes, target } = fixture(t, os);
    assert.match(run(false), /Open T3 Code/);
    assert.deepEqual(readdirSync(home), []);
    made(themes);
    const settings = join(data, "desktop-settings.json");
    writeFileSync(settings, "unchanged");
    writeFileSync(join(themes, "mine.json"), "keep");
    assert.ok(run().includes(target));
    assert.equal(text(join(target, "assets/app.js")), "chunk");
    assert.equal(text(join(target, "index.html")), "board");
    assert.deepEqual(readdirSync(themes).sort(), ["mine.json", ...names].sort());
    for (const name of names) assert.equal(text(join(themes, name)), name);
    const myTheme = join(themes, names[0]);
    writeFileSync(myTheme, "my changes");
    assert.match(run(), /Existing theme files were kept/);
    assert.equal(text(myTheme), "my changes");
    assert.equal(text(join(themes, "mine.json")), "keep");
    assert.equal(text(settings), "unchanged");
    writeFileSync(join(target, "index.html"), "my own frontend");
    assert.match(run(false), /different frontend/);
    assert.equal(text(join(target, "index.html")), "my own frontend");
    assert.deepEqual(readdirSync(join(target, "..")), [version]);
  });
  test(os + " refuses incomplete files and redirected destinations", t => {
    const { run, home, data, themes, target, source } = fixture(t, os);
    made(data);
    const chunk = join(source, "assets/app.js");
    rmSync(chunk);
    assert.match(run(false), /Incomplete download/);
    assert.ok(!existsSync(target) && !existsSync(themes));
    writeFileSync(chunk, "altered");
    assert.match(run(false), /Incomplete download/);
    writeFileSync(chunk, "chunk");
    const extra = join(source, "assets/extra.js");
    writeFileSync(extra, "unexpected");
    assert.match(run(false), /Incomplete download/);
    rmSync(extra);
    symlinkSync(home, themes, "dir");
    assert.match(run(false), /symbolic link/);
    assert.ok(!existsSync(target) && !existsSync(join(home, names[0])));
  });
}

test("Windows installer uses system tools, literal paths and no policy changes", () => {
  const cmd = template("install.cmd");
  assert.doesNotMatch(cmd, forbidden);
  assert.match(cmd, /DisableDelayedExpansion/);
  assert.match(cmd, /Get-FileHash -LiteralPath/);
  assert.match(cmd, /Directory\]::Move/);
  assert.ok(Buffer.byteLength(cmd) < 8191);
  for (const name of names) assert.ok(cmd.includes(name));
  assert.match(cmd, /\$env:LOCALAPPDATA/);
  assert.match(cmd, /\$env:T3CODE_HOME/);
});
