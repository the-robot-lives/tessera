/**
 * Dual-tag registry / legacy-tag aliases (CONTRACT.md §4 sibling surface;
 * mirrors tobor-kit's `web/src/tag-aliases.ts` + `docs/tag-migration.md`
 * cutover pattern).
 *
 * Why: islands keep their old markup during a rename cutover. The page still
 * says `<persona-card>` while the shipped component now defines
 * `<persona-card-v2>`. The registry lets ONE implementation be defined once
 * under its canonical tag and ALSO registered under each legacy alias tag —
 * so old markup keeps working with the new code, and `canonicalTagFor()`
 * tells tooling which alias tags belong to which canonical element.
 *
 * The browser forbids registering one constructor twice, so each alias gets
 * a distinct anonymous subclass of the canonical class (same pattern as
 * tobor-kit 1.7): `instanceof` keeps working across the subclassing, while
 * `customElements.get(alias) !== customElements.get(canonical)`.
 *
 * Registration state lives on `globalThis` under `Symbol.for` keys — the
 * SAME cross-copy singleton design as the bridge and `defineOnce`: Hologram
 * bundles duplicate module copies per page, and the alias inventory (used by
 * `canonicalTagFor` and the build-time rename report) must be shared across
 * copies, not per module instance.
 */

import { defineOnce } from "./define.mjs";
import { takeExtensionMixins } from "./extend.mjs";

const ALIASES_KEY = Symbol.for("tessera.tag-aliases");
const WARNED_ALIAS_KEY = Symbol.for("tessera.warned-alias-collision");
const ALIAS_CTORS_KEY = Symbol.for("tessera.alias-ctors");

// Custom-element tag grammar (CONTRACT.md §1) — the same shape the Elixir
// `Noizu.Tessera.Naming.tag_regex/0` enforces at compile time.
const TAG_RE = /^[a-z][a-z0-9]*(-[a-z0-9]+)+$/;

/** @returns {Map<string, string[]>} canonical tag → registered alias tags (shared across module copies). */
function aliasMap() {
  let map = globalThis[ALIASES_KEY];
  if (!(map instanceof Map)) {
    map = new Map();
    globalThis[ALIASES_KEY] = map;
  }
  return map;
}

/** @returns {Set<string>} alias tags that already warned about a collision. */
function warnedCollisions() {
  let set = globalThis[WARNED_ALIAS_KEY];
  if (!(set instanceof Set)) {
    set = new Set();
    globalThis[WARNED_ALIAS_KEY] = set;
  }
  return set;
}

/** @returns {WeakSet<Function>} alias subclasses this registry created (across module copies). */
function aliasCtors() {
  let set = globalThis[ALIAS_CTORS_KEY];
  if (!(set instanceof WeakSet)) {
    set = new WeakSet();
    globalThis[ALIAS_CTORS_KEY] = set;
  }
  return set;
}

/**
 * Record `aliases` for canonical `tag` WITHOUT defining anything. Idempotent
 * and additive across duplicate module copies: re-registering the same set
 * is a no-op; new names are appended. Invalid entries and `tag` itself are
 * ignored (they can never be defined anyway).
 *
 * @param {string} tag canonical tag
 * @param {string[]} aliases legacy alias tags
 */
export function registerTagAliases(tag, aliases) {
  const map = aliasMap();
  const merged = [...(map.get(tag) ?? [])];
  for (const alias of Array.isArray(aliases) ? aliases : []) {
    if (typeof alias !== "string" || alias === tag) continue;
    if (!merged.includes(alias)) merged.push(alias);
  }
  if (merged.length > 0) map.set(tag, merged);
}

/**
 * The canonical tag owning `tag`: the registered alias → canonical mapping,
 * identity when `tag` is canonical (or unknown).
 *
 * @param {string} tag
 * @returns {string}
 */
export function canonicalTagFor(tag) {
  for (const [canonical, aliases] of aliasMap()) {
    if (aliases.includes(tag)) return canonical;
  }
  return tag;
}

/**
 * The alias tags registered for canonical `tag`; `[]` when the element has
 * no aliases.
 *
 * @param {string} tag canonical tag
 * @returns {string[]}
 */
export function aliasesFor(tag) {
  return [...(aliasMap().get(tag) ?? [])];
}

/**
 * Define `ctor` as canonical `tag` via `defineOnce`, then register every
 * legacy alias tag so old islands keep rendering during the rename cutover.
 *
 * Each alias that is not already taken is defined as a fresh anonymous
 * SUBCLASS of the constructor that owns the canonical tag (the registry may
 * have handed back a pre-existing/composed class) — the browser forbids one
 * constructor under two tags. An alias already taken by a DIFFERENT element
 * warns once per alias per document and leaves that definition alone (same
 * first-definition-wins rule as `defineOnce`); a mixin queue composed onto
 * the alias tag via `extendElement` is honored exactly like a canonical
 * first definition (§5.9).
 *
 * @param {string} tag canonical tag
 * @param {CustomElementConstructor} ctor
 * @param {string[]} aliases legacy alias tags
 * @returns {CustomElementConstructor | undefined} the ctor owning the
 *   CANONICAL tag (see `defineOnce`; `undefined` with no registry, e.g. SSR).
 */
export function defineTagWithAliases(tag, ctor, aliases) {
  const canonical = defineOnce(tag, ctor);
  if (!canonical) return undefined; // SSR / workers: registry absent, aliases moot
  registerTagAliases(tag, aliases);

  const registry = globalThis.customElements;
  for (const alias of aliasesFor(tag)) {
    if (typeof alias !== "string" || !TAG_RE.test(alias)) {
      console.warn(`[tessera] <${tag}> ignoring invalid alias tag ${JSON.stringify(alias)}`);
      continue;
    }
    const existing = registry.get(alias);
    if (existing) {
      if (!aliasCtors().has(existing)) {
        // A DIFFERENT element owns this tag: never steal it (same rule as
        // defineOnce). Drop the alias from the inventory so `canonicalTagFor`
        // keeps resolving the squatted tag to itself, and warn once per
        // alias per document.
        unregisterTagAlias(tag, alias);
        const warned = warnedCollisions();
        if (!warned.has(alias)) {
          warned.add(alias);
          console.warn(
            `[tessera] <${tag}> alias <${alias}> is already defined by another element; keeping the existing definition.`,
          );
        }
      }
      // Alias already ours (re-registration) or a foreign owner (warned):
      // nothing to define either way.
      continue;
    }
    // Anonymous subclass so one constructor may sit under two tags; honors
    // any mixin queue composed for the alias tag (§5.9), mirroring defineOnce.
    let composed = class Alias extends canonical {};
    for (const mixin of takeExtensionMixins(alias)) composed = mixin(composed);
    aliasCtors().add(composed);
    registry.define(alias, composed);
  }
  return canonical;
}

/** Remove one alias from canonical `tag`'s inventory (internal, collision path). */
function unregisterTagAlias(tag, alias) {
  const map = aliasMap();
  const rest = (map.get(tag) ?? []).filter((a) => a !== alias);
  if (rest.length > 0) map.set(tag, rest);
  else map.delete(tag);
}
