import { Compartment, EditorState } from "@codemirror/state";
import {
  EditorView, keymap, lineNumbers, highlightActiveLineGutter, highlightSpecialChars,
  drawSelection, dropCursor, rectangularSelection, crosshairCursor, highlightActiveLine,
  placeholder, tooltips
} from "@codemirror/view";
import {
  defaultKeymap, history, historyKeymap, undo as undoCommand, redo as redoCommand,
  indentWithTab
} from "@codemirror/commands";
import {
  autocompletion, completionKeymap, closeBrackets, closeBracketsKeymap
} from "@codemirror/autocomplete";
import { bracketMatching, foldGutter, indentUnit } from "@codemirror/language";
import { linter, lintGutter, forceLinting } from "@codemirror/lint";
import { search, highlightSelectionMatches, searchKeymap, openSearchPanel } from "@codemirror/search";
import { mooLanguage, mooCompletionSource } from "./language.js";
import { mooLinterSource } from "./linter.js";
import { getMooTheme } from "./themes.js";

/** Every supported editor option and its default value. */
export const defaultMooEditorOptions = {
  doc: "",
  theme: "dark",
  themeExtension: null,
  fontSize: 14,
  tabSize: 2,
  indentWithTabs: false,
  lineNumbers: true,
  highlightActiveLine: true,
  highlightActiveLineGutter: true,
  lineWrapping: false,
  bracketMatching: true,
  closeBrackets: true,
  foldGutter: true,
  autocompletion: true,
  activateOnTyping: true,
  linting: true,
  lintDelay: 350,
  lintGutter: true,
  highlightSelectionMatches: true,
  highlightSpecialChars: true,
  drawSelection: true,
  rectangularSelection: true,
  crosshairCursor: false,
  multipleSelections: true,
  search: true,
  history: true,
  readOnly: false,
  placeholder: "Write MOO softcode…",
  extraExtensions: [],
  onChange: null,
  onDiagnostics: null,
  onUpdate: null
};

function featureExtensions(options) {
  const extensions = [
    mooLanguage(),
    tooltips({ position: "absolute" }),
    keymap.of([
      ...closeBracketsKeymap,
      ...defaultKeymap,
      ...searchKeymap,
      ...completionKeymap,
      indentWithTab
    ])
  ];
  if (options.lineNumbers) extensions.push(lineNumbers());
  if (options.highlightActiveLine) extensions.push(highlightActiveLine());
  if (options.highlightActiveLineGutter) extensions.push(highlightActiveLineGutter());
  if (options.lineWrapping) extensions.push(EditorView.lineWrapping);
  if (options.bracketMatching) extensions.push(bracketMatching());
  if (options.closeBrackets) extensions.push(closeBrackets());
  if (options.foldGutter) extensions.push(foldGutter());
  if (options.autocompletion) extensions.push(autocompletion({
    override: [mooCompletionSource],
    activateOnTyping: options.activateOnTyping,
    maxRenderedOptions: 80,
    optionClass: () => "moo-completion"
  }));
  if (options.highlightSelectionMatches) extensions.push(highlightSelectionMatches({ minSelectionLength: 2 }));
  if (options.highlightSpecialChars) extensions.push(highlightSpecialChars());
  if (options.drawSelection) extensions.push(drawSelection());
  if (options.rectangularSelection) extensions.push(rectangularSelection());
  if (options.crosshairCursor) extensions.push(crosshairCursor());
  if (options.multipleSelections) extensions.push(EditorState.allowMultipleSelections.of(true));
  if (options.search) extensions.push(search({ top: true }));
  if (options.placeholder) extensions.push(placeholder(options.placeholder));
  return extensions;
}

/**
 * Create a responsive CodeMirror 6 MOO editor.
 * The parent should have a definite height; the editor fills it at any width.
 * @param {HTMLElement} parent Mount element.
 * @param {object} options See defaultMooEditorOptions.
 * @returns Editor controller with value, configuration, history, and lint methods.
 */
export function createMooEditor(parent, options = {}) {
  if (!(parent instanceof HTMLElement)) throw new TypeError("createMooEditor requires a parent HTMLElement.");
  let current = { ...defaultMooEditorOptions, ...options };
  const compartments = {
    features: new Compartment(),
    language: new Compartment(),
    appearance: new Compartment(),
    history: new Compartment(),
    lint: new Compartment(),
    readOnly: new Compartment(),
    extra: new Compartment()
  };

  const appearanceExtensions = (config) => [
    config.themeExtension || getMooTheme(config.theme),
    EditorView.theme({ "&": { "--moo-font-size": `${config.fontSize}px` } })
  ];
  const languageExtensions = (config) => [
    EditorState.tabSize.of(config.tabSize),
    indentUnit.of(config.indentWithTabs ? "\t" : " ".repeat(config.tabSize))
  ];
  const historyExtensions = (config) => config.history ? [history(), keymap.of(historyKeymap)] : [];
  const readOnlyExtensions = (config) => [EditorState.readOnly.of(config.readOnly), EditorView.editable.of(!config.readOnly)];
  const lintExtensions = (config) => {
    if (!config.linting) return [];
    const result = [linter((view) => {
      const diagnostics = mooLinterSource(view);
      current.onDiagnostics?.(diagnostics, view);
      return diagnostics;
    }, { delay: Math.max(0, config.lintDelay) })];
    if (config.lintGutter) result.push(lintGutter());
    return result;
  };

  const state = EditorState.create({
    doc: current.doc,
    extensions: [
      compartments.features.of(featureExtensions(current)),
      compartments.language.of(languageExtensions(current)),
      compartments.appearance.of(appearanceExtensions(current)),
      compartments.history.of(historyExtensions(current)),
      compartments.lint.of(lintExtensions(current)),
      compartments.readOnly.of(readOnlyExtensions(current)),
      compartments.extra.of(current.extraExtensions),
      EditorView.updateListener.of((update) => {
        current.onUpdate?.(update);
        if (update.docChanged) current.onChange?.(update.state.doc.toString(), update);
      })
    ]
  });

  const view = new EditorView({ state, parent });
  view.dom.classList.add("moo-editor");
  const observer = new ResizeObserver(() => view.requestMeasure());
  observer.observe(parent);

  return {
    view,
    /** Return the complete MOO source. */
    getValue: () => view.state.doc.toString(),
    /** Replace the complete MOO source and move the cursor to the start. */
    setValue(value) {
      view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: String(value) }, selection: { anchor: 0 } });
    },
    /** Reconfigure any option without recreating the editor. */
    setOptions(next) {
      const previous = current;
      current = { ...current, ...next };
      const changed = (keys) => keys.some((key) => key in next && next[key] !== previous[key]);
      const effects = [];
      if (changed(["lineNumbers", "highlightActiveLine", "highlightActiveLineGutter", "lineWrapping", "bracketMatching", "closeBrackets", "foldGutter", "autocompletion", "activateOnTyping", "highlightSelectionMatches", "highlightSpecialChars", "drawSelection", "rectangularSelection", "crosshairCursor", "multipleSelections", "search", "placeholder"])) {
        effects.push(compartments.features.reconfigure(featureExtensions(current)));
      }
      if (changed(["tabSize", "indentWithTabs"])) effects.push(compartments.language.reconfigure(languageExtensions(current)));
      if (changed(["theme", "themeExtension", "fontSize"])) effects.push(compartments.appearance.reconfigure(appearanceExtensions(current)));
      if (changed(["history"])) effects.push(compartments.history.reconfigure(historyExtensions(current)));
      if (changed(["linting", "lintDelay", "lintGutter"])) effects.push(compartments.lint.reconfigure(lintExtensions(current)));
      if (changed(["readOnly"])) effects.push(compartments.readOnly.reconfigure(readOnlyExtensions(current)));
      if (changed(["extraExtensions"])) effects.push(compartments.extra.reconfigure(current.extraExtensions));
      if (effects.length) view.dispatch({ effects });
    },
    setOption(name, value) { this.setOptions({ [name]: value }); },
    getOptions: () => ({ ...current }),
    /** Undo the latest document transaction. */
    undo: () => undoCommand(view),
    /** Redo the latest undone document transaction. */
    redo: () => redoCommand(view),
    /** Force immediate linting, even when the lint delay has not elapsed. */
    runLint: () => forceLinting(view),
    getDiagnostics: () => mooLinterSource(view),
    openSearch: () => openSearchPanel(view),
    focus: () => view.focus(),
    /** Remove the editor and disconnect its resize observer. */
    destroy() { observer.disconnect(); view.destroy(); }
  };
}
