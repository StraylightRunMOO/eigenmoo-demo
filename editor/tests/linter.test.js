import test from "node:test";
import assert from "node:assert/strict";
import { lintMooText } from "../src/moo/linter.js";
import { BUILTINS } from "../src/moo/builtins.js";

test("valid EigenMOO blocks and calls produce no diagnostics", () => {
  const source = `if (valid(player))\n  for item in (this.contents)\n    notify(player, item.name);\n  endfor\nendif\nroutes = ["north" -> #23];`;
  assert.deepEqual(lintMooText(source), []);
});

test("lexer catches unclosed strings and block comments", () => {
  const strings = lintMooText(`s = "open;`);
  const comments = lintMooText(`/* open`);
  assert.equal(strings.length, 1);
  assert.equal(comments.length, 1);
  assert.ok([...strings, ...comments].every((item) => item.severity === "error"));
});

test("parser catches block and delimiter mismatches", () => {
  const items = lintMooText(`if (valid(player))\n  x = {1, 2];\nendfor`);
  assert.ok(items.some((item) => item.message.includes("innermost open block")));
  assert.ok(items.some((item) => item.message.includes("Unexpected ']'")));
});

test("assignment in a condition is idiomatic and not reported", () => {
  const items = lintMooText(`if (player = this)\n  return;\nendif`);
  assert.deepEqual(items, []);
});

test("catch-expression commas are not counted as call arguments", () => {
  const items = lintMooText(
    "if (typeof(str_list = `object.(prop_name) ! E_PERM, E_PROPNF => {}') != LIST)\n  return;\nendif"
  );
  assert.deepEqual(items, []);
});

test("builtin arity uses extracted server registrations", () => {
  const items = lintMooText(`notify(player);\nsqrt(25, 2);`);
  assert.equal(items.length, 2);
  assert.ok(items.every((item) => item.source === "moo-builtins"));
});

test("keywords and calls in strings or comments are ignored", () => {
  assert.deepEqual(lintMooText(`// if (broken)\ns = "endif notify(x)";`), []);
});

test("server catalog is substantial and unique", () => {
  assert.ok(BUILTINS.length >= 400);
  assert.equal(new Set(BUILTINS.map((item) => item.name)).size, BUILTINS.length);
});
