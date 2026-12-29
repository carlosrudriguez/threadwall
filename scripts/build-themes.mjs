/**
 * Builds the optional Threadwall themes from themes/source: one shared core.css and a palette for each theme.
 * Only Node built-ins are needed. Writes the finished files that people install or import into T3 Code.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

export const themeIds = ["threadwall-spaceship", "threadwall-terminal", "threadwall-earth"];
export const themeFile = id => fileURLToPath(new URL("../themes/" + id + ".json", import.meta.url));

const source = name => readFileSync(new URL("../themes/source/" + name, import.meta.url), "utf8");
const core = source("core.css");

function mix(first, second, weight) {
  const channel = (hex, index) => parseInt(hex.slice(index, index + 2), 16);
  return "#" + [1, 3, 5].map(index => {
    const value = channel(first, index) * weight + channel(second, index) * (1 - weight);
    return Math.round(value).toString(16).padStart(2, "0");
  }).join("");
}

function roles(p) {
  const tint = (surface, weight) => mix(p.ink, surface, weight);
  const update = p.info ?? p.ink;
  return {
    canvas: p.base, chrome: p.rail, toolbar: p.base, toolbarForeground: p.text,
    toolbarBorder: p.line, toolbarControl: p.base, toolbarControlForeground: p.text,
    toolbarControlHover: tint(p.base, p.wash),
    surface: p.panel, surfaceRaised: p.field, surfaceOverlay: p.panel,
    text: p.text, textMuted: p.steel, border: p.line, input: p.line, focus: p.ink,
    accent: p.ink, accentForeground: p.onInk, secondary: p.secondary,
    secondaryForeground: p.text, muted: p.muted, mutedForeground: p.steel,
    placeholder: mix(p.steel, p.base, 0.88), secondaryLabel: p.steel, iconMuted: p.steel,
    error: p.alert, errorForeground: p.alertText, errorSurface: mix(p.alert, p.base, 0.12),
    warning: p.warn, warningForeground: p.warn, warningSurface: mix(p.warn, p.base, 0.12),
    update, updateForeground: update, updateSurface: mix(update, p.base, p.strong),
    accentSurface: p.accent, accentSurfaceForeground: p.value,
    messageSurface: tint(p.base, 0.1), messageForeground: p.value,
    messageAction: p.ink, messageActionForeground: p.onInk,
    messageActionHover: tint(p.hoverTarget ?? p.value, 0.86),
    codeBackground: p.field, codeForeground: p.value,
    searchMatchBackground: tint(p.base, 0.3), searchMatchForeground: p.value,
    searchMatchActiveBackground: p.ink, searchMatchActiveForeground: p.onInk,
    sidebar: p.rail, sidebarForeground: p.text, sidebarMutedForeground: p.steel,
    sidebarControlSurface: p.panel, sidebarRowHover: tint(p.rail, p.wash),
    sidebarRowActive: tint(p.rail, p.strong), sidebarRowSelected: tint(p.rail, p.strong),
    sidebarBorder: p.line, terminalBackground: p.terminal ?? p.base,
    terminalForeground: p.text, terminalCursor: p.ink, terminalSelection: tint(p.base, 0.3),
    terminalScrollbar: p.line, terminalScrollbarHover: p.edge,
  };
}

function tokens(p, colors) {
  const wash = amount => `color-mix(in srgb, var(--wall-ink) ${amount * 100}%, transparent)`;
  const values = {
    base: p.base, rail: p.rail, panel: p.panel, field: p.field, text: p.text, value: p.value,
    steel: p.steel, cream: p.cream, ink: p.ink, "on-ink": p.onInk,
    ...(p.info ? { info: p.info, note: p.note, link: p.link } : {}),
    "ink-hover": colors.messageActionHover, alert: p.alert, "alert-text": p.alertText,
    good: p.good, warn: p.warn, line: p.line, dim: p.dim, edge: p.edge, tick: p.tick,
    wash: wash(p.wash), "wash-strong": wash(p.strong),
    depth: p.depth, dot: p.dot, scanline: p.scan, backdrop: p.backdrop,
  };
  return Object.entries(values).map(([key, value]) => `--wall-${key}: ${value};`).join(" ");
}

/** Earth has separate colours for references, notes and links. The others reuse their ink and corner colours. */
function stylesheet(earth) {
  if (earth) return core.replaceAll("/*@earth*/", "");
  return core
    .replace(/^ *\/\*@earth\*\/.*\n/gm, "")
    .replaceAll("var(--wall-info)", "var(--wall-ink)")
    .replaceAll("var(--wall-note)", "var(--wall-tick)")
    .replaceAll("var(--wall-link)", "var(--wall-ink)");
}

export function buildTheme(id) {
  const { name, dark, light } = JSON.parse(source(id.replace("threadwall-", "") + ".json"));
  const colors = roles(dark);
  const variants = { light: roles(light) };
  const css = `:root:not(.dark) { ${tokens(light, variants.light)} }\n`
    + `:root.dark { ${tokens(dark, colors)} }\n`
    + stylesheet(id === "threadwall-earth");
  // T3's Add theme button accepts only files that state version 1.
  return JSON.stringify({ version: 1, name, appearance: "dark", canvas: dark.base, accent: dark.ink, colors, variants, css }, null, 2) + "\n";
}

/** Rewrites the finished files. The command is npm run themes. */
export function buildThemes() {
  for (const id of themeIds) {
    writeFileSync(themeFile(id), buildTheme(id));
    console.log("Built themes/" + id + ".json");
  }
}

if (process.argv.includes("--write")) buildThemes();
