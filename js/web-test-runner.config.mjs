// Root = the tessera repo root, so tests in `js/test/` can import the
// package source directly at `../../priv/js/src/*.mjs` and (for the
// duplicate-module-copy test) import the same file twice with a
// cache-busting query — exactly the two-copies-per-page situation Hologram
// bundles create.
//
// Test tiering (docs/notes/test-tiering.md): `files` globs are relative to the
// cwd (js/). The default run is the FULL suite; `--group fast` is the
// per-change FAST subset (behavior-defining core). The per-host Lit matrix and
// cross-module-copy redundancy (*.lit.test.mjs / *.copies.test.mjs) are FULL-only.
// FULL-only per-host Lit matrix and cross-module-copy redundancy are listed in
// the groups below.
import path from "node:path";

import { createRequire } from "node:module";

const rootDir = new URL("..", import.meta.url).pathname;
const jsDir = path.dirname(new URL(import.meta.url).pathname);
const require = createRequire(new URL("./package.json", import.meta.url));

// Gap-3 (wtr bare-import resolution): the built-in nodeResolve walks up from
// the IMPORTING file, so element files outside a js/ descendant (e.g.
// examples/**/*.mjs) cannot resolve bare `lit` — js/node_modules is not one
// of their ancestors. This plugin resolves bare specifiers (no ./ ../ /)
// against js/node_modules and @noizu/tessera-core against the workspace
// source (priv/js/src), returning rootDir-relative server paths. Scoped to
// bare specifiers only, so relative imports and the built-in resolver's
// handling of node_modules-internal files are untouched (first-string-wins
// across plugins in config order; user plugins run before the built-in).
function toServerPath(resolved) {
  // Reproduce the built-in adapter's browser-path encoding EXACTLY
  // (@web/dev-server-rollup rollupAdapter.js): realpath'ed paths outside
  // rootDir (a symlinked worktree node_modules resolves into the main
  // checkout) must use the /__wds-outside-root__/<depth>/ URL — any other
  // spelling of the same file is a SECOND module identity, i.e. a duplicate
  // copy of lit in the page.
  const normalized = path.normalize(resolved);
  const rootWithSep = rootDir.endsWith(path.sep) ? rootDir : rootDir + path.sep;
  if (!normalized.startsWith(rootWithSep)) {
    const rel = path.relative(rootDir, normalized);
    const dirUp = `..${path.sep}`;
    const lastDirUpIndex = rel.lastIndexOf(dirUp) + 3;
    const dirUpStrings = rel.substring(0, lastDirUpIndex).split(path.sep);
    const importPath = rel.substring(lastDirUpIndex).split(path.sep).join("/");
    return `/__wds-outside-root__/${dirUpStrings.length - 1}/${importPath}`;
  }
  return "/" + normalized.substring(rootWithSep.length).split(path.sep).join("/");
}

const TESSERA_CORE = "@noizu/tessera-core";
const TESSERA_CORE_SUBPATHS = new Set([
  "bridge", "define", "events", "element", "behaviors", "bus", "tags", "react",
]);

const bareImportsFromJsNodeModules = {
  name: "bare-imports-from-js-node-modules",
  resolveImport({ source, context }) {
    // Only importers whose ancestor walk misses js/node_modules (examples/,
    // priv/, anything outside the js tree) need us. Files under js/ — tests
    // AND everything inside node_modules — keep the built-in resolver, whose
    // ESM/browser export conditions differ from require.resolve's node
    // conditions (intercepting them yields duplicate/CJS modules; e.g. react
    // resolves to its CJS entry and react.test.mjs dies).
    if (typeof source !== "string") return undefined;
    const importerPath = context?.path ?? "";
    if (importerPath.startsWith("/js/")) return undefined;
    if (source === TESSERA_CORE) return "/priv/js/src/index.mjs";
    if (source.startsWith(`${TESSERA_CORE}/`)) {
      const sub = source.slice(TESSERA_CORE.length + 1);
      if (sub === "package.json") return "/priv/js/package.json";
      if (TESSERA_CORE_SUBPATHS.has(sub)) return `/priv/js/src/${sub}.mjs`;
      return undefined;
    }
    if (!/^[^./]/.test(source) || source.includes("://")) return undefined;
    let resolved;
    try {
      resolved = require.resolve(source);
    } catch {
      return undefined;
    }
    return toServerPath(resolved);
  },
};
import { chromeLauncher } from "@web/test-runner-chrome";

// TESSER-031: CI runs this suite against GitHub's preinstalled system Chrome
// via chrome-launcher with ZERO launch flags and the default 30s
// browserStartTimeout. On a cold 2-core runner the first test page can
// outlive that window ("browser was unable to create and start a test page
// after 30000ms" — js-fast 43178367276, js-integration 43127541770, and
// 43124786857 on develop, all 2026-11-12), failing the job even though every
// test that did run passed. Structural fix: an explicit launcher with the
// standard headless-Linux CI flags (--no-sandbox for runner-user policy
// noise, --disable-dev-shm-usage for shared-memory robustness, --disable-gpu
// for GPU-less runners) and a doubled page-start budget. --no-sandbox is
// acceptable ONLY inside ephemeral, single-tenant CI runners (isCI-gated);
// never enable it for local/dev browsers. Local dev keeps the
// stock zero-flag launch (CI is GitHub-set). concurrency stays 1 — the flake
// occurs fully serialized, so it is not a parallelism problem.
const isCI = Boolean(process.env.CI);

export default {
  rootDir,
  nodeResolve: true,
  plugins: [bareImportsFromJsNodeModules],
  // FULL suite (default `npm test`): every test file, incl. the host matrix +
  // cross-copy hardening. helpers.mjs is not a `.test.mjs` so it is never run.
  files: ["test/**/*.test.mjs"],
  // FAST per-change group (`npm run test:fast` → `wtr --group fast`): the
  // core element/bridge/behaviors/events tests + the defineOnce/public-surface
  // packaging guards. Proves the shadow-event → dispatchAction → re-render claim.
  groups: [
    {
      name: "fast",
      files: [
        "test/bridge.test.mjs",
        "test/element.test.mjs",
        "test/behaviors.test.mjs",
        "test/pipeline.test.mjs",
        "test/events.test.mjs",
        "test/bus.test.mjs",
        "test/define.test.mjs",
        "test/index.test.mjs",
        // Wave-0 part 2 — dual-tag alias registry + React adapter.
        "test/tags.test.mjs",
        "test/react.test.mjs",
        // lit-parity #96: render_root: :light (BoE need #1).
        "test/light_dom.test.mjs",
        // lit-parity #63: keyed {%for} → repeat (BoE need #2).
        "test/repeat.test.mjs",
        // lit-parity #67: live() + .prop bindings (BoE need #3).
        "test/live.test.mjs",
        // lit-parity #71/#66: unsafe_html + guard (BoE need #4).
        "test/unsafe_guard.test.mjs",
        // TESSER-019: `mix tessera.from_lit` conversion rendered LIVE
        // (fixture: test/support/conformance/conf_from_lit.ex).
        "test/from_lit_render.test.mjs",
        // Phase 4b conformance suite — Tier-1 FAST lane (behavior-defining
        // core cases only; pending cases skipped, never green). The `.fast.mjs`
        // suffix keeps the default full glob from double-running it.
        "test/conformance.tier1.fast.mjs",
      ],
    },
    {
      // Targeted full conformance run (`npm run test:conformance`): every
      // Tier-1 case (fast + slow), pending skipped.
      name: "conformance",
      files: ["test/conformance.tier1.test.mjs"],
    },
  ],
  // Keep browsers/frames serialized: every file shares the document-level
  // bridge singleton inside its own iframe, but serializing keeps output
  // deterministic and matches the tobor-kit WTR setup style.
  concurrentBrowsers: 1,
  concurrency: 1,
  // TESSER-031: explicit chrome launcher (see note at top). The flags key is
  // chrome-launcher's `chromeFlags`; empty locally. Only browserStartTimeout
  // is actually raised (30000 -> 60000); testsStartTimeout is pinned at its
  // existing 60000 default purely for explicitness.
  browsers: [
    chromeLauncher({
      launchOptions: {
        chromeFlags: isCI
          ? ["--no-sandbox", "--disable-dev-shm-usage", "--disable-gpu"]
          : [],
      },
    }),
  ],
  browserStartTimeout: 60000,
  testsStartTimeout: 60000,
};