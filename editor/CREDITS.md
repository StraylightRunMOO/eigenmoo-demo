# Credits

The library bundle (`web/vendor/mcs/mcs.mjs`) that ships to the browser
uses only:

- CodeMirror 6 and Lezer — MIT licenses; editor, language, completion, lint, and search infrastructure.
- Rainglow by Dayle Rees — MIT license; 326 `.tmTheme` color schemes vendored under `web/vendor/themes/rainglow/` and consumed via `convertSublimeTheme()`.

Loaded by the host page (`web/index.html`):

- IBM Plex Sans and IBM Plex Mono — SIL Open Font License 1.1; loaded as a Google Fonts stylesheet.

Development-only (not in the library bundle):

- Preact + react-jss — MIT licenses; power the `src/component/MooEditor.jsx` demo wrapper that remains in-repo for standalone preview but is not exported from the bundle.
- esbuild — MIT license; bundler.
- MOO language metadata — derived from the EigenMOO source tree.
