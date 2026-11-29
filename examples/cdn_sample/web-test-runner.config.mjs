// Root = examples/cdn_sample, so the tests in `test/` import the colocated
// element modules directly (`../tsr-footer-brand.element.mjs`) — the exact
// files the vite CDN build inlines (js/vite.cdn.config.mjs entry
// `components/tsr-footer-brand`). `lit` and `@noizu/tessera-core` resolve
// through the local node_modules (file: dep on the tessera repo's priv/js —
// npm symlinks it, so tests exercise the real source, not a copy).
//
// The test files are listed EXPLICITLY instead of via a `**` glob on
// purpose: fast-glob's descent has proven unreliable on freshly-created
// directories (APFS dentry lag) — an explicit list is deterministic
// everywhere. Add a line here per new test (same convention as
// examples/persona_kit).
export default {
  rootDir: new URL(".", import.meta.url).pathname,
  nodeResolve: true,
  files: ["test/tsr_footer_brand_test.mjs"],
  concurrentBrowsers: 1,
  concurrency: 1,
};
