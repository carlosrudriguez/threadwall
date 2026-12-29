/**
 * Maintainers only. Compile the source and prepare a branded frontend in a disposable checkout.
 * This development command needs Git, Node, npm and Chrome. It is never part of the installer.
 * With --verify, the overlay may add nothing to what the release's own type checker and React Compiler report.
 */
import { execFileSync, spawnSync } from "node:child_process";
import { copyFileSync, cpSync, existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { resolve, join } from "node:path";
import { brand } from "./brand.mjs";
import { integrate, patchedFiles } from "./integrate.mjs";
import { recordBuild, revision, sourceDigest, verify } from "./verify.mjs";

const version = "0.1.18";
const source = sourceDigest();
const project = resolve(import.meta.dirname, "..");
const output = join(project, "dist");
const check = process.argv.includes("--verify");
// Load the extra browser suites only for a full development check.
const suites = check && await Promise.all(["build-harness", "production", "browser"].map(name => import(`../tests/${name}.mjs`)));
if (existsSync(output)) throw new Error("Move the previous dist folder aside before rebuilding.");
const tmp = mkdtempSync(join(tmpdir(), "threadwall-"));
const root = join(tmp, "upstream");
const web = join(root, "apps/web");
const toolchain = join(tmp, "toolchain");
const env = { ...process.env, TMPDIR: tmp, APP_VERSION: version };
for (const key of Object.keys(env)) {
  if (/^(VITE_|T3CODE_|EXPO_PUBLIC_|VERCEL_|GITHUB_REPOSITORY$)/.test(key)) delete env[key];
}
// pnpm would otherwise leave hundreds of megabytes in the user's own cache.
env.XDG_CACHE_HOME = join(tmp, "xdg-cache");
env.XDG_STATE_HOME = join(tmp, "xdg-state");
env.T3CODE_WEB_SOURCEMAP = "0";
env.VITE_RELEASE_CHANNEL = "beta";
const run = (cwd, command, args) => execFileSync(command, args, { cwd, env, stdio: "inherit" });
/** Every type error in T3's web app, and every component of `files` that the React Compiler leaves alone. */
function problems(files) {
  const checked = spawnSync(join(root, "node_modules/.bin/effect-tsgo"), ["tsc", "-p", "apps/web", "--noEmit"],
    { cwd: root, env, encoding: "utf8", maxBuffer: 2 ** 26 });
  const errors = (checked.stdout ?? "").split("\n").filter(line => /error TS\d+:/.test(line));
  if (checked.error || checked.signal || (checked.status !== 0 && !errors.length)) {
    throw new Error("The type checker did not run: " + (checked.error ?? checked.stdout + checked.stderr));
  }
  const { transformSync } = createRequire(join(web, "package.json"))("oxc-transform-react");
  const skipped = files.filter(file => /\.tsx?$/.test(file)).flatMap(file => {
    const result = transformSync(file, readFileSync(join(root, file), "utf8"),
      { reactCompiler: { reportCompilationOutcomes: true } });
    return result.compilationOutcomes.filter(outcome => outcome.kind === "bailout")
      .map(({ start, end, ...outcome }) => file + ": React Compiler skipped " + JSON.stringify(outcome));
  });
  return [...errors, ...skipped];
}
try {
  run(project, "git", ["clone", "--depth", "1", "--branch", "v" + version, "--single-branch",
    "https://github.com/pingdotgg/t3code.git", root]);
  const head = execFileSync("git", ["rev-parse", "HEAD"], { cwd: root, encoding: "utf8" }).trim();
  if (head !== revision) throw new Error("Upstream commit mismatch");
  run(tmp, "npm", ["install", "--prefix", toolchain, "--cache", join(tmp, "cache"),
    "--no-audit", "--no-fund", "node@26.15.1", "pnpm@12.26.0"]);
  env.PATH = join(toolchain, "node_modules/.bin") + ":" + env.PATH;
  run(root, "pnpm", ["--store-dir", join(tmp, "store"), "--filter", "@t3tools/web...",
    "--filter", "@t3tools/monorepo", "install", "--frozen-lockfile", "--ignore-scripts"]);
  // The release has type errors of its own, so only what the overlay adds can fail a build.
  const known = check ? new Set(problems(patchedFiles)) : null;
  cpSync(join(project, "src"), join(web, "src/threadwall"), { recursive: true });
  integrate(root);
  run(web, "pnpm", ["run", "build"]);
  const built = join(web, "dist");
  copyFileSync(join(root, "LICENSE"), join(built, "T3-LICENSE.txt"));
  const { chromium } = createRequire(join(web, "package.json"))("playwright");
  await brand(built, chromium);
  if (check) {
    const tests = readdirSync(join(project, "tests")).filter(name => name.endsWith(".test.mjs"));
    run(project, "node", ["--test", ...tests.map(name => "tests/" + name)]);
    const overlay = readdirSync(join(web, "src/threadwall")).map(name => "apps/web/src/threadwall/" + name);
    const added = problems([...patchedFiles, ...overlay]).filter(problem => !known.has(problem));
    if (added.length) throw new Error("The overlay adds problems to T3:\n" + added.join("\n"));
    console.log(`Types and React Compiler match the release, which has ${known.size} problems of its own.`);
    Object.assign(process.env, env);
    for (const key of Object.keys(process.env)) {
      if (!(key in env)) delete process.env[key];
    }
    const [{ buildHarness }, { productionTest }, { browserTest }] = suites;
    await productionTest(root, built);
    buildHarness(root);
    await browserTest(root);
  }
  recordBuild(built, check, source);
  cpSync(built, output, { recursive: true, force: false, errorOnExist: true });
  verify(output, check);
} finally {
  rmSync(tmp, { recursive: true, force: true });
}
