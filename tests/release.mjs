/**
 * Opens each shipping ZIP in a private directory, checking its manifest and actual installed files.
 * Uses unzip, the system shell and optionally the existing offline browser harness. No live profile is used.
 */
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, join, resolve } from "node:path";
import { themeFile, themeIds } from "../scripts/build-themes.mjs";
import { openApp, origin } from "./build-harness.mjs";
import { productionTest } from "./production.mjs";

const project = resolve(import.meta.dirname, "..");
const read = f => readFileSync(f, "utf8");
const { version } = JSON.parse(read(join(project, "package.json")));
const hash = f => createHash("sha256").update(readFileSync(f)).digest("hex");

async function importThemes(root, dist, files) {
  const { browser, page, errors } = await openApp(root, dist);
  try {
    await page.goto(origin + "/settings/appearance");
    await page.getByRole("button", { name: "Add theme", exact: true }).click();
    const [picker] = await Promise.all([
      page.waitForEvent("filechooser"), page.getByText("Choose files", { exact: true }).click(),
    ]);
    assert.ok(picker.isMultiple());
    await picker.setFiles(files);
    await page.getByText("3 themes added", { exact: true }).waitFor();
    for (const file of files) {
      const { name, colors, variants } = JSON.parse(read(file));
      const option = page.getByRole("button", { name: "Use " + name + " theme", exact: true });
      await option.click();
      for (const mode of ["dark", "light"]) {
        await page.emulateMedia({ colorScheme: mode });
        const { canvas } = mode === "dark" ? colors : variants.light;
        const rgb = "rgb(" + canvas.slice(1).match(/../g).map(channel => parseInt(channel, 16)).join(", ") + ")";
        await page.waitForFunction(([id, dark, background]) => {
          const root = document.documentElement;
          return root.dataset.themeId === id && root.classList.contains("dark") === dark
            && getComputedStyle(document.querySelector(".kb-backdrop")).backgroundColor === background;
        }, [basename(file, ".json"), mode === "dark", rgb]);
      }
    }
    assert.deepEqual(errors, []);
    console.log("All three installed JSON files imported together and each was selectable.");
  } finally {
    await browser.close();
  }
}

async function check(os, extension, root) {
  const name = "Threadwall-" + version + "-" + os;
  const archive = join(project, "release", name + ".zip");
  if (os === "macOS" && process.platform === "darwin") {
    execFileSync("/usr/bin/ditto", ["-x", "-k", archive, root]);
  } else execFileSync("unzip", ["-q", archive, "-d", root]);
  const folder = join(root, name);
  const launcher = "Install Threadwall." + extension;
  const path = join(folder, launcher);
  const files = join(folder, "Files");
  assert.deepEqual(readdirSync(folder).sort(), ["Files", launcher, "Read me.txt"]);
  assert.deepEqual(readdirSync(files).sort(), ["Frontend", "SHA256SUMS", "Themes"]);
  const inventory = read(join(files, "SHA256SUMS"));
  const actual = readdirSync(files, { recursive: true }).filter(f => statSync(join(files, f)).isFile()).sort();
  assert.ok(!actual.some(f => /(^|\/)(\.|AGENTS\.md|package\.json|threadwall-build\.json|tests\/|scripts\/)/.test(f)));
  const expected = ["SHA256SUMS"];
  for (const entry of inventory.trimEnd().split("\n")) {
    const [digest, file] = entry.split("  ");
    assert.equal(hash(join(files, file)), digest, file);
    expected.push(file);
  }
  assert.deepEqual(actual, expected.sort());
  for (const id of themeIds) assert.equal(hash(join(files, "Themes", id + ".json")), hash(themeFile(id)));
  assert.doesNotMatch(read(path) + read(join(folder, "Read me.txt")), /@[A-Z]+@|\/Users\/|\/private\/tmp\/|npm run setup/);
  if (os === "Windows") {
    const cmd = read(path);
    assert.ok(cmd.includes("\r\n") && !/(?<!\r)\n/.test(cmd));
    assert.ok(cmd.includes(version) && cmd.includes("Get-FileHash"));
    console.log("Windows ZIP verified, launcher checked statically only.");
    return inventory;
  }
  assert.ok(statSync(path).mode & 0o111);
  const home = join(root, os + " user's home");
  const themes = join(home, ".t3", "userdata", "themes");
  const target = join(home, os === "macOS" ? "Library/Application Support" : ".local/share", "Threadwall", version);
  mkdirSync(themes, { recursive: true });
  writeFileSync(join(themes, "other.json"), "other");
  const env = { HOME: home, PATH: "/usr/bin:/bin:/sbin" };
  for (let attempt = 0; attempt < 2; attempt++) {
    const log = execFileSync(path, { env, cwd: home, encoding: "utf8", timeout: 90000 });
    assert.ok(log.includes(target) && log.includes("Trust and Use"));
    execFileSync("diff", ["-qr", join(files, "Frontend"), target]);
    assert.deepEqual(readdirSync(join(target, "..")), [version]);
    assert.equal(read(join(themes, "other.json")), "other");
    assert.equal(readdirSync(themes).length, 4);
    for (const id of themeIds) assert.equal(hash(join(themes, id + ".json")), hash(themeFile(id)));
  }
  console.log(os + " ZIP verified. Fresh and repeat file copies passed on " + process.platform + ".");
  if (os === "macOS" && process.argv.includes("--browser")) {
    await productionTest(project, target);
    await importThemes(project, target, themeIds.map(id => join(themes, id + ".json")));
  }
  return inventory;
}

const root = mkdtempSync(join(tmpdir(), "threadwall release QA "));
try {
  const expected = await check("macOS", "command", root);
  assert.equal(await check("Linux", "sh", root), expected);
  assert.equal(await check("Windows", "cmd", root), expected);
  console.log("All three payloads are identical.");
} finally {
  rmSync(root, { recursive: true, force: true });
  assert.ok(!existsSync(root));
}
