import "./styles.css";
import { createMooEditor, defaultMooEditorOptions } from "./moo/editor.js";
import { convertSublimeTheme } from "./moo/themes.js";
import { MOO_EXAMPLES, VANILLA_USAGE } from "./demo/examples.js";

const $ = (selector, root = document) => root.querySelector(selector);
const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];
const editorHost = $("#editorHost");
let diagnostics = [];
let preactMounted = false;
let toastTimer;

function toast(message) {
  const node = $("#toast");
  node.textContent = message;
  node.classList.add("visible");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => node.classList.remove("visible"), 1800);
}

async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    const area = document.createElement("textarea");
    area.value = text;
    area.style.position = "fixed";
    area.style.opacity = "0";
    document.body.append(area);
    area.select();
    document.execCommand("copy");
    area.remove();
  }
}

function logEvent(message) {
  const item = document.createElement("div");
  item.className = "event-item";
  const time = document.createElement("time");
  time.textContent = new Date().toLocaleTimeString([], { hour12: false });
  const text = document.createElement("span");
  text.textContent = message;
  item.append(time, text);
  const list = $("#eventList");
  list.prepend(item);
  while (list.children.length > 60) list.lastElementChild.remove();
}

function updateProblems(items) {
  diagnostics = items;
  $("#problemCount").textContent = String(items.length);
  $("#problemsEmpty").hidden = items.length > 0;
  const list = $("#problemList");
  list.replaceChildren();
  for (const diagnostic of items) {
    const line = editor.view.state.doc.lineAt(Math.min(diagnostic.from, editor.view.state.doc.length));
    const button = document.createElement("button");
    button.className = `problem-item ${diagnostic.severity}`;
    const location = document.createElement("span");
    location.className = "problem-location";
    location.textContent = `Ln ${line.number}`;
    const source = document.createElement("span");
    source.className = "problem-source";
    source.textContent = diagnostic.severity;
    const message = document.createElement("span");
    message.textContent = diagnostic.message;
    button.append(location, source, message);
    button.addEventListener("click", () => {
      editor.view.dispatch({ selection: { anchor: diagnostic.from }, scrollIntoView: true });
      editor.focus();
    });
    list.append(button);
  }
  const errors = items.filter((item) => item.severity === "error").length;
  const warnings = items.length - errors;
  const status = $("#parseStatus");
  status.classList.toggle("error", errors > 0);
  status.lastChild.textContent = errors ? `${errors} error${errors === 1 ? "" : "s"}` : warnings ? `${warnings} warning${warnings === 1 ? "" : "s"}` : "Ready";
}

const editor = createMooEditor(editorHost, {
  doc: MOO_EXAMPLES.room.code,
  onChange: () => {
    $("#fileSubtitle").textContent = "Modified locally · read-write";
  },
  onDiagnostics: updateProblems,
  onUpdate: (update) => {
    if (!update.selectionSet && !update.docChanged) return;
    const selection = update.state.selection.main;
    const line = update.state.doc.lineAt(selection.head);
    $("#cursorStatus").textContent = `Ln ${line.number}, Col ${selection.head - line.from + 1}`;
    $("#selectionStatus").textContent = selection.empty ? "" : `${Math.abs(selection.to - selection.from)} selected`;
  }
});
window.mooEditor = editor;

for (const [key, example] of Object.entries(MOO_EXAMPLES)) {
  const option = document.createElement("option");
  option.value = key;
  option.textContent = example.label;
  $("#exampleSelect").append(option);
}
$("#exampleSelect").addEventListener("change", (event) => {
  const example = MOO_EXAMPLES[event.currentTarget.value];
  editor.setValue(example.code);
  $("#fileName").textContent = example.file;
  $("#fileSubtitle").textContent = "Example loaded · read-write";
  updateProblems(editor.getDiagnostics());
  logEvent(`Loaded ${example.file}`);
  editor.focus();
});

function syncOptionControls() {
  const options = editor.getOptions();
  for (const control of $$('[data-option]')) {
    const value = options[control.dataset.option];
    if (control.type === "checkbox") control.checked = Boolean(value);
    else control.value = String(value);
  }
  $("#fontSizeOutput").textContent = `${options.fontSize} px`;
  $("#indentStatus").textContent = options.indentWithTabs ? `Tabs: ${options.tabSize}` : `Spaces: ${options.tabSize}`;
}

for (const control of $$('[data-option]')) {
  control.addEventListener("change", () => {
    const key = control.dataset.option;
    let value = control.type === "checkbox" ? control.checked : control.value;
    if (["fontSize", "tabSize", "lintDelay"].includes(key)) value = Number(value);
    const patch = { [key]: value };
    if (key === "theme") patch.themeExtension = null;
    editor.setOptions(patch);
    if (key === "fontSize") $("#fontSizeOutput").textContent = `${value} px`;
    if (key === "tabSize" || key === "indentWithTabs") syncOptionControls();
    if (key === "linting" || key === "lintDelay") setTimeout(() => updateProblems(editor.getDiagnostics()), Number(editor.getOptions().lintDelay) + 30);
    if (key === "readOnly") $("#fileSubtitle").textContent = value ? "Read-only buffer" : "Modified locally · read-write";
    logEvent(`${key} → ${value}`);
  });
}

$("#undoButton").addEventListener("click", () => { editor.undo(); editor.focus(); });
$("#redoButton").addEventListener("click", () => { editor.redo(); editor.focus(); });
$("#searchButton").addEventListener("click", () => editor.openSearch());
$("#lintButton").addEventListener("click", () => {
  updateProblems(editor.getDiagnostics());
  editor.runLint();
  logEvent(`Lint complete: ${diagnostics.length} diagnostic${diagnostics.length === 1 ? "" : "s"}`);
  toast(diagnostics.length ? `${diagnostics.length} diagnostic${diagnostics.length === 1 ? "" : "s"} found` : "No problems detected");
});

$("#exportButton").addEventListener("click", () => {
  const blob = new Blob([editor.getValue()], { type: "text/plain;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = $("#fileName").textContent;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  logEvent(`Exported ${link.download}`);
});

function serializableOptions() {
  const options = editor.getOptions();
  const result = {};
  for (const [key, value] of Object.entries(options)) {
    if (["doc", "onChange", "onDiagnostics", "onUpdate", "themeExtension", "extraExtensions"].includes(key)) continue;
    result[key] = value;
  }
  return result;
}
$("#copyConfigButton").addEventListener("click", async () => {
  await copyText(JSON.stringify(serializableOptions(), null, 2));
  toast("Configuration copied as JSON");
  logEvent("Copied live configuration");
});

const resettable = { ...defaultMooEditorOptions };
for (const key of ["doc", "onChange", "onDiagnostics", "onUpdate", "extraExtensions"]) delete resettable[key];
$("#resetButton").addEventListener("click", () => {
  editor.setOptions(resettable);
  syncOptionControls();
  updateProblems(editor.getDiagnostics());
  toast("Editor options restored");
  logEvent("Restored default configuration");
});

const workspace = $("#workspace");
$("#configToggle").addEventListener("click", () => workspace.classList.toggle("config-open"));
$("#configClose").addEventListener("click", () => workspace.classList.remove("config-open"));
document.addEventListener("keydown", (event) => {
  if (event.key === "Escape") workspace.classList.remove("config-open");
});

const editorFrame = $("#editorFrame");
new ResizeObserver(([entry]) => {
  const { width, height } = entry.contentRect;
  $("#sizeReadout").textContent = `${Math.round(width)} × ${Math.round(height)}`;
}).observe(editorFrame);
for (const button of $$('[data-width]')) {
  button.addEventListener("click", () => {
    $$('[data-width]').forEach((item) => item.classList.toggle("active", item === button));
    editorFrame.style.width = button.dataset.width === "fluid" ? "100%" : `${button.dataset.width}px`;
    logEvent(`Container preset: ${button.dataset.width}`);
  });
}

$("#dockToggle").addEventListener("click", () => {
  const dock = $("#diagnosticsDock");
  dock.classList.toggle("collapsed");
  $("#dockToggle").setAttribute("aria-label", dock.classList.contains("collapsed") ? "Expand bottom panel" : "Collapse bottom panel");
});
for (const button of $$('[data-dock]')) {
  button.addEventListener("click", () => {
    $$('[data-dock]').forEach((item) => item.classList.toggle("active", item === button));
    $("#problemsPanel").hidden = button.dataset.dock !== "problems";
    $("#eventsPanel").hidden = button.dataset.dock !== "events";
    $("#diagnosticsDock").classList.remove("collapsed");
  });
}

$("#themeImport").addEventListener("change", async (event) => {
  const file = event.currentTarget.files[0];
  if (!file) return;
  const status = $("#themeImportStatus");
  try {
    const extension = convertSublimeTheme(await file.text());
    editor.setOptions({ theme: "custom", themeExtension: extension });
    syncOptionControls();
    status.textContent = `${file.name} converted and applied.`;
    status.className = "control-hint success";
    logEvent(`Imported Sublime theme ${file.name}`);
  } catch (error) {
    status.textContent = error.message;
    status.className = "control-hint error";
  }
});

const OPTION_DOCS = {
  doc: ["\"\"", "Initial MOO source string"],
  theme: ["\"dark\"", "dark, light, or contrast"],
  themeExtension: ["null", "Custom CodeMirror theme extension; overrides theme"],
  fontSize: ["14", "Editor text size in pixels (11–22 in the demo)"],
  tabSize: ["2", "Display and indentation width"],
  indentWithTabs: ["false", "Use a tab instead of spaces for indentation"],
  lineNumbers: ["true", "Show the line-number gutter"],
  highlightActiveLine: ["true", "Highlight the line containing the cursor"],
  highlightActiveLineGutter: ["true", "Highlight active line-number cells"],
  lineWrapping: ["false", "Wrap long lines to the container width"],
  bracketMatching: ["true", "Highlight matching and nonmatching brackets"],
  closeBrackets: ["true", "Insert closing brackets and quotes"],
  foldGutter: ["true", "Show fold controls for indented blocks"],
  autocompletion: ["true", "Enable MOO completion while typing or on Ctrl-Space"],
  activateOnTyping: ["true", "Open completion automatically after identifier input"],
  linting: ["true", "Run the MOO editor diagnostics pass"],
  lintDelay: ["350", "Debounce delay in milliseconds"],
  lintGutter: ["true", "Show diagnostic markers beside line numbers"],
  highlightSelectionMatches: ["true", "Highlight other occurrences of selected text"],
  highlightSpecialChars: ["true", "Render invisible control characters safely"],
  drawSelection: ["true", "Use CodeMirror’s drawn selection layer"],
  rectangularSelection: ["true", "Allow rectangular selections"],
  crosshairCursor: ["false", "Show a crosshair around the pointer"],
  multipleSelections: ["true", "Allow multiple cursors and selections"],
  search: ["true", "Enable the search/replace panel and search keymap"],
  history: ["true", "Enable undo history and history keybindings"],
  readOnly: ["false", "Prevent document and editor input changes"],
  placeholder: ["Write MOO…", "Text displayed for an empty document"],
  extraExtensions: ["[]", "Additional CodeMirror extensions in a compartment"],
  onChange: ["null", "Callback(source, update) after document changes"],
  onDiagnostics: ["null", "Callback(diagnostics, view) after linting"],
  onUpdate: ["null", "Callback for every CodeMirror view update"]
};
$("#vanillaCode code").textContent = VANILLA_USAGE;
const apiBody = $("#apiTableBody");
for (const [name, [fallback, description]] of Object.entries(OPTION_DOCS)) {
  const row = document.createElement("tr");
  for (const value of [name, fallback, description]) {
    const cell = document.createElement("td");
    cell.textContent = value;
    row.append(cell);
  }
  apiBody.append(row);
}
for (const button of $$('[data-copy-target]')) {
  button.addEventListener("click", async () => {
    await copyText($(`#${button.dataset.copyTarget}`).textContent);
    button.textContent = "Copied";
    setTimeout(() => { button.textContent = "Copy"; }, 1400);
  });
}

async function switchView(name, updateHash = true) {
  if (!["workbench", "preact", "docs"].includes(name)) name = "workbench";
  for (const view of ["workbench", "preact", "docs"]) {
    $(`#${view}View`).hidden = view !== name;
    const tab = $(`[data-view="${view}"]`);
    tab.classList.toggle("active", view === name);
    tab.setAttribute("aria-selected", String(view === name));
  }
  if (name === "preact" && !preactMounted) {
    const { mountPreactDemo } = await import("./demo/preact-demo.js");
    mountPreactDemo($("#preactRoot"));
    preactMounted = true;
  }
  if (updateHash) history.replaceState(null, "", `#${name}`);
  if (name === "workbench") editor.view.requestMeasure();
}
for (const tab of $$('[data-view]')) tab.addEventListener("click", () => switchView(tab.dataset.view));
for (const link of $$('[data-view-link]')) link.addEventListener("click", (event) => { event.preventDefault(); switchView(link.dataset.viewLink); });
window.addEventListener("hashchange", () => switchView(location.hash.slice(1), false));
switchView(location.hash.slice(1), false);

updateProblems(editor.getDiagnostics());
syncOptionControls();
logEvent("MOO language services initialized with 413 builtins");
logEvent("Editor ready; container observer attached");

if ("serviceWorker" in navigator && location.protocol !== "file:") {
  window.addEventListener("load", () => navigator.serviceWorker.register("./sw.js").catch(() => {}));
}
