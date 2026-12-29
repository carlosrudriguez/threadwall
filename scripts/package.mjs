/**
 * Packages the tested web files and finished themes for each desktop platform.
 * Only maintainers run this script. Node and zip stay out of the downloads.
 */
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { chmodSync, copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync,
  renameSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import assert from "node:assert/strict";
import { buildTheme, themeIds, themeFile } from "./build-themes.mjs";
import { verify } from "./verify.mjs";

const project = resolve(import.meta.dirname, "..");
const dist = join(project, "dist");
const output = join(project, "release");
const read = file => readFileSync(file, "utf8");
const { version } = JSON.parse(read(join(project, "package.json")));
const platforms = { macOS: "command", Windows: "cmd", Linux: "sh" };

function payload(folder) {
  verify(dist);
  const { files } = JSON.parse(read(join(dist, "threadwall-build.json")));
  const manifest = [];
  const seen = new Set();
  function add(source, name) {
    assert.match(name, /^[a-zA-Z0-9_./-]+$/);
    assert.ok(!name.split("/").includes("..") && !seen.has(name.toLowerCase()), name);
    seen.add(name.toLowerCase());
    const path = join(folder, name);
    mkdirSync(dirname(path), { recursive: true });
    copyFileSync(source, path);
    chmodSync(path, 0o644);
    manifest.push(createHash("sha256").update(readFileSync(path)).digest("hex") + "  " + name);
  }
  assert.equal(JSON.parse(read(join(dist, "manifest.webmanifest"))).name, "Threadwall");
  assert.match(read(join(dist, "index.html")), /<title>Threadwall<\/title>/);
  let notice = false;
  for (const name of Object.keys(files).sort()) {
    assert.ok(!name.startsWith(".") && !name.includes("t3-black-web") && !name.endsWith(".map"), name);
    if (name.endsWith(".js")) {
      const code = read(join(dist, name));
      assert.doesNotMatch(code, /M33\.4509 93V47\.56H|t3-black-web|T3 Code home|T3-Code-Startseite|Welcome to T3 Code/);
      if (code.includes("Threadwall is unofficial")) notice = true;
    }
    add(join(dist, name), "Frontend/" + name);
  }
  assert.ok(notice, "Missing unofficial-project notice");
  add(join(project, "LICENSE"), "Frontend/Threadwall-LICENSE.txt");
  add(join(project, "THIRD-PARTY-NOTICE.txt"), "Frontend/THIRD-PARTY-NOTICE.txt");
  for (const id of themeIds) {
    assert.equal(read(themeFile(id)), buildTheme(id), "Regenerate themes before packaging");
    add(themeFile(id), "Themes/" + id + ".json");
  }
  writeFileSync(join(folder, "SHA256SUMS"), manifest.join("\n") + "\n");
}

function pack(work, platform, extension) {
  const name = "Threadwall-" + version + "-" + platform;
  const folder = join(work, name);
  const windows = platform === "Windows";
  const source = join(project, "scripts", windows ? "install.cmd" : "install.sh");
  const launcher = "Install Threadwall." + extension;
  const destination = { macOS: "~/Library/Application Support/Threadwall/",
    Windows: "%LOCALAPPDATA%\\Threadwall\\", Linux: "~/.local/share/Threadwall/" }[platform] + version;
  const render = file => read(file).replaceAll("@VERSION@", version).replaceAll("@PLATFORM@", platform)
    .replaceAll("@LAUNCHER@", launcher).replaceAll("@DESTINATION@", destination).replace(/\r?\n/g, windows ? "\r\n" : "\n");
  mkdirSync(folder);
  renameSync(join(work, "Files"), join(folder, "Files"));
  writeFileSync(join(folder, launcher), render(source), { mode: 0o755 });
  writeFileSync(join(folder, "Read me.txt"), render(join(project, "scripts", "readme.txt")));
  const zip = join(output, name + ".zip");
  assert.ok(!existsSync(zip), "Move the previous archive before packaging: " + zip);
  execFileSync("zip", ["-q", "-X", "-r", zip, name], { cwd: work });
  execFileSync("unzip", ["-tq", zip]);
  renameSync(join(folder, "Files"), join(work, "Files"));
  console.log(createHash("sha256").update(readFileSync(zip)).digest("hex"), name + ".zip");
}

assert.match(version, /^\d+\.\d+\.\d+$/);
mkdirSync(output, { recursive: true });
const work = mkdtempSync(join(tmpdir(), "threadwall-package-"));
try {
  payload(join(work, "Files"));
  for (const [platform, extension] of Object.entries(platforms)) pack(work, platform, extension);
} finally {
  rmSync(work, { recursive: true, force: true });
}
