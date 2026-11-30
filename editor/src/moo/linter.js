import { BUILTIN_MAP } from "./builtins.js";

const BLOCK_OPENERS = new Set(["if", "for", "while", "fork", "try"]);
const BLOCK_CLOSERS = new Map([
  ["endif", "if"], ["endfor", "for"], ["endwhile", "while"],
  ["endfork", "fork"], ["endtry", "try"]
]);
/* The backtick catch-expression `expr ! codes [=> default]' is a bracketed
 * form whose `codes` can itself be a comma-separated list, so treat it like
 * other delimiters: nested commas inside it must not be counted as
 * top-level arg separators of the enclosing call. */
const DELIMITERS = new Map([["(", ")"], ["[", "]"], ["{", "}"], ["`", "'"]]);
const CLOSER_TO_OPENER = new Map([...DELIMITERS].map(([open, close]) => [close, open]));
const WORD_START = /[A-Za-z_]/;
const WORD_PART = /[A-Za-z0-9_]/;

function scan(text) {
  const tokens = [];
  const lexical = [];
  let i = 0;
  while (i < text.length) {
    const char = text[i];
    if (/\s/.test(char)) { i += 1; continue; }
    const from = i;
    if (char === "/" && text[i + 1] === "/") {
      i += 2;
      while (i < text.length && text[i] !== "\n") i += 1;
      tokens.push({ type: "comment", from, to: i });
      continue;
    }
    if (char === "/" && text[i + 1] === "*") {
      i += 2;
      let closed = false;
      while (i < text.length) {
        if (text[i] === "*" && text[i + 1] === "/") { i += 2; closed = true; break; }
        i += 1;
      }
      tokens.push({ type: "comment", from, to: i });
      if (!closed) lexical.push({ from, to: Math.min(from + 2, text.length), message: "This block comment is never closed with '*/'." });
      continue;
    }
    if (char === '"') {
      i += 1;
      let closed = false;
      while (i < text.length) {
        if (text[i] === "\\") { i += Math.min(2, text.length - i); continue; }
        if (text[i] === '"') { i += 1; closed = true; break; }
        i += 1;
      }
      tokens.push({ type: "string", from, to: i });
      if (!closed) lexical.push({ from, to: Math.min(from + 1, text.length), message: "This string is never closed with a double quote." });
      continue;
    }
    if (char === "#") {
      i += 1;
      if (text[i] === "-") i += 1;
      const digits = i;
      while (/\d/.test(text[i] || "")) i += 1;
      if (digits === i) lexical.push({ from, to: i, message: "'#' must be followed by an object number, as in #123 or #-1." });
      tokens.push({ type: "object", from, to: i });
      continue;
    }
    if (WORD_START.test(char)) {
      i += 1;
      while (WORD_PART.test(text[i] || "")) i += 1;
      tokens.push({ type: "word", value: text.slice(from, i), from, to: i });
      continue;
    }
    if (/\d/.test(char)) {
      i += 1;
      while (/\d/.test(text[i] || "")) i += 1;
      if (text[i] === "." && /\d/.test(text[i + 1] || "")) {
        i += 1;
        while (/\d/.test(text[i] || "")) i += 1;
      }
      if (text[i] === "e" || text[i] === "E") {
        const exponent = i;
        i += 1;
        if (text[i] === "+" || text[i] === "-") i += 1;
        const digits = i;
        while (/\d/.test(text[i] || "")) i += 1;
        if (digits === i) lexical.push({ from: exponent, to: i, message: "Malformed floating-point exponent." });
      }
      tokens.push({ type: "number", from, to: i });
      continue;
    }
    const operator = ["->", "=>", "==", "!=", "<=", ">=", "&&", "||", "<<", ">>", "&.", "|.", "..", "::"].find((op) => text.startsWith(op, i));
    if (operator) i += operator.length;
    else i += 1;
    tokens.push({ type: "symbol", value: text.slice(from, i), from, to: i });
  }
  return { tokens, lexical };
}

function argumentCount(tokens, openIndex, closeIndex) {
  if (closeIndex === openIndex + 1) return 0;
  let count = 1;
  let nested = 0;
  for (let i = openIndex + 1; i < closeIndex; i += 1) {
    const value = tokens[i].value;
    if (DELIMITERS.has(value)) nested += 1;
    else if (CLOSER_TO_OPENER.has(value)) nested -= 1;
    else if (value === "," && nested === 0) count += 1;
  }
  return count;
}

/**
 * Lightweight editor diagnostics derived from EigenMOO lexer/parser rules.
 * It intentionally does not attempt type checking or server permission checks.
 */
export function lintMooText(text, options = {}) {
  const settings = { builtinArity: true, trailingWhitespace: false, ...options };
  const { tokens, lexical } = scan(text);
  const diagnostics = lexical.map((item) => ({ ...item, severity: "error", source: "moo-lexer" }));
  const delimiterStack = [];
  const blockStack = [];
  const pairs = new Map();

  tokens.forEach((token, index) => {
    token.index = index;
    if (DELIMITERS.has(token.value)) delimiterStack.push(token);
    if (CLOSER_TO_OPENER.has(token.value)) {
      const opener = delimiterStack.pop();
      if (!opener || opener.value !== CLOSER_TO_OPENER.get(token.value)) {
        diagnostics.push({ from: token.from, to: token.to, severity: "error", source: "moo-parser", message: `Unexpected '${token.value}' without a matching opener.` });
      } else {
        pairs.set(opener.index, token.index);
        pairs.set(token.index, opener.index);
      }
    }
    if (token.type !== "word") return;
    const word = token.value;
    if (BLOCK_OPENERS.has(word)) blockStack.push({ word, token, branch: null });
    if (BLOCK_CLOSERS.has(word)) {
      const expected = BLOCK_CLOSERS.get(word);
      const open = blockStack.pop();
      if (!open) diagnostics.push({ from: token.from, to: token.to, severity: "error", source: "moo-parser", message: `Unexpected '${word}' with no open '${expected}' block.` });
      else if (open.word !== expected) diagnostics.push({ from: token.from, to: token.to, severity: "error", source: "moo-parser", message: `'${word}' closes '${expected}', but the innermost open block is '${open.word}' on line ${open.token.line || "above"}.` });
    }
    if (["else", "elseif"].includes(word)) {
      const open = blockStack.at(-1);
      if (open?.word !== "if") diagnostics.push({ from: token.from, to: token.to, severity: "error", source: "moo-parser", message: `'${word}' is only valid inside an if block.` });
      else if (word === "else" && open.branch === "else") diagnostics.push({ from: token.from, to: token.to, severity: "error", source: "moo-parser", message: "An if block cannot contain more than one else branch." });
      else open.branch = word;
    }
    if (["except", "finally"].includes(word) && blockStack.at(-1)?.word !== "try") {
      diagnostics.push({ from: token.from, to: token.to, severity: "error", source: "moo-parser", message: `'${word}' is only valid inside a try block.` });
    }
  });

  for (const open of delimiterStack) {
    diagnostics.push({ from: open.from, to: open.to, severity: "error", source: "moo-parser", message: `Unclosed '${open.value}'; expected '${DELIMITERS.get(open.value)}'.` });
  }
  for (const open of blockStack) {
    const closer = [...BLOCK_CLOSERS].find(([, word]) => word === open.word)[0];
    diagnostics.push({ from: open.token.from, to: open.token.to, severity: "error", source: "moo-parser", message: `Unclosed '${open.word}' block; expected '${closer}'.` });
  }

  /* Assignment inside a conditional is an idiomatic MOO pattern (e.g.
   * `if (valid(x = foo()))`, `while (line = read()) ... endwhile`), so no
   * warning is raised for it. */

  tokens.forEach((token, index) => {
    if (!settings.builtinArity || token.type !== "word" || tokens[index + 1]?.value !== "(") return;
    const builtin = BUILTIN_MAP.get(token.value);
    const close = pairs.get(index + 1);
    if (!builtin || close === undefined) return;
    const count = argumentCount(tokens, index + 1, close);
    if (count < builtin.min || (builtin.max >= 0 && count > builtin.max)) {
      const expected = builtin.max < 0 ? `at least ${builtin.min}` : builtin.min === builtin.max ? `${builtin.min}` : `${builtin.min}–${builtin.max}`;
      diagnostics.push({ from: token.from, to: tokens[close].to, severity: "error", source: "moo-builtins", message: `${builtin.name}() expects ${expected} argument${builtin.max === 1 ? "" : "s"}; received ${count}.` });
    }
  });

  if (settings.trailingWhitespace) {
    for (const match of text.matchAll(/[\t ]+(?=\n|$)/g)) {
      diagnostics.push({ from: match.index, to: match.index + match[0].length, severity: "warning", source: "moo-style", message: "Trailing whitespace." });
    }
  }
  return diagnostics.sort((a, b) => a.from - b.from).slice(0, 200);
}

/** CodeMirror linter source: maps text offsets to precise document positions. */
export function mooLinterSource(view) {
  return lintMooText(view.state.doc.toString()).map((diagnostic) => ({
    ...diagnostic,
    from: Math.min(diagnostic.from, view.state.doc.length),
    to: Math.min(Math.max(diagnostic.to, diagnostic.from + 1), view.state.doc.length)
  }));
}
