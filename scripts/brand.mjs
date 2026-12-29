/**
 * Gives the pinned web frontend Threadwall's own name and four-card icon before distribution.
 * Runs on the maintainer's build with Node and Chrome. Service names, protocols and licences stay intact.
 */
import assert from "node:assert/strict";
import { readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const read = path => readFileSync(path, "utf8");
const notice = "Use the board as your home screen. Threadwall is unofficial and is not affiliated with, endorsed by or maintained by T3 Tools, Inc.";

// Outlined cards from the sidebar icon. The path also works in the host's monochrome SVGs.
const cards = [[1.5, 2.5, 3, 5], [1.5, 9.5, 3, 4], [6.5, 2.5, 3, 11], [11.5, 2.5, 3, 7]];
function card([x, y, width, height]) {
  const right = x + width, bottom = y + height;
  return `M${x+1} ${y-.5}H${right-1}q1.5 0 1.5 1.5V${bottom-1}q0 1.5 -1.5 1.5H${x+1}q-1.5 0 -1.5 -1.5V${y+1}q0 -1.5 1.5 -1.5Z`
    + `M${x+1} ${y+.5}q-.5 0 -.5 .5V${bottom-1}q0 .5 .5 .5H${right-1}q.5 0 .5 -.5V${y+1}q0 -.5 -.5 -.5Z`;
}
const mark = cards.map(card).join("");

async function icons(folder, chromium) {
  const { dark } = JSON.parse(read(new URL("../themes/source/spaceship.json", import.meta.url)));
  const browser = await chromium.launch({ channel: "chrome", headless: true });
  try {
    const page = await browser.newPage();
    for (const [size, name] of [[16, "favicon-16x16"], [32, "favicon-32x32"], [48, "favicon"],
      [180, "apple-touch-icon"], [192, "icon-192x192"], [512, "icon-512x512"]]) {
      const data = await page.evaluate(({ size, mark, dark }) => {
        const surface = document.createElement("canvas");
        surface.width = surface.height = size;
        const c = surface.getContext("2d");
        c.scale(size / 20, size / 20);
        c.fillStyle = dark.base;
        c.beginPath();
        c.roundRect(0, 0, 20, 4.5);
        c.fill();
        c.translate(2, 2);
        c.fillStyle = dark.ink;
        c.fill(new Path2D(mark));
        return surface.toDataURL().split(",")[1];
      }, { size, mark, dark });
      const bytes = Buffer.from(data, "base64");
      if (size === 48) {
        const header = Buffer.from([0,0,1,0,1,0,48,48,0,0,1,0,32,0,0,0,0,0,22,0,0,0]);
        header.writeUInt32LE(bytes.length, 14);
        writeFileSync(join(folder, "favicon.ico"), Buffer.concat([header, bytes]));
      } else writeFileSync(join(folder, name + ".png"), bytes);
    }
  } finally {
    await browser.close();
  }
}

function once(text, pattern, value) {
  const count = typeof pattern === "string" ? text.split(pattern).length - 1 : text.match(pattern)?.length;
  assert.equal(count, 1, "Review the upstream branding change at " + pattern);
  return text.replace(pattern, typeof value === "function" ? value : () => value);
}

// The same translated label may be inline or exported by variable name. Keep references
// to the real desktop app, mobile apps, CLI, permissions, accounts and servers factual.
const labels = ["18600b36873c0a35", "edf393ff951b533a", "29d6df5bced2c82b",
  "55bc2646699f71dc", "e1b3ecf86793b1be", "dd3a8796f47ecdb8", "db949852ac5b4c41"];
const productName = match => match.replace(/T3[ -]Code/g, "Threadwall");
function translate(text) {
  for (const key of labels) {
    const entry = new RegExp('"?'+key+'"?:(\\[[^}]+?\\]\\]?(?=,["a-f0-9])|`[^`]*`|[A-Za-z_$][\\w$]*)');
    const value = text.match(entry)?.[1];
    if (!value) continue;
    if (value.startsWith("`") || value.startsWith("[")) {
      text = text.replace(entry, productName);
    } else {
      const ref = value.replaceAll("$", "\\$");
      text = text.replace(new RegExp("([, ]"+ref+"=)`[^`]*`"), productName);
    }
  }
  return text;
}

export async function brand(folder, chromium) {
  const assets = join(folder, "assets");
  const list = readdirSync(assets);
  const replace = (file, transform) => {
    const path = join(folder, file);
    const text = read(path);
    const changed = transform(text);
    if (text !== changed) writeFileSync(path, changed);
  };
  const unique = re => {
    const matches = list.filter(file => re.test(file));
    assert.equal(matches.length, 1, "Review asset " + re);
    return matches[0];
  };
  // The version displayed by a native window belongs to the host. Title only our own page.
  replace("index.html", html => once(html, /<script>\s*\/\/ Desktop's preload[^]*?<title>[^<]+<\/title>/g,
    "<title>Threadwall</title>").replaceAll("T3 Code", "Threadwall"));
  replace("manifest.webmanifest", text => text.replaceAll("T3 Code", "Threadwall"));
  replace("epub-preview.html", html => html.replace(/<title>.*?<\/title>/, "<title>Threadwall</title>"));
  const image = unique(/^t3-black-web-apple-touch-180-.*\.png$/);
  replace("assets/" + unique(/^T3AppIcon-.*\.js$/), text => once(text, "/assets/" + image, "/apple-touch-icon.png"));
  rmSync(join(assets, image));
  // These describe upstream hosting, mobile associations and build inputs, not desktop files.
  for (const dir of [".well-known", ".vite"]) rmSync(join(folder, dir), { recursive: true, force: true });
  let catalogues = 0;
  for (const file of list.filter(name => name.endsWith(".js"))) {
    replace("assets/" + file, text => {
      if (text.includes("18600b36873c0a35") && !file.startsWith("main-")) {
        catalogues++;
        text = translate(text);
      }
      if (file.startsWith("main-")) {
        text = once(text, /M33\.4509 93V47\.56H[^`]+/g, mark);
        text = once(text, "15.5309 37 94.3941 56.96", "0 0 16 16");
        text = once(text, "x:15.5309,y:37,width:94.3941,height:56.96", "x:0,y:0,width:16,height:16");
        text = once(text, '"aria-label":`T3 Code`', '"aria-label":`Threadwall`');
        text = once(text, '"aria-label":`T3`', '"aria-hidden":!0');
        text = text.replaceAll("children:`Code`", "children:`Threadwall`")
          .replace('id:`default`,label:`T3 Code`', 'id:`default`,label:`Threadwall`');
        // Do not solicit stars for a different project or redirect its GitHub API operations.
        text = once(text, /t3code:github-star-prompt:dismissed`,[^;]{1,80}?=>[\w$]+>[\w$]+,/g,
          match => match.replace(/=>[\w$]+>[\w$]+,/, "=>!1,"));
      }
      if (file.startsWith("wrapped-")) {
        text = once(text, "x:15.5309,y:37,w:94.3941,h:56", "x:0,y:0,w:16,h:16");
      }
      if (text.includes("window.desktopBridge?.getAppBranding()")) {
        // Retain the desktop's actual release channel and every native bridge operation.
        text = once(text, /[\w$]+\?\.baseName\?\?`T3 Code`/g, "`Threadwall`");
        text = once(text, /[\w$]+\?\.displayName\?\?(?=[\w$]+\(\{baseName:)/g, "");
      }
      if (file.startsWith("SettingsPanels-")) {
        text = once(text, "Use the Threadwall board as the home screen. Off restores T3’s own home. Saved on this device.", notice);
      }
      if (text.includes("T3 Code failed to start")) {
        text = text.replace("https://github.com/pingdotgg/t3code/issues/new", "https://github.com/carlosrudriguez/threadwall/issues/new");
      }
      return text.replaceAll(/T3 Code (home|Wrapped|failed to start)/g, "Threadwall $1")
        .replaceAll(/(Welcome to|Your year in|Enjoying) T3 Code/g, "$1 Threadwall")
        .replaceAll("It really helps T3 Code grow.", "It really helps Threadwall grow.");
    });
  }
  assert.equal(catalogues, 11, "Check translated product labels");
  await icons(folder, chromium);
}
