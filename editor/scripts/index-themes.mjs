#!/usr/bin/env node
/* Build an index of the vendored .tmTheme files so the UI can list all
 * 300+ themes without parsing XML at page load.
 *
 * Reads: ../../vendor/themes/rainglow/*.tmTheme
 * Writes to stdout: a JSON array of {file, slug, family, variant, name, bg, fg}.
 */

import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const themesDir = path.resolve(here, "..", "..", "vendor", "themes", "rainglow");

function slugify(s) {
  return s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
}

/* Strip "(rainglow)" and split into family + variant. Variant is one of
 * "" (dark), "Contrast", "Light"; family keeps its own spaces. */
function splitName(basename) {
  const stem = basename.replace(/\.tmTheme$/i, "").replace(/\s*\(rainglow\)\s*$/i, "").trim();
  const m = stem.match(/^(.*?)\s+(Contrast|Light)$/);
  if (m) return { family: m[1], variant: m[2] };
  return { family: stem, variant: "" };
}

/* Pull a <key>…</key><string>…</string> value from inside the first global
 * `settings` dict of a .tmTheme plist. The regex isn't a full parser, but
 * the global dict always comes before any `scope`-keyed entries. */
function pickColor(xml, key) {
  const re = new RegExp(`<key>${key}</key>\\s*<string>([^<]+)</string>`);
  const m = xml.match(re);
  return m ? m[1].trim() : null;
}

const entries = [];
const files = (await readdir(themesDir)).filter((f) => f.endsWith(".tmTheme")).sort();

for (const file of files) {
  const xml = await readFile(path.join(themesDir, file), "utf8");
  const nameFromPlist = pickColor(xml, "name") || file;
  const bg = pickColor(xml, "background");
  const fg = pickColor(xml, "foreground");
  const { family, variant } = splitName(file);
  const slug = slugify(family) + (variant ? "-" + slugify(variant) : "");
  entries.push({ file, slug, family, variant, name: nameFromPlist, bg, fg });
}

process.stdout.write(JSON.stringify(entries, null, 0) + "\n");
