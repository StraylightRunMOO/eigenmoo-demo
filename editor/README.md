# MOO Code Studio

A responsive CodeMirror 6 component and workbench for EigenMOO / LambdaMOO softcode. The language tables were derived from the supplied EigenMOO lexer, parser, and builtin registry. The sample database informed the connection-handler example.

## Included

- Stream-based MOO syntax highlighting for keywords, object/error literals, comments, strings, properties, verbs, builtins, and extended operators
- Autocomplete for **413 unique EigenMOO builtins**, local identifiers, verb variables, common members, errors, and block snippets
- Fast diagnostics for lexical errors, delimiters, block structure, condition assignments, and direct builtin-call arity
- Undo history, search/replace, folding, bracket tools, selections, read-only mode, and live reconfiguration
- Dark, light, and high-contrast themes plus a browser-native Sublime `.tmTheme` converter
- A vanilla JS configuration workbench and a controlled Preact + `react-jss` component demo
- Container-relative layout with width presets and a draggable editor edge
- esbuild bundles, embedded Gin static server, basic installable PWA

## Build

```sh
npm install
npm run build
```

The production site is written to `dist/`. Node is used only for esbuild and asset copying.

For source watching:

```sh
npm run watch
```

Serve `dist/` using any static server. To use the included Go/Gin server:

```sh
go run ./cmd/server
# MOO_STUDIO_ADDR=:9000 go run ./cmd/server   # optional address override
```

The Gin server embeds `dist/`, so `npm run build` must run before compiling a Go binary.

## Vanilla integration

```js
import { createMooEditor } from "./src/moo/index.js";

const editor = createMooEditor(document.querySelector("#editor"), {
  doc: "if (valid(player))\n  notify(player, \"Hello\");\nendif",
  theme: "dark",
  lineWrapping: true,
  onChange: (source) => console.log(source),
  onDiagnostics: (items) => console.log(items)
});
```

The mount element needs a definite height. The editor fills its parent and observes container resizes. `setOption()` / `setOptions()` reconfigure compartments without recreating the editor. The controller also exposes `getValue`, `setValue`, `undo`, `redo`, `runLint`, `getDiagnostics`, `openSearch`, `focus`, and `destroy`.

See the in-app API guide for every option.

## Preact / React + JSS

`src/component/MooEditor.jsx` is a controlled component written against the React API. The esbuild config aliases `react` and `react-dom` to `preact/compat`; `react-jss` supplies scoped styles. The component accepts `value`, `onChange`, `onDiagnostics`, `onReady`, `options`, and `className`.

The demo source is `src/demo/preact-demo.js`.

## Sublime themes

```js
import { convertSublimeTheme } from "./src/moo/index.js";
const xml = await fetch("Monokai.tmTheme").then((response) => response.text());
editor.setOptions({ themeExtension: convertSublimeTheme(xml) });
```

The converter reads global editor colors and maps common TextMate scopes to Lezer highlight tags. Highly specialized plugin scopes may need additional mappings in `src/moo/themes.js`.

## Regenerate builtin metadata

```sh
python3 scripts/extract_builtins.py /path/to/eigenmoo/src src/moo/builtins.js
npm test
```

The checked-in catalog was generated from the uploaded source; the server source and 15 MB database are not redistributed in this project.

## Lint scope

This is an interactive editor pass, not the server compiler. It does not perform full expression parsing, type inference, verb lookup, or runtime permission checks. Arity checks apply only to direct calls of registered builtins.

## Files

- `src/moo/` — reusable language, lint, themes, builtins, and editor factory
- `src/component/` — Preact-compatible JSS component
- `src/demo/` — examples and Preact demo
- `src/main.js` — vanilla workbench
- `scripts/build.mjs` — esbuild pipeline
- `server.go`, `cmd/server/` — embedded Gin server
- `tests/` — language/linter regression tests

All edits are local to the browser. There is no MOO execution backend or cross-device persistence.
