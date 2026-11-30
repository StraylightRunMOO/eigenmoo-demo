import { EditorView } from "@codemirror/view";
import { HighlightStyle, syntaxHighlighting } from "@codemirror/language";
import { tags as t } from "@lezer/highlight";

function makeTheme(name, colors, dark = true) {
  const base = EditorView.theme({
    "&": {
      color: colors.foreground,
      backgroundColor: colors.background,
      fontSize: "var(--moo-font-size, 14px)",
      height: "100%"
    },
    ".cm-content": {
      caretColor: colors.accent,
      fontFamily: '"IBM Plex Mono", ui-monospace, monospace',
      padding: "16px 0 24px"
    },
    ".cm-cursor, .cm-dropCursor": { borderLeftColor: colors.accent },
    "&.cm-focused > .cm-scroller > .cm-selectionLayer .cm-selectionBackground, .cm-selectionBackground, ::selection": {
      backgroundColor: colors.selection
    },
    ".cm-panels": { backgroundColor: colors.panel, color: colors.foreground },
    ".cm-panels.cm-panels-top": { borderBottom: `1px solid ${colors.border}` },
    ".cm-panels.cm-panels-bottom": { borderTop: `1px solid ${colors.border}` },
    ".cm-searchMatch": { backgroundColor: dark ? "#7a642b88" : "#f3ce7777", outline: `1px solid ${colors.accent}66` },
    ".cm-searchMatch.cm-searchMatch-selected": { backgroundColor: dark ? "#9a7c2daa" : "#edbd50aa" },
    ".cm-activeLine": { backgroundColor: colors.activeLine },
    ".cm-selectionMatch": { backgroundColor: dark ? "#334038" : "#d8e4d3" },
    ".cm-matchingBracket, .cm-nonmatchingBracket": {
      backgroundColor: dark ? "#3d5137" : "#d3e6c8",
      outline: `1px solid ${colors.accent}77`
    },
    ".cm-gutters": {
      backgroundColor: colors.background,
      color: colors.gutter,
      border: "none",
      borderRight: `1px solid ${colors.border}`,
      fontFamily: '"IBM Plex Mono", ui-monospace, monospace'
    },
    ".cm-activeLineGutter": { backgroundColor: colors.activeLine, color: colors.foreground },
    ".cm-foldPlaceholder": { backgroundColor: colors.panel, border: "none", color: colors.muted },
    ".cm-tooltip": {
      border: `1px solid ${colors.border}`,
      backgroundColor: colors.panel,
      color: colors.foreground,
      boxShadow: dark ? "0 12px 32px #0007" : "0 12px 32px #23301b22"
    },
    ".cm-tooltip .cm-tooltip-arrow:before": { borderTopColor: colors.border, borderBottomColor: colors.border },
    ".cm-tooltip-autocomplete > ul > li[aria-selected]": { backgroundColor: colors.selection, color: colors.foreground },
    ".cm-completionLabel": { fontFamily: '"IBM Plex Mono", ui-monospace, monospace' },
    ".cm-completionDetail": { color: colors.muted, fontStyle: "normal" },
    ".cm-diagnostic": { fontFamily: '"IBM Plex Sans", sans-serif' },
    ".cm-lintRange-error": { textDecorationColor: colors.error },
    ".cm-lintRange-warning": { textDecorationColor: colors.warning }
  }, { dark });

  const highlight = HighlightStyle.define([
    { tag: t.comment, color: colors.comment, fontStyle: "italic" },
    { tag: t.keyword, color: colors.keyword, fontWeight: "600" },
    { tag: t.function(t.variableName), color: colors.builtin },
    { tag: t.function(t.propertyName), color: colors.verb },
    { tag: t.propertyName, color: colors.property },
    { tag: t.string, color: colors.string },
    { tag: t.escape, color: colors.accent },
    { tag: t.number, color: colors.number },
    { tag: t.namespace, color: colors.object },
    { tag: t.className, color: colors.error },
    { tag: t.atom, color: colors.constant },
    { tag: t.special(t.variableName), color: colors.variable },
    { tag: t.variableName, color: colors.foreground },
    { tag: t.operator, color: colors.operator },
    { tag: t.invalid, color: colors.error, borderBottom: `1px dashed ${colors.error}` }
  ]);
  return [base, syntaxHighlighting(highlight), EditorView.editorAttributes.of({ "data-moo-theme": name })];
}

const palettes = {
  dark: {
    background: "#101310", panel: "#191e19", foreground: "#e6e9e3", muted: "#9aa49a",
    gutter: "#687168", border: "#2b332c", selection: "#34462d", activeLine: "#171d17",
    accent: "#c8ff00", comment: "#7f8c80", keyword: "#c8ff00", builtin: "#72d7e8",
    verb: "#80c9f2", property: "#a5d6a7", string: "#e8c798", number: "#d0aaff",
    object: "#f2a96d", constant: "#f0a6c0", variable: "#e6e9e3", operator: "#bdc6bb",
    error: "#ff7c8a", warning: "#ffc857"
  },
  light: {
    background: "#f5f7f3", panel: "#e9ede6", foreground: "#253023", muted: "#667061",
    gutter: "#899283", border: "#d3dacf", selection: "#d9e8c7", activeLine: "#edf1e9",
    accent: "#587800", comment: "#667561", keyword: "#4d7000", builtin: "#006f84",
    verb: "#175e91", property: "#32723c", string: "#8b541f", number: "#76509b",
    object: "#a34d1f", constant: "#914566", variable: "#253023", operator: "#4d5a49",
    error: "#b42338", warning: "#966400"
  },
  contrast: {
    background: "#050705", panel: "#111511", foreground: "#f7faf5", muted: "#c0c8bd",
    gutter: "#aab3a6", border: "#465143", selection: "#405f00", activeLine: "#131a10",
    accent: "#d7ff39", comment: "#b4c0ae", keyword: "#d7ff39", builtin: "#74e8ff",
    verb: "#91cfff", property: "#a9efad", string: "#ffd59f", number: "#e2bfff",
    object: "#ffba7e", constant: "#ffb3d0", variable: "#f7faf5", operator: "#e0e7dc",
    error: "#ff91a0", warning: "#ffda75"
  }
};

export const mooThemes = {
  dark: makeTheme("dark", palettes.dark, true),
  light: makeTheme("light", palettes.light, false),
  contrast: makeTheme("contrast", palettes.contrast, true)
};

export function getMooTheme(name = "dark") {
  return mooThemes[name] || mooThemes.dark;
}

function plistValue(node) {
  if (!node) return null;
  switch (node.tagName) {
    case "dict": {
      const result = {};
      const children = [...node.children];
      for (let i = 0; i < children.length; i += 2) {
        if (children[i].tagName === "key") result[children[i].textContent] = plistValue(children[i + 1]);
      }
      return result;
    }
    case "array": return [...node.children].map(plistValue);
    case "true": return true;
    case "false": return false;
    case "integer": return Number.parseInt(node.textContent, 10);
    case "real": return Number.parseFloat(node.textContent);
    default: return node.textContent || "";
  }
}

/** Parse a Sublime Text .tmTheme plist into its settings object. */
export function parseSublimeTheme(xml) {
  const document = new DOMParser().parseFromString(xml, "application/xml");
  const error = document.querySelector("parsererror");
  if (error) throw new Error(`Invalid tmTheme XML: ${error.textContent.split("\n")[0]}`);
  const plist = document.documentElement.tagName === "plist" ? document.documentElement : document.querySelector("plist");
  const value = plistValue(plist?.querySelector(":scope > dict"));
  if (!value?.settings) throw new Error("This tmTheme has no settings array.");
  return value;
}

const SCOPE_TAGS = [
  [/^comment/, [t.comment]],
  [/^string/, [t.string]],
  [/^constant\.character\.escape/, [t.escape]],
  [/^constant\.numeric/, [t.number]],
  [/^constant\.language/, [t.atom]],
  [/^constant/, [t.constant]],
  [/^keyword\.operator/, [t.operator]],
  [/^keyword/, [t.keyword]],
  [/^storage\.type/, [t.typeName]],
  [/^storage/, [t.keyword]],
  [/^support\.function/, [t.function(t.variableName)]],
  [/^entity\.name\.function/, [t.function(t.variableName)]],
  [/^entity\.name\.type/, [t.typeName]],
  [/^entity\.name/, [t.className]],
  [/^variable\.parameter/, [t.special(t.variableName)]],
  [/^variable/, [t.variableName]],
  [/^invalid/, [t.invalid]]
];

/** Convert Sublime Text XML directly to a CodeMirror 6 extension. */
export function convertSublimeTheme(xml, options = {}) {
  const parsed = typeof xml === "string" ? parseSublimeTheme(xml) : xml;
  const rules = parsed.settings;
  const globals = rules.find((rule) => !rule.scope)?.settings || {};
  const background = options.background || globals.background || "#101310";
  const foreground = options.foreground || globals.foreground || "#e6e9e3";
  const dark = options.dark ?? ((Number.parseInt(background.slice(1, 3), 16) || 0) < 128);
  const scoped = [];
  for (const rule of rules) {
    if (!rule.scope || !rule.settings) continue;
    const matched = new Map();
    for (const scope of String(rule.scope).split(",")) {
      for (const [pattern, tagList] of SCOPE_TAGS) {
        if (pattern.test(scope.trim())) for (const tag of tagList) matched.set(tag, tag);
      }
    }
    if (!matched.size) continue;
    const style = { tag: [...matched.keys()] };
    if (rule.settings.foreground) style.color = rule.settings.foreground;
    if (rule.settings.fontStyle?.includes("italic")) style.fontStyle = "italic";
    if (rule.settings.fontStyle?.includes("bold")) style.fontWeight = "600";
    scoped.push(style);
  }
  const theme = EditorView.theme({
    "&": { backgroundColor: background, color: foreground, height: "100%" },
    ".cm-content": { caretColor: globals.caret || foreground },
    ".cm-cursor": { borderLeftColor: globals.caret || foreground },
    ".cm-selectionBackground, ::selection": { backgroundColor: globals.selection || (dark ? "#34462d" : "#d9e8c7") },
    ".cm-activeLine": { backgroundColor: globals.lineHighlight || (dark ? "#ffffff08" : "#00000006") },
    ".cm-gutters": { backgroundColor: globals.gutter || background, color: globals.gutterForeground || foreground, border: "none" },
    ".cm-tooltip": { backgroundColor: globals.popupBackground || background, color: foreground }
  }, { dark });
  return [theme, syntaxHighlighting(HighlightStyle.define(scoped))];
}
