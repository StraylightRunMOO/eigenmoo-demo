import React, { useEffect, useRef } from "react";
import { createUseStyles } from "react-jss";
import { createMooEditor } from "../moo/editor.js";

const useStyles = createUseStyles({
  root: {
    position: "relative",
    display: "flex",
    flexDirection: "column",
    width: "100%",
    height: "100%",
    minWidth: 0,
    minHeight: 180,
    overflow: "hidden",
    containerType: "size",
    "& .cm-editor": { flex: 1, minHeight: 0 },
    "& .cm-scroller": { minWidth: 0 }
  }
});

/**
 * React/Preact-compatible controlled MOO editor.
 * React is aliased to preact/compat in the supplied esbuild configuration.
 * Styling is scoped with react-jss; no global component CSS is required.
 */
export function MooEditor({ value = "", onChange, onDiagnostics, onReady, options = {}, className = "" }) {
  const hostRef = useRef(null);
  const controllerRef = useRef(null);
  const callbacksRef = useRef({ onChange, onDiagnostics, onReady });
  const optionsRef = useRef(options);
  callbacksRef.current = { onChange, onDiagnostics, onReady };
  optionsRef.current = options;
  const classes = useStyles();

  useEffect(() => {
    const controller = createMooEditor(hostRef.current, {
      ...optionsRef.current,
      doc: value,
      onChange: (source, update) => callbacksRef.current.onChange?.(source, update),
      onDiagnostics: (items, view) => callbacksRef.current.onDiagnostics?.(items, view)
    });
    controllerRef.current = controller;
    callbacksRef.current.onReady?.(controller);
    return () => {
      controller.destroy();
      controllerRef.current = null;
    };
  }, []);

  useEffect(() => {
    if (controllerRef.current && value !== controllerRef.current.getValue()) controllerRef.current.setValue(value);
  }, [value]);

  useEffect(() => {
    controllerRef.current?.setOptions(options);
  }, [options]);

  return <div ref={hostRef} className={`${classes.root} ${className}`} data-testid="moo-react-editor" />;
}
