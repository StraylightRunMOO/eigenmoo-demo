import { render } from "preact";
import React, { useMemo, useState } from "react";
import { createUseStyles } from "react-jss";
import { MooEditor } from "../component/MooEditor.jsx";
import { MOO_EXAMPLES, PREACT_USAGE } from "./examples.js";

const useStyles = createUseStyles({
  demo: { display: "grid", gridTemplateRows: "auto minmax(320px, 1fr)", height: "100%", minHeight: 0 },
  toolbar: {
    display: "flex", alignItems: "center", flexWrap: "wrap", gap: 12, padding: "12px 16px",
    borderBottom: "1px solid #2b332c", background: "#151915", fontSize: 13,
    "& label": { display: "inline-flex", alignItems: "center", gap: 7, minHeight: 36 },
    "& select": { minHeight: 34 }
  },
  title: { color: "#c8ff00", fontFamily: '"IBM Plex Mono", monospace', fontWeight: 600, marginRight: "auto" },
  body: { display: "grid", gridTemplateColumns: "minmax(0, 1fr) minmax(300px, .7fr)", minHeight: 0 },
  editorPane: { minWidth: 0, minHeight: 0, borderRight: "1px solid #2b332c" },
  codePane: { overflow: "auto", padding: 20, background: "#0d100d" },
  heading: { margin: "0 0 12px", fontSize: 14, color: "#e6e9e3" },
  code: { margin: 0, whiteSpace: "pre-wrap", wordBreak: "break-word", font: '12px/1.7 "IBM Plex Mono", monospace', color: "#aab8a6" },
  copy: { marginTop: 16 },
  status: { display: "flex", gap: 16, marginTop: 18, paddingTop: 14, borderTop: "1px solid #2b332c", color: "#9aa49a", fontSize: 12 },
  "@media (max-width: 900px)": {
    body: { gridTemplateColumns: "1fr", gridTemplateRows: "minmax(360px, 1fr) auto", overflow: "auto" },
    editorPane: { borderRight: 0, borderBottom: "1px solid #2b332c" },
    codePane: { overflow: "visible" }
  }
});

function Demo() {
  const classes = useStyles();
  const [value, setValue] = useState(MOO_EXAMPLES.room.code);
  const [theme, setTheme] = useState("dark");
  const [lineWrapping, setWrap] = useState(true);
  const [readOnly, setReadOnly] = useState(false);
  const [lineNumbers, setLineNumbers] = useState(true);
  const [diagnostics, setDiagnostics] = useState([]);
  const [copied, setCopied] = useState(false);
  const options = useMemo(() => ({ theme, lineWrapping, readOnly, lineNumbers, fontSize: 13 }), [theme, lineWrapping, readOnly, lineNumbers]);

  async function copyUsage() {
    await navigator.clipboard.writeText(PREACT_USAGE);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1600);
  }

  return <section className={classes.demo} aria-label="Preact and JSS component example">
    <div className={classes.toolbar}>
      <span className={classes.title}>Preact / react-jss</span>
      <label>Theme <select value={theme} onChange={(event) => setTheme(event.currentTarget.value)}>
        <option value="dark">MOO Dark</option><option value="light">MOO Light</option><option value="contrast">High Contrast</option>
      </select></label>
      <label><input type="checkbox" checked={lineNumbers} onChange={(event) => setLineNumbers(event.currentTarget.checked)} /> Line numbers</label>
      <label><input type="checkbox" checked={lineWrapping} onChange={(event) => setWrap(event.currentTarget.checked)} /> Wrap</label>
      <label><input type="checkbox" checked={readOnly} onChange={(event) => setReadOnly(event.currentTarget.checked)} /> Read only</label>
    </div>
    <div className={classes.body}>
      <div className={classes.editorPane}>
        <MooEditor value={value} onChange={setValue} onDiagnostics={setDiagnostics} options={options} />
      </div>
      <aside className={classes.codePane}>
        <h2 className={classes.heading}>Drop-in component</h2>
        <pre className={classes.code}><code>{PREACT_USAGE}</code></pre>
        <button className={`button secondary ${classes.copy}`} onClick={copyUsage}>{copied ? "Copied" : "Copy component example"}</button>
        <div className={classes.status}><span>{value.split("\n").length} lines</span><span>{diagnostics.length} diagnostics</span><span>{value.length} chars</span></div>
      </aside>
    </div>
  </section>;
}

export function mountPreactDemo(container) {
  render(<Demo />, container);
}
