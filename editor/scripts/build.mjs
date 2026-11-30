import * as esbuild from "esbuild";
import { mkdir, rm } from "node:fs/promises";
import path from "node:path";

const root = process.cwd();
const dist = path.join(root, "dist");
const watch = process.argv.includes("--watch");
/* Debug build: unminified + inline-ish source map for DevTools. The
 * default build is minified and ships NO map (saves ~1.9 MB of
 * .mjs.map in the vendor dir and makes it harder to crawl the source
 * of a .mjs that was meant to be a blackbox library). */
const debug = process.argv.includes("--debug") || process.env.EIGEN_DEBUG === "1";

const config = {
  entryPoints: [path.join(root, "src/moo/index.js")],
  outfile: path.join(dist, "mcs.mjs"),
  bundle: true,
  format: "esm",
  platform: "browser",
  target: ["es2020"],
  minify: !debug,
  sourcemap: debug,
  logLevel: "info",
};

await rm(dist, { recursive: true, force: true });
await mkdir(dist, { recursive: true });

if (watch) {
  const context = await esbuild.context(config);
  await context.watch();
  console.log("Watching src/moo/ —", debug ? "debug" : "release", "bundle at", config.outfile);
} else {
  const t0 = Date.now();
  await esbuild.build(config);
  console.log(debug ? "debug" : "release", "build in", Date.now() - t0, "ms");
}
