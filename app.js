/* EigenMOO in-tab host: Spiritty GPU console + OPFS persist + core loader. */

import createEigenMOO from './eigenmoo.js';
import { BUNDLED_DB, CORE_PRESETS, resolveDbUrl, createPersist,
         snapshotFromFS, restoreFilesToFS } from './browser.js';
import { SpirittyHost, sizeCanvas, estimateCell, CELL_W, CELL_H } from './spiritty_host.js';
import { CrtBlit, loadCrtPrefs, saveCrtPrefs, mountCrtPanel } from './crt.js';
import { initSplit } from './split.js';
import { initMobile } from './mobile.js';
import {
  loadThemesIndex, loadThemeByName, applyPageTheme,
  migrateLegacyThemePref, DEFAULT_THEME_SLUG,
} from './theme.js';
import { initEditorPane } from './editor-pane.js';
import { createMcp } from './mcp.js';
import { feedLine as feedLegacyEdit, inEdit as inLegacyEdit,
         buildSaveLines as buildLegacyEditSaveLines } from './legacy-edit.js';

const ariaLogEl = document.getElementById('aria-log');
const persistEl = document.getElementById('persist');
const presetEl = document.getElementById('preset');
const dburlEl = document.getElementById('dburl');
const logEl = document.getElementById('log');
const cmdEl = document.getElementById('cmd');
const canvas = document.getElementById('term');
const crtOut = document.getElementById('crt-out');
const wrap = document.getElementById('term-wrap');
const keyboardBtn = document.getElementById('term-keyboard');
const crtEl = document.getElementById('crt');
const crtTuneEl = document.getElementById('crt-tune');
const crtPanelEl = document.getElementById('crt-panel');
const sizeEl = document.getElementById('size');
const echoEl = document.getElementById('echo');
const fontSizeEl = document.getElementById('font-size');
const editorFontSizeEl = document.getElementById('editor-font-size');
const workspaceEl = document.getElementById('workspace');
const splitHandleEl = document.getElementById('split-handle');
const editorWrapEl = document.getElementById('editor-wrap');
const layoutBtnEl = document.getElementById('layout');
const mobileTabTermEl = document.getElementById('mobile-tab-term');
const mobileTabEditorEl = document.getElementById('mobile-tab-editor');
const editorMountEl = document.getElementById('editor-mount');
const editorTabsEl = document.getElementById('editor-tabs');
const editorStatusEl = document.getElementById('editor-status');
const editorSaveBtnEl = document.getElementById('editor-save');
const editorCloseBtnEl = document.getElementById('editor-close');
const gearBtnEl = document.getElementById('gear');
const settingsPanelEl = document.getElementById('settings-panel');
const settingsScrimEl = document.getElementById('settings-scrim');
const settingsCloseEl = document.getElementById('settings-close');

const persist = createPersist();
const params = new URLSearchParams(location.search);
const fresh = params.has('fresh');
const persistOff = params.get('persist') === '0';
let dbSpec = params.get('db') || BUNDLED_DB;

let transcript = '';
let term = null;
let history = [];
let histIdx = -1;
let Module = null;

/* Browsers without interactive-widget=resizes-content can shrink only the
 * visual viewport for the keyboard. Do not treat pinch zoom as a keyboard. */
if (window.visualViewport) {
  const viewport = window.visualViewport;
  let viewportFrame = 0;
  const updateViewport = () => {
    viewportFrame = 0;
    const height = viewport.height;
    if (Math.abs(viewport.scale - 1) < 0.01 && height > 0 && height < window.innerHeight - 2)
      document.body.style.setProperty('--visual-viewport-height', height + 'px');
    else
      document.body.style.removeProperty('--visual-viewport-height');
  };
  const scheduleViewport = () => {
    if (!viewportFrame) viewportFrame = requestAnimationFrame(updateViewport);
  };
  viewport.addEventListener('resize', scheduleViewport);
  viewport.addEventListener('scroll', scheduleViewport);
  window.addEventListener('resize', scheduleViewport);
  updateViewport();
}

/* A gesture must reach the input synchronously on mobile. If startup already
 * focused the sink without opening the keyboard, refocus it on a fresh tap. */
function showKeyboard() {
  if (cmdEl.disabled) return;
  const start = cmdEl.selectionStart, end = cmdEl.selectionEnd;
  if (document.activeElement === cmdEl) cmdEl.blur();
  cmdEl.focus({ preventScroll: true });
  if (start != null && end != null) cmdEl.setSelectionRange(start, end);
}
keyboardBtn?.addEventListener('click', showKeyboard);
let fontPx = 14;
try {
  const savedFs = Number(localStorage.getItem('eigenmoo.fontSize'));
  if (savedFs >= 10 && savedFs <= 32) fontPx = savedFs;
} catch { /* ignore */ }
if (params.get('fs')) {
  const n = Number(params.get('fs'));
  if (n >= 10 && n <= 32) fontPx = n;
}
if (fontSizeEl) fontSizeEl.textContent = String(fontPx);

let editorFontPx = 14;
try {
  const saved = Number(localStorage.getItem('eigenmoo.editorFontSize'));
  if (saved >= 10 && saved <= 32) editorFontPx = saved;
} catch { /* ignore */ }
document.documentElement.style.setProperty('--editor-font-size', editorFontPx + 'px');
if (editorFontSizeEl) editorFontSizeEl.textContent = String(editorFontPx);

let suppressEcho = true;
try {
  const saved = localStorage.getItem('eigenmoo.suppressEcho');
  if (saved !== null) suppressEcho = saved === '1';
} catch { /* ignore */ }
if (params.has('echo')) suppressEcho = params.get('echo') !== '1';
if (echoEl) {
  echoEl.checked = suppressEcho;
  echoEl.addEventListener('change', () => {
    suppressEcho = echoEl.checked;
    try { localStorage.setItem('eigenmoo.suppressEcho', suppressEcho ? '1' : '0'); }
    catch { /* ignore */ }
  });
}

let crt = null;
try {
  crt = new CrtBlit();
  const prefs = loadCrtPrefs();
  if (prefs) crt.applyPrefs(prefs);
} catch (err) {
  console.warn('[eigenmoo] crt-shader unavailable', err);
  crt = null;
}
if (params.get('shader') === '0' && crt) crt.enabled = false;
if (params.get('shader') === '1' && crt) crt.enabled = true;

for (const p of CORE_PRESETS) {
  const o = document.createElement('option');
  o.value = p.url;
  o.textContent = p.label;
  presetEl.appendChild(o);
}
const custom = document.createElement('option');
custom.value = '';
custom.textContent = 'URL / gh:…';
presetEl.appendChild(custom);
const match = CORE_PRESETS.find((p) => p.url === dbSpec);
presetEl.value = match ? match.url : '';
dburlEl.value = dbSpec;

function toVT(s) {
  return String(s).replace(/\0/g, '').replace(/\r\n?|\n/g, '\r\n');
}

/* MCP 2.1 context, created once. `send` queues raw bytes back to the
 * MOO via the input lane — same pipe as typed commands take. */
const pendingMcpLines = [];
let mcpFlushScheduled = false;
const mcp = createMcp({
  send: (bytes) => {
    pendingMcpLines.push(String(bytes).replace(/\r?\n$/, ''));
    if (mcpFlushScheduled) return;
    mcpFlushScheduled = true;
    setTimeout(() => {
      mcpFlushScheduled = false;
      while (pendingMcpLines.length && Module && wasmLive) {
        const line = pendingMcpLines.shift();
        withWasm('mcp', () => Module.ccall('eigen_input', null, ['string'], [line]));
      }
    }, 0);
  },
  log: (...a) => console.info('[mcp]', ...a),
});
/* Packages we advertise. simpleedit lives in the LambdaMOO/Stunt namespace
 * (`dns-org-mud-moo-simpleedit`); the server's @edit-local workflow sends
 * `-content` messages into our handler and expects a `-set` back. */
mcp.registerPackage('dns-org-mud-moo-simpleedit', '1.0', '1.0');
mcp.registerPackage('dns-com-vmoo-client-simpleedit', '1.0', '1.0');
mcp.registerPackage('mcp-cord', '1.0', '1.0');
window.__eigenMcp = mcp;

/* MCP ↔ editor bridge.
 *   simpleedit.content  → open/refresh a tab in the editor pane
 *   editor:save         → sendMultiline dns-org-mud-moo-simpleedit-set
 *
 * The event listener installs as soon as app.js runs; if the editor
 * pane hasn't resolved yet when a content frame arrives, we stash it
 * and replay once the pane is ready. */
const pendingSimpleEdits = [];
mcp.on('simpleedit.content', (payload) => {
  if (window.__eigenEditor) openSimpleEdit(payload);
  else pendingSimpleEdits.push(payload);
});
function openSimpleEdit({ args }) {
  const pane = window.__eigenEditor; if (!pane) return;
  const reference = args.get('reference');
  if (!reference) return;
  const name = args.get('name') || reference;
  const mcpType = args.get('type') || 'moo-code';
  const content = args.get('content');
  const text = Array.isArray(content) ? content.join('\n') : (content || '');
  pane.open(reference, text, name, mcpType);
}

/* Listen on the document so `editor:save` bubbling events are caught
 * even if the view's host moves. Event detail carries reference +
 * current content (exactly what the editor-pane dispatches). */
document.addEventListener('editor:save', (ev) => {
  const detail = ev.detail || {};
  if (!detail.reference) return;
  if (legacyEditRefs.has(detail.reference)) {
    /* Legacy #$#edit flow: the "reference" IS the upload command the
     * MOO printed. One eigen_input per line, because the wasm host
     * only CRLF-terminates at the END of each call — a multi-line
     * blob collapses into one input line.
     *
     * Between lines we pump the server a few times so @program can
     * fully enter programming mode before the next line arrives;
     * otherwise all three lines queue as plain commands and the
     * content + "." get parsed as top-level commands ("I don't
     * understand that."). */
    const lines = buildLegacyEditSaveLines(detail.reference, detail.content);
    try {
      for (const ln of lines) {
        withWasm('legacy-edit-save', () => {
          Module.ccall('eigen_input', null, ['string'], [ln]);
          for (let i = 0; i < 6; i++) Module._eigen_pump(0);
        });
      }
    } catch (err) { console.error('[eigenmoo] legacy save', err); }
    try { window.__eigenEditor?.saved(detail.reference); }
    catch (err) { console.error('[eigenmoo] saved()', err); }
    return;
  }
  const lines = String(detail.content ?? '').split('\n');
  mcp.sendMultiline('dns-org-mud-moo-simpleedit', 'set',
    { reference: detail.reference, type: detail.mcpType || 'moo-code' },
    { content: lines });
  try { window.__eigenEditor?.saved(detail.reference); }
  catch (err) { console.error('[eigenmoo] saved()', err); }
});

/* Collector for both MCP simpleedit (Phase F) and the pre-MCP legacy
 * #$#edit protocol (handled by legacy-edit.js). A reference opened via
 * legacy edit is remembered here so the save path can emit the right
 * `<upload>\n<content>\n.\n` form instead of an MCP `-set` frame. */
const legacyEditRefs = new Set();
function openLegacyEdit({ reference, name, content, mcpType }) {
  legacyEditRefs.add(reference);
  const pane = window.__eigenEditor;
  if (pane) pane.open(reference, content, name, mcpType);
  else pendingSimpleEdits.push({ args: new Map([
    ['reference', reference], ['name', name], ['type', mcpType],
    ['content', content.split('\n')],
  ]) });
}

function splitOob(s) {
  const vis = [];
  for (const line of String(s).split(/(?<=\r?\n)/)) {
    if (/^\s*#\$#/.test(line)) {
      /* Try MCP first (the modern path). mcp.feed returns false for
       * `#$#` lines that aren't valid MCP (not our registered packages,
       * not a known MCP verb). Those fall through to the legacy-edit
       * handler, which recognizes `#$# edit name: ... upload: ...`. */
      if (mcp.feed(line)) continue;
      if (feedLegacyEdit(line, { onOpen: openLegacyEdit })) continue;
      console.info('[oob]', line.replace(/\r?\n$/, ''));
      continue;
    }
    /* Non-OOB line. If we're mid-legacy-edit, the server is streaming
     * verb content — feed each line into the collector instead of the
     * visible transcript. */
    if (inLegacyEdit() && feedLegacyEdit(line, { onOpen: openLegacyEdit })) {
      continue;
    }
    vis.push(line);
  }
  return vis.join('');
}

const ARIA_LOG_CAP = 500;
let ariaLogLines = 0;
function appendTranscript(s) {
  transcript += s;
  if (!ariaLogEl) return;
  /* Mirror into the aria-live region so AT users get new output read out.
   * Cap at ~500 lines by trimming leading nodes to keep screen readers
   * responsive; the visual terminal still has full history. */
  for (const line of String(s).split(/\r?\n/)) {
    if (!line) continue;
    const p = document.createElement('div');
    p.textContent = line;
    ariaLogEl.appendChild(p);
    ariaLogLines++;
  }
  while (ariaLogLines > ARIA_LOG_CAP && ariaLogEl.firstChild) {
    ariaLogEl.removeChild(ariaLogEl.firstChild);
    ariaLogLines--;
  }
}

function paintLog() {
  logEl.textContent = transcript;
  logEl.scrollTop = logEl.scrollHeight;
}

/* VT line editor: the prompt line is rendered IN the terminal buffer,
 * not by a separate HTML form. cmdEl is an off-screen <input> that
 * acts as the keyboard sink — native handling gives us IME, paste,
 * and the mobile soft keyboard for free. Every time its value or
 * cursor changes we repaint the prompt line in the terminal with
 * VT sequences.
 *
 * Stick-to-bottom: DECSTBM reserves the last row for the prompt and
 * confines MOO scrolling to the rows above it. mooRow/mooCol track
 * where MOO's cursor is inside the region so we can restore it
 * before writing new MOO bytes (our prompt paint moves the real
 * cursor to the prompt row, which would otherwise collide with the
 * next MOO write). */
const PROMPT = '\x1b[32m>\x1b[0m '; /* green ">" — IBM Plex Mono doesn't ship U+276F */
let promptShown = false;
let mooRow = 0, mooCol = 0;        /* 0-based tracking of MOO cursor */
let promptRows = 0;                /* row count DECSTBM was last set for */

function setPromptScrollRegion() {
  if (!term) return;
  const rows = term.handle.rows();
  if (rows <= 1 || rows === promptRows) return;
  /* DECSTBM uses 1-based rows. Region is 1..rows-1; prompt sits on
   * row `rows` outside the region so scrolling can't evict it.
   * DECSTBM also homes the cursor to (0,0), so restore to the
   * current mooRow/mooCol afterwards. */
  term.write('\x1b[1;' + (rows - 1) + 'r\x1b[' + (mooRow + 1) + ';' + (mooCol + 1) + 'H');
  promptRows = rows;
}

function editorEcho() {
  if (!term) return;
  setPromptScrollRegion();
  const rows = term.handle.rows();
  const val = cmdEl.value;
  const cur = cmdEl.selectionStart ?? val.length;
  /* Jump to the prompt row (absolute CUP, outside the DECSTBM region
   * so no scroll surprises), erase, paint, position caret within the
   * painted buffer. The real cursor ends up on the prompt row — the
   * next MOO write's editorErase moves it back to mooRow/mooCol. */
  let seq = '\x1b[' + rows + ';1H\x1b[2K' + PROMPT + val;
  const back = val.length - cur;
  if (back > 0) seq += '\x1b[' + back + 'D';
  term.write(seq);
  promptShown = true;
}

function editorErase() {
  if (!term || !promptShown) return;
  /* Clear the prompt row then put the cursor back where MOO left off
   * so the next write() advances from the right spot. */
  const rows = term.handle.rows();
  term.write('\x1b[' + rows + ';1H\x1b[2K\x1b[' +
             (mooRow + 1) + ';' + (mooCol + 1) + 'H');
  promptShown = false;
}

function write(s) {
  if (s == null || s === '') return;
  const vis = splitOob(s);
  if (!vis) return;
  appendTranscript(vis);
  try {
    if (term) {
      editorErase();
      term.write(toVT(vis));
      /* Snapshot where MOO's cursor landed — editorErase will restore
       * to this on the next pause. */
      try {
        const c = term.handle.getCursor();
        mooRow = c.row; mooCol = c.col;
      } catch { /* ignore */ }
      if (!panicked) editorEcho();
    } else {
      paintLog();
    }
  } catch (err) {
    console.error('[eigenmoo] term.write', err);
    try { paintLog(); } catch { /* ignore */ }
  }
}

function hostLog(...args) {
  console.info('[eigenmoo]', ...args);
}

let panicked = false;
function showPanic(msg) {
  const text = String(msg || 'panic');
  console.error('[eigenmoo] PANIC', text);
  write('\r\n\x1b[1;31m*** PANIC: ' + text + '\x1b[0m\r\n');
  if (panicked) return;
  panicked = true;
  let bar = document.getElementById('panic-bar');
  if (!bar) {
    bar = document.createElement('div');
    bar.id = 'panic-bar';
    bar.setAttribute('role', 'alert');
    bar.style.cssText =
      'background:#4a1818;color:#ffd0d0;border-bottom:1px solid #8a2828;' +
      'padding:6px 10px;font-size:12px;flex-shrink:0;display:flex;gap:10px;align-items:center;';
    bar.innerHTML =
      '<span style="color:#ff8080;font-weight:700">PANIC</span>' +
      '<span id="panic-msg" style="flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap"></span>' +
      '<span style="color:#b89898">state may be corrupt; download .db and reload</span>';
    document.body.insertBefore(bar, document.body.firstChild);
  }
  const msgEl = document.getElementById('panic-msg');
  if (msgEl) msgEl.textContent = text;
  if (cmdEl) {
    cmdEl.disabled = true;
    cmdEl.placeholder = 'input disabled after panic — reload';
  }
}

function go(spec, extra) {
  const q = new URLSearchParams();
  q.set('db', spec || BUNDLED_DB);
  if (extra) for (const [k, v] of Object.entries(extra)) q.set(k, v);
  const s = q.toString();
  location.search = s ? '?' + s : '';
}

presetEl.addEventListener('change', () => {
  if (presetEl.value) go(presetEl.value, { fresh: '1' });
});
document.getElementById('load').addEventListener('click', () => {
  go(dburlEl.value.trim() || BUNDLED_DB, { fresh: '1' });
});
document.getElementById('reset').addEventListener('click', async () => {
  await persist.clear();
  go(dbSpec, { fresh: '1' });
});

/* Submit the current prompt line to MOO. Called from cmdEl's Enter
 * keydown and from window.__eigenSend (programmatic smokes). Reads
 * cmdEl.value directly so dispatches that set .value without firing
 * an input event (e.g. the browser-smoke keystroke test) still work. */
function editorSubmit(override) {
  const text = override != null ? String(override) : cmdEl.value;
  /* Echo the submitted line into the terminal — scrolls into history
   * via the newline, inside the DECSTBM region so the prompt row is
   * safe. Capture the new MOO cursor afterwards so a following MOO
   * write pauses the prompt back to the right spot. */
  if (term) {
    editorErase();
    if (!suppressEcho) term.write(PROMPT + text + '\r\n');
    try {
      const c = term.handle.getCursor();
      mooRow = c.row; mooCol = c.col;
    } catch { /* ignore */ }
  }
  if (!suppressEcho) appendTranscript(text ? '> ' + text + '\n' : '\n');
  if (text) {
    history.push(text);
    if (history.length > 200) history.shift();
  }
  histIdx = -1;
  cmdEl.value = '';
  withWasm('input', () => {
    Module.ccall('eigen_input', null, ['string'], [text]);
  });
  if (term && !panicked) editorEcho();
}

function attachPointer(host) {
  const el = host.element;
  const hitTest = (ev) => {
    const rect = el.getBoundingClientRect();
    const cw = host.cellW || CELL_W;
    const ch = host.cellH || CELL_H;
    const col = Math.max(0, Math.min(host.handle.cols() - 1,
      Math.floor((ev.clientX - rect.left) / cw)));
    const row = Math.max(0, Math.min(host.handle.rows() - 1,
      Math.floor((ev.clientY - rect.top) / ch)));
    return { row, col };
  };

  /* Mouse-reporting mode bits (see spiritty.d.ts): any non-zero value in the
   * low nibble means the app wants click/motion events. SGR/URXVT bits alone
   * don't enable reporting, they just change the encoding. */
  const reportingActive = () => (host.mouseMode() & 0x0F) !== 0;

  let dragging = false;
  const onMouseDown = (ev) => {
    const { row, col } = hitTest(ev);
    /* Ctrl/Cmd-click on an OSC 8 hyperlink → open in a new tab. Wins over
     * both mouse-reporting and selection to match xterm/VS Code. */
    if ((ev.ctrlKey || ev.metaKey) && ev.button === 0) {
      const uri = host.uriAt(row, col);
      if (uri) {
        ev.preventDefault();
        try { window.open(uri, '_blank', 'noopener,noreferrer'); }
        catch (err) { console.error('[eigenmoo] open uri', err); }
        return;
      }
    }
    /* Shift-click bypasses mouse reporting so the user can always select.
     * Matches xterm's shift-override. */
    if (reportingActive() && !ev.shiftKey) {
      ev.preventDefault();
      host.sendMouse(row, col, ev.button, true);
      return;
    }
    if (ev.button === 0) {
      const mode = ev.detail >= 3 ? 3 : ev.detail === 2 ? 2 : 1;
      host.selectionBegin(row, col, mode);
      dragging = true;
    }
  };
  const onMouseMove = (ev) => {
    if (reportingActive() && !ev.shiftKey) {
      const { row, col } = hitTest(ev);
      /* Button 3 = motion-over-no-button (xterm encoding); the C side
       * drops it unless DECSET 1002/1003 is active. */
      host.sendMouse(row, col, 3, false);
      return;
    }
    if (!dragging) return;
    const { row, col } = hitTest(ev);
    host.selectionExtend(row, col);
  };
  const onMouseUp = (ev) => {
    const { row, col } = hitTest(ev);
    if (reportingActive() && !ev.shiftKey) {
      host.sendMouse(row, col, ev.button, false);
      return;
    }
    if (ev.button === 0 && dragging) {
      dragging = false;
      const text = host.selectionText();
      if (text.length > 0 && navigator.clipboard)
        void navigator.clipboard.writeText(text);
    }
  };
  el.addEventListener('mousedown', onMouseDown);
  el.addEventListener('mousemove', onMouseMove);
  el.addEventListener('mouseup', onMouseUp);

  /* Hover: show the link-cursor on OSC 8 cells (also hints at Ctrl-click). */
  el.addEventListener('mousemove', (ev) => {
    const { row, col } = hitTest(ev);
    const uri = host.uriAt(row, col);
    el.style.cursor = uri && (ev.ctrlKey || ev.metaKey) ? 'pointer' : '';
    if (uri) el.title = uri;
    else el.removeAttribute('title');
  });

  /* Wheel = scrollback viewport by default. When the app has DECSET 1000+
   * on, the wheel reports as mouse buttons 64/65 instead (xterm). Shift
   * bypasses reporting and always scrolls the viewport. */
  el.addEventListener('wheel', (ev) => {
    const dy = ev.deltaY || 0;
    if (dy === 0) return;
    if (reportingActive() && !ev.shiftKey) {
      const { row, col } = hitTest(ev);
      ev.preventDefault();
      host.sendMouse(row, col, dy > 0 ? 65 : 64, true);
      return;
    }
    ev.preventDefault();
    host.scrollLines(Math.sign(dy) * -3);
  }, { passive: false });

  /* Paste → canvas: route into the terminal, which wraps bracketed when
   * DECSET 2004 is on. Stops the browser from pasting into the <input>. */
  el.addEventListener('paste', (ev) => {
    const data = ev.clipboardData && ev.clipboardData.getData('text/plain');
    if (!data) return;
    ev.preventDefault();
    try { host.sendPaste(data); }
    catch (err) { console.error('[eigenmoo] paste', err); }
  });

  /* Click anywhere in the canvas → focus the command line. Keeps the IME
   * and line-buffer story unified (#cmd is where typing accumulates) while
   * the canvas is where the user visually "lives." Skip the refocus when
   * Spiritty has an active selection: window.getSelection() is the DOM
   * selection, not Spiritty's, so after a drag-select we were stealing
   * focus (and the user's chance to Ctrl-C from the canvas). */
  el.addEventListener('click', (ev) => {
    if (ev.button !== 0) return;
    const sel = host.selectionText && host.selectionText();
    if (sel && sel.length > 0) return;
    try { cmdEl.focus(); } catch { /* ignore */ }
  });

  /* Touch model: vertical drag scrolls the scrollback; a stationary tap
   * focuses the input so the soft keyboard pops. A tap must focus() inside
   * the user-gesture callback or iOS Safari refuses to open the keyboard;
   * touchend-from-the-same-sequence still counts as that gesture. */
  let touchY0 = null;
  let touchScrolled = false;
  let touchLineAccum = 0;
  el.addEventListener('touchstart', (ev) => {
    if (ev.touches.length !== 1) { touchY0 = null; return; }
    touchY0 = ev.touches[0].clientY;
    touchScrolled = false;
    touchLineAccum = 0;
  }, { passive: true });
  el.addEventListener('touchmove', (ev) => {
    if (touchY0 == null || ev.touches.length !== 1) return;
    const dy = ev.touches[0].clientY - touchY0;
    if (!touchScrolled && Math.abs(dy) < 8) return;
    touchScrolled = true;
    ev.preventDefault();
    const ch = host.cellH || CELL_H;
    /* Drag down reveals earlier lines (positive scrollLines = up into
     * history), matching the wheel direction above. */
    const totalLines = Math.trunc(dy / ch);
    const step = totalLines - touchLineAccum;
    if (step !== 0) {
      host.scrollLines(step);
      touchLineAccum = totalLines;
    }
  }, { passive: false });
  el.addEventListener('touchend', () => {
    if (touchY0 != null && !touchScrolled) {
      showKeyboard();
    }
    touchY0 = null;
  }, { passive: true });
}

let lastFit = { cols: 0, rows: 0, w: 0, h: 0 };
let lastNaws = { cols: 0, rows: 0 };
let pendingNaws = null;
let wasmLive = true;
let wasmDepth = 0;

function wasmTrap(err, where) {
  wasmLive = false;
  console.error('[eigenmoo] wasm trap in ' + where, err);
  write('\r\n*** wasm crash in ' + where + ' — reload. Add ?fresh=1 to skip a saved world.\r\n');
}

function flushNaws() {
  if (!pendingNaws || !wasmLive || wasmDepth) return;
  const p = pendingNaws;
  pendingNaws = null;
  sendNaws(p.cols, p.rows);
}

function withWasm(where, fn) {
  if (!wasmLive || !Module) return;
  if (wasmDepth) return;
  wasmDepth++;
  try { fn(); }
  catch (err) { wasmTrap(err, where); }
  finally {
    wasmDepth--;
    if (wasmDepth === 0) flushNaws();
  }
}

function sendNaws(cols, rows) {
  if (!Module || !Module._eigen_naws || !wasmLive) return;
  cols = cols | 0;
  rows = rows | 0;
  if (cols < 1 || rows < 1) return;
  if (cols === lastNaws.cols && rows === lastNaws.rows) return;
  if (wasmDepth) {
    pendingNaws = { cols, rows };
    return;
  }
  lastNaws = { cols, rows };
  withWasm('naws', () => { Module._eigen_naws(cols, rows); });
}

function fitTerm() {
  /* The mobile editor hides the terminal. Do not resize its grid to the
   * minimum dimensions while its container has no layout box. */
  if (!term || !wrap.getClientRects().length) return;
  const cw = term.cellW || CELL_W;
  const ch = term.cellH || CELL_H;
  const { cols, rows } = sizeCanvas(canvas, wrap, cw, ch);
  if (sizeEl) sizeEl.textContent = cols + '×' + rows;
  if (fontSizeEl) fontSizeEl.textContent = String(fontPx);
  const same = cols === lastFit.cols && rows === lastFit.rows &&
               canvas.width === lastFit.w && canvas.height === lastFit.h;
  if (!same) {
    if (promptShown) editorErase();
    lastFit = { cols, rows, w: canvas.width, h: canvas.height };
    term.resize(cols, rows);
    term.resizeFramebuffer(canvas.width, canvas.height);
    const cursor = term.handle.getCursor();
    mooRow = cursor.row; mooCol = cursor.col;
    /* Row count changed — the DECSTBM we last set is stale. Force
     * setPromptScrollRegion to re-emit on the next editorEcho. */
    promptRows = 0;
    if (!panicked) editorEcho();
  }
  if (crtOut) {
    crtOut.style.width = canvas.style.width;
    crtOut.style.height = canvas.style.height;
  }
  sendNaws(cols, rows);
}

function setFontPx(next) {
  fontPx = Math.max(10, Math.min(32, next | 0));
  try { localStorage.setItem('eigenmoo.fontSize', String(fontPx)); } catch { /* ignore */ }
  if (fontSizeEl) fontSizeEl.textContent = String(fontPx);
  if (!term || !term.loadFont) {
    fitTerm();
    return;
  }
  if (term.loadFont(null, fontPx)) {
    lastFit = { cols: 0, rows: 0, w: 0, h: 0 };
    fitTerm();
  }
}

document.getElementById('font-dec').addEventListener('click', () => setFontPx(fontPx - 1));
document.getElementById('font-inc').addEventListener('click', () => setFontPx(fontPx + 1));

function setEditorFontPx(next) {
  editorFontPx = Math.max(10, Math.min(32, next | 0));
  try { localStorage.setItem('eigenmoo.editorFontSize', String(editorFontPx)); } catch { /* ignore */ }
  document.documentElement.style.setProperty('--editor-font-size', editorFontPx + 'px');
  if (editorFontSizeEl) editorFontSizeEl.textContent = String(editorFontPx);
  editorCtl?.setOption('fontSize', editorFontPx);
}
document.getElementById('editor-font-dec').addEventListener('click', () => setEditorFontPx(editorFontPx - 1));
document.getElementById('editor-font-inc').addEventListener('click', () => setEditorFontPx(editorFontPx + 1));

/* Splitter + mobile tabs. Dragging the splitter changes the terminal
 * pane's width; onResize refits the canvas so the terminal reflows to
 * its new column count. Mobile stacks the panes under a tab bar — we
 * refit after a tab change for the same reason. */
const split = initSplit({
  workspace: workspaceEl,
  term: wrap,
  handle: splitHandleEl,
  editor: editorWrapEl,
  onResize: () => fitTerm(),
});
const mobile = initMobile({
  tabTerm: mobileTabTermEl,
  tabEditor: mobileTabEditorEl,
  onChange: () => fitTerm(),
});
/* Open documents do not survive a reload, so a saved mobile editor view
 * cannot be shown until a document arrives. */
if (mobile && mobile.current() === 'editor') mobile.show('term');

function paintLayoutBtn() {
  if (!layoutBtnEl || !split) return;
  const hidden = split.isCollapsed();
  layoutBtnEl.textContent = 'editor: ' + (hidden ? 'off' : 'on');
  layoutBtnEl.setAttribute('aria-pressed', hidden ? 'true' : 'false');
  layoutBtnEl.title = hidden ? 'Show the editor pane' : 'Hide the editor pane';
}
paintLayoutBtn();
if (layoutBtnEl) {
  layoutBtnEl.addEventListener('click', () => {
    if (!split) return;
    split.setCollapsed(!split.isCollapsed());
    paintLayoutBtn();
    fitTerm();
  });
}

function paintCrt() {
  const on = !!(crt && crt.enabled);
  document.body.classList.toggle('crt-on', on);
  if (crtEl) {
    crtEl.classList.toggle('on', on);
    crtEl.textContent = on ? 'CRT' : 'flat';
  }
  canvas.style.imageRendering = on ? 'auto' : 'pixelated';
  if (on && crt && term) {
    try { crt.blit(canvas, crtOut); }
    catch (err) {
      /* On first failure: disable and persist so the next page load
       * doesn't retry a GPU the device can't allocate for (common
       * on budget mobile). Loud console.error so the issue is
       * visible when the user opens devtools. */
      console.error('[eigenmoo] CRT shader disabled after blit failure', err);
      crt.enabled = false;
      try { persistCrt(); } catch { /* ignore */ }
      document.body.classList.remove('crt-on');
      if (crtEl) {
        crtEl.classList.remove('on');
        crtEl.textContent = 'flat';
      }
    }
  }
}

function persistCrt() {
  if (crt) saveCrtPrefs(crt.snapshot());
}

/* Terminal → VM byte stream. Covers special-key VT sequences the user
 * typed (F-keys, Ctrl+arrow, SGR mouse reports), bracketed-paste runs,
 * and anything else the C side emits as SP_EV_DATA. Decoded from UTF-8
 * because the C side only knows bytes. */
function routeInputBytes(bytes) {
  if (!bytes || !bytes.length || !wasmLive || !Module) return;
  let s;
  try { s = new TextDecoder('utf-8').decode(bytes); }
  catch (err) { console.error('[eigenmoo] decode input', err); return; }
  withWasm('input', () => {
    Module.ccall('eigen_input', null, ['string'], [s]);
  });
}

/* Page-wide theming: one .tmTheme XML drives the terminal palette, the
 * editor theme (once it's mounted), AND the chrome variables consumed by
 * index.html's CSS. See web/theme.md for the ANSI synthesis table. */
let themeSlug = DEFAULT_THEME_SLUG;
try {
  const saved = localStorage.getItem('eigenmoo.theme');
  if (saved) themeSlug = migrateLegacyThemePref(saved);
} catch { /* ignore */ }
let mcsModule = null;     /* resolved lazily — Phase D imports it for the editor */
let editorCtl = null;     /* set by editor-pane.js when the editor mounts */
let currentThemeXml = null;

async function ensureMcsLoaded() {
  if (mcsModule) return mcsModule;
  try { mcsModule = await import('./vendor/mcs/mcs.mjs'); }
  catch (err) { console.warn('[eigenmoo] mcs bundle missing', err); return null; }
  return mcsModule;
}

async function applyThemeBySlug(slug) {
  const switching = term && currentThemeXml && slug !== themeSlug;
  themeSlug = slug;
  try { localStorage.setItem('eigenmoo.theme', slug); } catch { /* ignore */ }
  try {
    const [xml, mcs] = await Promise.all([loadThemeByName(slug), ensureMcsLoaded()]);
    if (!mcs) return;
    currentThemeXml = xml;
    const painted = applyPageTheme({ xml, host: term, editor: editorCtl, mcs });
    /* Spiritty cells store absolute RGB resolved at parse time, so the
     * new palette only affects new output. Restyle the existing buffer
     * by clearing and replaying the last ~50 KB of the transcript —
     * enough to cover the visible scrollback without choking on hours
     * of history. The new palette applies to the replayed bytes. */
    if (switching) restyleTerminalBuffer(painted);
  } catch (err) { console.error('[eigenmoo] applyThemeBySlug', err); }
}

function restyleTerminalBuffer(painted) {
  if (!term) return;
  const replay = transcript.length > 50000
    ? transcript.slice(transcript.length - 50000)
    : transcript;
  try {
    /* Prepend OSC 10 (default fg) + OSC 11 (default bg) so the
     * subsequent 2J erase uses the NEW theme's bg, not the stale one
     * stored on the renderer side. The ST terminator (ESC \) is more
     * widely supported than BEL on strict parsers. */
    let prefix = '';
    if (painted?.bg) prefix += '\x1b]11;' + painted.bg + '\x1b\\';
    if (painted?.fg) prefix += '\x1b]10;' + painted.fg + '\x1b\\';
    /* 2J clears the viewport, 3J wipes scrollback, H homes the cursor.
     * DECSTBM stays intact; we clear promptRows so the prompt row gets
     * re-emitted on the next editorEcho. */
    term.write(new TextEncoder().encode(prefix + '\x1b[2J\x1b[3J\x1b[H'));
    if (replay) term.write(new TextEncoder().encode(toVT(replay)));
    mooRow = term.handle.rows() - 2;
    mooCol = 0;
    promptRows = 0;
    if (!panicked) editorEcho();
  } catch (err) { console.error('[eigenmoo] restyle', err); }
}

async function bootSpiritty() {
  const est = estimateCell(fontPx);
  const { cols, rows } = sizeCanvas(canvas, wrap, est.w, est.h);
  const host = await SpirittyHost.create({
    canvas,
    options: { cols, rows, fontSize: fontPx, fontFamily: 'IBM Plex Mono' },
  });
  if (fontPx !== 16) host.loadFont(null, fontPx);
  attachPointer(host);
  host.onInput = routeInputBytes;
  host.onTitle = (text) => {
    document.title = text ? 'EigenMOO — ' + text : 'EigenMOO';
  };
  host.onBell = () => {
    /* One-frame border flash on the terminal frame (overflow:hidden on the
     * frame would clip any shadow applied to the canvas itself). */
    const frame = document.getElementById('term-frame');
    if (!frame) return;
    frame.style.boxShadow = '0 0 0 2px #e8c07a, 0 28px 80px rgba(0,0,0,0.55), inset 0 0 90px rgba(255,170,70,0.035)';
    setTimeout(() => { frame.style.boxShadow = ''; }, 120);
  };
  /* OSC 52 (set clipboard). The terminal has already base64-decoded and
   * validated the payload; our job is to hand it to the system clipboard.
   * Target 'p' is the X11 PRIMARY selection; the web clipboard API only
   * has one buffer so we treat all non-query targets the same. */
  host.onClipboard = (text, _targets) => {
    if (!text) return;
    if (!navigator.clipboard || !navigator.clipboard.writeText) {
      console.warn('[eigenmoo] OSC 52: no clipboard API; dropping');
      return;
    }
    navigator.clipboard.writeText(text).catch((err) => {
      /* Write can reject if the document isn't focused or the browser
       * requires a user gesture — both are normal; log and move on. */
      console.warn('[eigenmoo] OSC 52 write refused', err);
    });
  };
  /* Canvas keyboard lane. The canvas has tabindex=0 so it can hold focus;
   * when it does, typed keys route through spiritty → onInput → the VM
   * for curses-style TUI apps. The visible <input id="cmd"> keeps its
   * line-buffered form-submit path untouched — attaching the terminal
   * keyboard to cmdEl would have attachKeyboard's own preventDefault
   * swallow Enter/Backspace/arrows before the form could see them, which
   * is exactly how PR 3 shipped. */
  host.attachKeyboard(canvas);
  host.onFrame = () => { if (crt && crt.enabled) paintCrt(); };
  host.start();
  /* Apply the current Rainglow theme once the host is live. The call is
   * async because it loads an XML file + lazy-imports the mcs bundle for
   * the CM6 theme converter; fire-and-forget is fine, we don't gate the
   * boot on it. */
  void applyThemeBySlug(themeSlug);
  new ResizeObserver(() => fitTerm()).observe(wrap);
  return host;
}

function editorHistoryUp() {
  if (!history.length) return;
  if (histIdx < 0) histIdx = history.length;
  histIdx = Math.max(0, histIdx - 1);
  cmdEl.value = history[histIdx] || '';
  cmdEl.setSelectionRange(cmdEl.value.length, cmdEl.value.length);
  editorEcho();
}

function editorHistoryDown() {
  if (histIdx < 0) return;
  histIdx += 1;
  if (histIdx >= history.length) {
    histIdx = -1;
    cmdEl.value = '';
  } else {
    cmdEl.value = history[histIdx];
  }
  cmdEl.setSelectionRange(cmdEl.value.length, cmdEl.value.length);
  editorEcho();
}

cmdEl.addEventListener('keydown', (ev) => {
  if (ev.key === 'Enter') {
    ev.preventDefault();
    editorSubmit();
    return;
  }
  if (ev.key === 'ArrowUp') { ev.preventDefault(); editorHistoryUp(); return; }
  if (ev.key === 'ArrowDown') { ev.preventDefault(); editorHistoryDown(); return; }
  if (ev.key === 'c' && ev.ctrlKey && !ev.altKey && !ev.metaKey) {
    if (cmdEl.selectionStart !== cmdEl.selectionEnd) return;
    /* Ctrl-C: if the terminal has a drag-selection, copy it; else
     * clear the current prompt line. */
    const sel = term && term.selectionText && term.selectionText();
    if (sel && sel.length > 0 && navigator.clipboard) {
      ev.preventDefault();
      void navigator.clipboard.writeText(sel).catch(() => { /* ignore */ });
      return;
    }
    ev.preventDefault();
    cmdEl.value = '';
    histIdx = -1;
    editorEcho();
    return;
  }
  if (ev.key === 'u' && ev.ctrlKey && !ev.altKey && !ev.metaKey) {
    ev.preventDefault();
    cmdEl.value = '';
    editorEcho();
    return;
  }
  if (ev.key === 'w' && ev.ctrlKey && !ev.altKey && !ev.metaKey) {
    ev.preventDefault();
    cmdEl.value = cmdEl.value.replace(/\s*\S+$/, '');
    editorEcho();
    return;
  }
  /* Everything else (printable, Backspace, Delete, arrows for cursor
   * movement, Home/End) falls through to the native input; we repaint
   * in the 'input' and 'keyup' listeners below. */
});
cmdEl.addEventListener('input', () => editorEcho());
cmdEl.addEventListener('keyup', (ev) => {
  /* Cursor-moving keys don't fire 'input' because they don't change
   * .value — repaint so the terminal cursor tracks. */
  if (ev.key === 'ArrowLeft' || ev.key === 'ArrowRight' ||
      ev.key === 'Home' || ev.key === 'End') {
    editorEcho();
  }
});

/* Any stray keypress outside #cmd (toolbar had focus, user clicked
 * nowhere) refocuses the sink. Keeps typing-just-works even when the
 * user wandered off. */
document.addEventListener('keydown', (ev) => {
  if (ev.target === cmdEl) return;
  if (ev.target && ev.target.closest &&
      (ev.target.closest('#crt-panel') || ev.target.closest('#bar') ||
       ev.target.matches('input, select, textarea, button')))
    return;
  if (ev.metaKey || ev.ctrlKey || ev.altKey) return;
  if (ev.key.length !== 1 && !['Backspace','Enter','ArrowUp','ArrowDown'].includes(ev.key)) return;
  cmdEl.focus();
});

Object.defineProperty(window, '__eigenLog', {
  get() { return transcript; },
  configurable: true,
});
window.__eigenSend = (line) => editorSubmit(String(line ?? ''));
/* Test hook: shove bytes into the same path a real MOO notify takes
 * (OOB stripping + MCP + legacy-edit + terminal write). Production
 * code never calls this. */
window.__eigenNotify = (bytes) => write(String(bytes ?? ''));
window.__eigenConsole = 'log';

if (crt && crtPanelEl) {
  mountCrtPanel(crtPanelEl, crt, () => { persistCrt(); paintCrt(); });
}
if (crtEl) {
  crtEl.addEventListener('click', () => {
    if (!crt) return;
    crt.enabled = !crt.enabled;
    persistCrt();
    paintCrt();
  });
}

const themePickerEl = document.getElementById('theme-picker');

async function populateThemePicker() {
  if (!themePickerEl) return;
  let index;
  try { index = await loadThemesIndex(); }
  catch (err) { console.error('[eigenmoo] themes index', err); return; }
  /* Build an <optgroup>-per-family dropdown so 326 entries stay browsable. */
  const byFamily = new Map();
  for (const entry of index) {
    if (!byFamily.has(entry.family)) byFamily.set(entry.family, []);
    byFamily.get(entry.family).push(entry);
  }
  const frag = document.createDocumentFragment();
  for (const [family, entries] of Array.from(byFamily).sort((a, b) => a[0].localeCompare(b[0]))) {
    const group = document.createElement('optgroup');
    group.label = family;
    /* Order variants: dark (unnamed), Contrast, Light. */
    const order = (v) => v === '' ? 0 : v === 'Contrast' ? 1 : 2;
    for (const e of entries.sort((a, b) => order(a.variant) - order(b.variant))) {
      const opt = document.createElement('option');
      opt.value = e.slug;
      opt.textContent = e.variant ? family + ' (' + e.variant + ')' : family;
      group.appendChild(opt);
    }
    frag.appendChild(group);
  }
  themePickerEl.replaceChildren(frag);
  /* Fall back to the default slug if the saved one isn't in the index
   * (someone deleted a .tmTheme since last session). */
  if (!index.some((e) => e.slug === themeSlug)) themeSlug = DEFAULT_THEME_SLUG;
  themePickerEl.value = themeSlug;
  themePickerEl.addEventListener('change', () => {
    void applyThemeBySlug(themePickerEl.value);
  });
}
if (crtTuneEl && crtPanelEl) {
  crtTuneEl.addEventListener('click', () => {
    crtPanelEl.classList.toggle('open');
  });
}

/* Settings drawer: slide-in panel holding theme + display + status. */
function setSettingsOpen(open) {
  document.body.classList.toggle('settings-open', !!open);
  if (gearBtnEl) {
    gearBtnEl.classList.toggle('on', !!open);
    gearBtnEl.setAttribute('aria-expanded', open ? 'true' : 'false');
  }
}
if (gearBtnEl) {
  gearBtnEl.addEventListener('click', () => {
    setSettingsOpen(!document.body.classList.contains('settings-open'));
  });
}
if (settingsCloseEl) settingsCloseEl.addEventListener('click', () => setSettingsOpen(false));
if (settingsScrimEl) settingsScrimEl.addEventListener('click', () => setSettingsOpen(false));
document.addEventListener('keydown', (ev) => {
  if (ev.key === 'Escape' && document.body.classList.contains('settings-open')) {
    setSettingsOpen(false);
  }
});
/* Populate the theme dropdown eagerly (326 entries, single JSON fetch) and
 * paint the chrome variables right away so the page retints even if
 * Spiritty boot ends up on the #log fallback. The host palette update
 * still waits for Spiritty — see bootSpiritty. */
void populateThemePicker();
void applyThemeBySlug(themeSlug);

/* Mount the editor pane. Its API is exposed as window.__eigenEditor so
 * MCP (Phase E) and smokes (Phase G) can drive it, and the controller
 * gets fed back to theme.js so Rainglow's CM6 extension applies. */
let editorPane = null;
(async () => {
  try {
    editorPane = await initEditorPane({
      mountEl: editorMountEl,
      tabsEl: editorTabsEl,
      statusEl: editorStatusEl,
      saveBtn: editorSaveBtnEl,
      closeBtn: editorCloseBtnEl,
      onTabsChange: (count) => {
        document.body.classList.toggle('editor-empty', count === 0);
        if (count === 0 && mobile?.current() === 'editor') mobile.show('term');
        requestAnimationFrame(() => fitTerm());
      },
      onExpandPane: () => {
        if (split && split.isCollapsed()) {
          split.setCollapsed(false);
          paintLayoutBtn();
          fitTerm();
        }
      },
      onMobileSwitchToEditor: () => {
        if (mobile && matchMedia('(max-width: 800px), (pointer: coarse)').matches) {
          mobile.show('editor');
        }
      },
    });
    editorCtl = editorPane.controller;
    editorCtl.setOption('fontSize', editorFontPx);
    window.__eigenEditor = editorPane;
    /* Drain any simpleedit.content frames that arrived before the pane
     * was ready. First-connect handshake order in the wild is: MCP
     * hello → negotiate → user hits @edit → content frame; if the user
     * is quick, that chain can race the editor's lazy mount. */
    while (pendingSimpleEdits.length) {
      openSimpleEdit(pendingSimpleEdits.shift());
    }
    /* Re-apply the current theme now that the editor controller exists —
     * this picks up its themeExtension and paints the CM6 panel. */
    if (currentThemeXml) {
      const mcs = await ensureMcsLoaded();
      if (mcs) applyPageTheme({ xml: currentThemeXml, host: term,
                                editor: editorCtl, mcs });
    }
  } catch (err) {
    console.error('[eigenmoo] editor pane boot', err);
    if (editorMountEl) editorMountEl.textContent = 'Editor unavailable: ' +
      (err && err.message ? err.message : err);
  }
})();

try {
  document.body.classList.add('gpu');
  await new Promise((r) => requestAnimationFrame(r));
  term = await bootSpiritty();
  window.__eigenConsole = 'escapade';
  window.__eigenTerm = term;
  fitTerm();
  paintCrt();
  hostLog('ESCapade GPU console', term.version());
  cmdEl.focus();
} catch (err) {
  console.warn('ESCapade unavailable, using text console', err);
  document.body.classList.remove('gpu');
  window.__eigenConsole = 'log';
  term = null;
  write('ESCapade GPU console unavailable (' + (err && err.message ? err.message : err) + ').\r\nText console active.\r\n');
}

hostLog('loading EigenMOO');

Module = await createEigenMOO({
  onNotify(t) {
    try { write(t); }
    catch (err) { console.error('[eigenmoo] onNotify', err); }
  },
  onPanic(msg) { showPanic(msg); },
  print(s) { console.log(s); },
  printErr(s) { console.warn(s); },
});
/* Exposed for smoke tests that need to spy on wasm calls; the production
 * UI never reaches for it. */
window.__eigenModule = Module;

let saved = null;
if (!fresh && !persistOff)
  saved = await persist.load(dbSpec);

const fetchUrl = resolveDbUrl(dbSpec);

function startCore(bytes) {
  const ptr = Module._malloc(bytes.length);
  Module.HEAPU8.set(bytes, ptr);
  const rc = Module._eigen_start(ptr, bytes.length);
  Module._free(ptr);
  return rc;
}

async function fetchCore() {
  hostLog('loading database', fetchUrl);
  const res = await fetch(fetchUrl);
  if (!res.ok) { write('fetch failed: ' + res.status + ' ' + fetchUrl + '\r\n'); throw new Error('db'); }
  const bytes = new Uint8Array(await res.arrayBuffer());
  hostLog('loaded', bytes.length, 'bytes from', fetchUrl);
  return bytes;
}

let db;
let restored = false;
if (!fresh && saved?.core) {
  db = saved.core;
  hostLog('restored', saved.url || dbSpec, 'from', saved.backend, db.length, 'bytes');
  appendTranscript('restored ' + (saved.url || dbSpec) + ' from ' + saved.backend +
    ' (' + db.length + ' bytes)\n');
  restored = true;
} else {
  db = await fetchCore();
}

let rc = startCore(db);
if (rc !== 0 && restored) {
  hostLog('restored snapshot failed, loading original', fetchUrl);
  appendTranscript('restored snapshot failed; loading original database\n');
  saved = null;
  restored = false;
  db = await fetchCore();
  rc = startCore(db);
}
if (rc !== 0) { write('eigen_start failed: ' + rc + '\r\n'); throw new Error('start'); }
fitTerm();
try {
  if (!fresh && saved?.files) restoreFilesToFS(Module.FS, saved.files);
} catch (err) {
  hostLog('file restore failed', err && err.message ? err.message : err);
}

let persistName = persistOff ? 'off' : (persist.available ? 'pending' : 'none');
persistEl.textContent = persistName;
persistEl.className = persistName === 'none' || persistName === 'off' ? '' : 'ok';

let checkpointInFlight = false;
async function runCheckpoint() {
  if (!wasmLive || checkpointInFlight) return -1;
  checkpointInFlight = true;
  let size = -1;
  try {
    withWasm('checkpoint', () => { size = Module._eigen_checkpoint(); });
  } finally {
    checkpointInFlight = false;
  }
  return size;
}

async function checkpoint() {
  if (persistOff) return;
  const size = await runCheckpoint();
  if (size < 0) return;
  const snap = snapshotFromFS(Module.FS);
  snap.url = dbSpec;
  const backend = await persist.save(snap);
  if (backend) {
    persistName = backend;
    persistEl.textContent = backend;
    persistEl.className = 'ok';
  }
}
window.__eigenCheckpoint = checkpoint;

function pad2(n) { return (n < 10 ? '0' : '') + n; }
function stampNow() {
  const d = new Date();
  return d.getFullYear() + pad2(d.getMonth() + 1) + pad2(d.getDate()) + '-' +
         pad2(d.getHours()) + pad2(d.getMinutes()) + pad2(d.getSeconds());
}

async function saveDb() {
  const btn = document.getElementById('save-db');
  if (btn) btn.disabled = true;
  try {
    const size = await runCheckpoint();
    if (size < 0) {
      write('\r\n*** save .db: checkpoint failed\r\n');
      return;
    }
    const bytes = Module.FS.readFile('/core.db');
    const blob = new Blob([bytes], { type: 'application/octet-stream' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'core-' + stampNow() + '.db';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 10000);
    hostLog('saved core-' + stampNow() + '.db (' + size + ' bytes)');
  } catch (err) {
    console.error('[eigenmoo] saveDb', err);
    write('\r\n*** save .db: ' + (err && err.message ? err.message : err) + '\r\n');
  } finally {
    if (btn) btn.disabled = false;
  }
}
window.__eigenSaveDb = saveDb;
document.getElementById('save-db')?.addEventListener('click', saveDb);

function pump() {
  if (!wasmLive) return;
  withWasm('pump', () => { Module._eigen_pump(0); });
  if (wasmLive) requestAnimationFrame(pump);
}
for (let i = 0; i < 12; i++) {
  if (!wasmLive) break;
  withWasm('pump', () => { Module._eigen_pump(0); });
}
requestAnimationFrame(pump);
if (!persistOff) await checkpoint();

window.__eigenReady = true;
hostLog('ready. telnet loopback is live; ;expr is wizard eval after login.');
hostLog('curl() uses window.fetch. fileio uses MEMFS /files (persisted).');
hostLog('?db=gh:user/repo@ref/path.db  ?fresh=1 skips a saved world.  ?shader=0 disables CRT.');
cmdEl.focus();
/* Paint the initial prompt line — the MOO welcome has already printed
 * via onNotify's write() path, which redraws the prompt after itself,
 * but if no welcome text arrived the prompt wouldn't have shown yet. */
if (term) editorEcho();
setInterval(checkpoint, 30000);
addEventListener('pagehide', () => { checkpoint(); });
addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') checkpoint();
});
