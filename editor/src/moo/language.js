import { StreamLanguage, LanguageSupport } from "@codemirror/language";
import { snippetCompletion } from "@codemirror/autocomplete";
import { tags } from "@lezer/highlight";
import { BUILTINS, BUILTIN_MAP } from "./builtins.js";

export const MOO_KEYWORDS = [
  "if", "else", "elseif", "endif", "for", "in", "endfor", "while",
  "endwhile", "fork", "endfork", "try", "except", "finally", "endtry",
  "ANY", "break", "continue", "return", "yield"
];

export const MOO_ERRORS = [
  "E_NONE", "E_TYPE", "E_DIV", "E_PERM", "E_PROPNF", "E_VERBNF",
  "E_VARNF", "E_INVIND", "E_RECMOVE", "E_MAXREC", "E_RANGE", "E_ARGS",
  "E_NACC", "E_INVARG", "E_QUOTA", "E_FLOAT", "E_FILE", "E_EXEC", "E_INTRPT"
];

const TYPE_CONSTANTS = new Set([
  "true", "false", "INT", "OBJ", "STR", "ERR", "LIST", "FLOAT", "MAP",
  "SET", "BOOL", "COMPLEX", "BIGINT", "CALL"
]);
const KEYWORD_SET = new Set(MOO_KEYWORDS);
const ERROR_SET = new Set(MOO_ERRORS);
const VERB_VARIABLES = new Set([
  "this", "player", "caller", "callers", "args", "argstr", "verb", "dobj",
  "dobjstr", "prepstr", "iobj", "iobjstr", "vloc", "owner", "programmer"
]);

const tokenTable = {
  mooKeyword: tags.keyword,
  mooBuiltin: tags.function(tags.variableName),
  mooVerb: tags.function(tags.propertyName),
  mooProperty: tags.propertyName,
  mooError: tags.className,
  mooObject: tags.namespace,
  mooConstant: tags.atom,
  mooVariable: tags.special(tags.variableName),
  mooOperator: tags.operator,
  mooNumber: tags.number,
  mooString: tags.string,
  mooComment: tags.comment,
  mooEscape: tags.escape
};

/** CodeMirror stream parser matching the EigenMOO lexer, including extensions. */
export const mooStreamLanguage = StreamLanguage.define({
  name: "moo",
  startState: () => ({ blockComment: false, member: null }),
  tokenTable,
  token(stream, state) {
    if (state.blockComment) {
      while (!stream.eol()) {
        if (stream.match("*/")) {
          state.blockComment = false;
          break;
        }
        stream.next();
      }
      return "mooComment";
    }
    if (stream.eatSpace()) return null;
    if (stream.match("//")) {
      stream.skipToEnd();
      return "mooComment";
    }
    if (stream.match("/*")) {
      state.blockComment = true;
      while (!stream.eol()) {
        if (stream.match("*/")) {
          state.blockComment = false;
          break;
        }
        stream.next();
      }
      return "mooComment";
    }
    if (stream.peek() === '"') {
      stream.next();
      let escaped = false;
      while (!stream.eol()) {
        const char = stream.next();
        if (char === '"' && !escaped) break;
        escaped = char === "\\" && !escaped;
        if (char !== "\\") escaped = false;
      }
      state.member = null;
      return "mooString";
    }
    if (stream.match(/^#-?\d+/)) {
      state.member = null;
      return "mooObject";
    }
    if (stream.match(/^(?:\d+\.\d+|\d+)(?:[eE][+-]?\d+)?/)) {
      state.member = null;
      return "mooNumber";
    }
    if (stream.match(/^\$[A-Za-z_]\w*/)) {
      state.member = null;
      return "mooVariable";
    }
    if (stream.match(/^[A-Za-z_]\w*/)) {
      const word = stream.current();
      const member = state.member;
      state.member = null;
      if (member === "verb") return "mooVerb";
      if (member === "property") return "mooProperty";
      if (KEYWORD_SET.has(word)) return "mooKeyword";
      if (ERROR_SET.has(word)) return "mooError";
      if (TYPE_CONSTANTS.has(word)) return "mooConstant";
      if (VERB_VARIABLES.has(word)) return "mooVariable";
      if (BUILTIN_MAP.has(word)) return "mooBuiltin";
      return "variableName";
    }
    if (stream.match("::") || stream.match(":")) {
      state.member = "verb";
      return "mooOperator";
    }
    if (stream.match(".")) {
      state.member = "property";
      return "mooOperator";
    }
    state.member = null;
    if (stream.match(/^(?:->|=>|==|!=|<=|>=|&&|\|\||<<|>>|&\.|\|\.|\.\.)/)) {
      return "mooOperator";
    }
    if (stream.match(/^[+\-*\/%^=<>!~?@`|&;,.]/)) return "mooOperator";
    stream.next();
    return null;
  },
  languageData: {
    name: "moo",
    commentTokens: { line: "//", block: { open: "/*", close: "*/" } },
    closeBrackets: { brackets: ["(", "[", "{", '"'] },
    indentOnInput: /^\s*(?:endif|endfor|endwhile|endfork|endtry|else|elseif|except|finally|[}\])])$/
  }
});

const COMMON_DOCS = {
  notify: "Send text to a player connection: notify(player, message).",
  move: "Move an object to a destination, invoking the usual movement verbs.",
  player: "The current player object in a verb invocation.",
  length: "Return the length of a string, list, map, set, or binary string.",
  match: "Match a pattern against a subject and return match information.",
  substitute: "Substitute a template using the result of match or rmatch.",
  eval: "Compile and evaluate MOO source in the current task context.",
  suspend: "Suspend the current task, optionally for a number of seconds.",
  callers: "Return the current verb-call stack.",
  raise: "Raise a MOO error value.",
  tostr: "Convert values to their string representation.",
  toliteral: "Convert a value to MOO source literal syntax.",
  typeof: "Return the runtime type code for a value.",
  valid: "Test whether an object number refers to a valid object.",
  children: "List objects whose parent is the supplied object.",
  setadd: "Add an element to a list-backed set if it is not already present.",
  listappend: "Append a value to a list and return the resulting list.",
  sqlite_query: "Run a parameterized SQLite query on an open database handle."
};

const COMMON_PROPERTIES = [
  "name", "aliases", "description", "owner", "location", "contents", "wizard",
  "programmer", "player", "readable", "writable", "key", "password", "last_connected"
];
const COMMON_VERBS = [
  "tell", "notify", "announce", "announce_all", "moveto", "accept", "look_self",
  "look", "examine", "isa", "respond_to", "do_login_command", "server_started"
];

function signature(builtin) {
  const count = builtin.max < 0 ? `${builtin.min}+` : builtin.min === builtin.max ? `${builtin.min}` : `${builtin.min}–${builtin.max}`;
  return `${count} arg${builtin.max === 1 ? "" : "s"} · ${builtin.domain}`;
}

/** Completion source with server builtins, local identifiers, and MOO snippets. */
export function mooCompletionSource(context) {
  const member = context.matchBefore(/([.:])([A-Za-z_]\w*)?$/);
  if (member) {
    const offset = member.text.startsWith(member.text[0]) ? 1 : 0;
    const from = member.from + offset;
    const values = member.text[0] === "." ? COMMON_PROPERTIES : COMMON_VERBS;
    return {
      from,
      options: values.map((label) => ({ label, type: member.text[0] === "." ? "property" : "function" })),
      validFor: /^[A-Za-z_]\w*$/
    };
  }
  const word = context.matchBefore(/[#$]?[A-Za-z_]\w*$/);
  if (!word || (word.from === word.to && !context.explicit)) return null;

  const locals = new Set();
  const source = context.state.doc.sliceString(0, Math.min(context.state.doc.length, 60000));
  for (const match of source.matchAll(/(?<![.:$#])\b([a-zA-Z_]\w*)\b/g)) {
    if (!KEYWORD_SET.has(match[1]) && !BUILTIN_MAP.has(match[1])) locals.add(match[1]);
  }

  const options = BUILTINS.map((builtin) => ({
    label: builtin.name,
    type: "function",
    detail: signature(builtin),
    info: COMMON_DOCS[builtin.name] || `EigenMOO builtin registered by ${builtin.domain}.c. ${signature(builtin)}.`,
    boost: COMMON_DOCS[builtin.name] ? 2 : 0
  }));
  options.push(...MOO_ERRORS.map((label) => ({ label, type: "constant", detail: "MOO error" })));
  options.push(...[...locals].slice(0, 300).map((label) => ({ label, type: "variable", detail: "in document", boost: 1 })));
  options.push(...[...VERB_VARIABLES].map((label) => ({ label, type: "variable", detail: "verb variable" })));
  options.push(
    snippetCompletion("if (${1:condition})\n  ${2}\nendif", { label: "if … endif", type: "keyword", detail: "conditional block" }),
    snippetCompletion("for ${1:item} in (${2:items})\n  ${3}\nendfor", { label: "for … endfor", type: "keyword", detail: "iteration block" }),
    snippetCompletion("while (${1:condition})\n  ${2}\nendwhile", { label: "while … endwhile", type: "keyword", detail: "loop block" }),
    snippetCompletion("fork (${1:seconds})\n  ${2}\nendfork", { label: "fork … endfork", type: "keyword", detail: "background task" }),
    snippetCompletion("try\n  ${1}\nexcept ${2:error} (${3:codes})\n  ${4}\nendtry", { label: "try … endtry", type: "keyword", detail: "exception block" })
  );
  return { from: word.from, options, validFor: /^[#$]?[A-Za-z_]\w*$/ };
}

/** Complete language support, suitable for LanguageSupport composition. */
export function mooLanguage() {
  return new LanguageSupport(mooStreamLanguage);
}
