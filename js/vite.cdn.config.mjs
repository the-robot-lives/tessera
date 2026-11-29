/**
 * CDN bundle build for @noizu/tessera-core (+ sample elements).
 *
 * Mirrors tobor-kit's `web/cdn-dist` serving shape: one output directory per
 * content identity (`sha-<40hex>/`), multi-entry ESM output with shared
 * `chunks/`, and a `manifest.json` at the cdn-dist ROOT carrying
 * `{sha, version, baseUrl, entry, integrity}` where `integrity` maps every
 * emitted file (relative to the sha dir) to its `sha384-<base64>` digest.
 * The same host path that serves a tobor-kit sha dir can serve a tessera one.
 *
 * INVARIANTS (js/scripts/assert-no-lit.mjs holds for the shipped package):
 *   - the core entries never import lit (no runtime dependencies);
 *   - the sample-element bundle is self-contained: `@noizu/tessera-core` is
 *     aliased to the core source and INLINED, and lit is resolved from
 *     js/node_modules and inlined too — a plain import of the element file
 *     registers the tag with no import map.
 *
 * The mix task (`mix tessera.bundles`) drives this config: it picks the sha,
 * sets TESSERA_CDN_OUT to `<cdn-dist>/sha-<sha>`, runs vite, then writes and
 * verifies manifest.json. Nothing is published anywhere — this only writes
 * local files.
 */
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";

const jsRoot = dirname(fileURLToPath(import.meta.url));
const repoRoot = resolve(jsRoot, "..");
const privSrc = resolve(repoRoot, "priv/js/src");

export default defineConfig({
  resolve: {
    alias: {
      // Generated/example elements import the package name; the CDN build
      // inlines the real source instead of a node_modules copy.
      "@noizu/tessera-core": resolve(privSrc, "index.mjs"),
      // The sample element lives under examples/ — not a js/node_modules
      // ancestor — so bare `lit` needs an explicit alias into the js
      // workspace devDependencies (inlined into the element bundle).
      lit: resolve(jsRoot, "node_modules/lit/index.js"),
    },
  },
  build: {
    target: "es2022",
    outDir: process.env.TESSERA_CDN_OUT ?? resolve(jsRoot, "cdn-dist/local"),
    emptyOutDir: true,
    sourcemap: false,
    minify: true,
    lib: {
      formats: ["es"],
      entry: {
        // compiled @noizu/tessera-core — the full runtime (re-exports every
        // core module; lit-free, dependency-free).
        index: resolve(privSrc, "index.mjs"),
        // per-module entries mirroring the package's export subpaths
        "bus/client": resolve(privSrc, "bus.mjs"),
        "bus/v2": resolve(privSrc, "bus-v2.mjs"),
        sse: resolve(privSrc, "sse.mjs"),
        bridge: resolve(privSrc, "bridge.mjs"),
        define: resolve(privSrc, "define.mjs"),
        element: resolve(privSrc, "element.mjs"),
        events: resolve(privSrc, "events.mjs"),
        behaviors: resolve(privSrc, "behaviors.mjs"),
        pipeline: resolve(privSrc, "pipeline.mjs"),
        // sample elements, bundled end-to-end (core + lit inlined). Committed
        // on purpose — spike_kit's elements are generated (gitignored).
        "components/tsr-cdn-counter": resolve(repoRoot, "examples/cdn_sample/tsr-cdn-counter.element.mjs"),
        // wave-1 PILOT: tobor-kit <tobor-footer-brand> ported to tessera.
        "components/tsr-footer-brand": resolve(repoRoot, "examples/cdn_sample/tsr-footer-brand.element.mjs"),
        // sample element, bundled end-to-end (core + lit inlined). Committed
        // on purpose — spike_kit's elements are generated (gitignored).
        "components/tsr-cdn-counter": resolve(repoRoot, "examples/cdn_sample/tsr-cdn-counter.element.mjs"),
      },
    },
    rollupOptions: {
      output: {
        entryFileNames: "[name].js",
        chunkFileNames: "chunks/[name]-[hash].js",
      },
    },
  },
});
