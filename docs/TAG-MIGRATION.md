# Tag migration — dual-tag registry and legacy aliases

Canonical pattern for renaming a tessera element tag without breaking
deployed islands: the old tag keeps rendering, backed by the NEW
implementation, until the cutover completes. Mirrors tobor-kit 1.7's
`web/src/tag-aliases.ts` + `docs/tag-migration.md` (`noizu-*` → `tobor-*`).

## The rule

    old tag  →  old-tag-v2   (rename, ship the new implementation)
    old tag  stays alive     (alias, same behavior contract)

Old markup (`<persona-card>`) keeps working; new embeds use
`<persona-card-v2>`; the cutover ends when no shipped island uses the old
tag — then the alias is deleted and the old tag retires.

## Runtime: `@noizu/tessera-core` `tags.mjs`

`defineTagWithAliases(canonicalTag, ctor, aliases)` defines `ctor` as the
canonical tag via `defineOnce`, then registers each alias as a distinct
anonymous SUBCLASS of the owner (the browser forbids one constructor under
two tags; `instanceof` keeps working). Collision rules match `defineOnce`:
first definition wins; an alias already taken by a different element warns
once per document and is left alone. Alias inventory is a `globalThis`
singleton (`Symbol.for("tessera.tag-aliases")`) shared across duplicate
module copies.

```js
import { defineTagWithAliases, canonicalTagFor, aliasesFor } from "@noizu/tessera-core/tags";

defineTagWithAliases("persona-card-v2", PersonaCardV2, ["persona-card"]);

canonicalTagFor("persona-card");     // "persona-card-v2"
aliasesFor("persona-card-v2");       // ["persona-card"]
```

`registerTagAliases` / `canonicalTagFor` / `aliasesFor` are exported for
tooling (the report below) and tests.

## Compile time: `use Noizu.Tessera.Component, tag_aliases: [...]`

Aliases are declared beside the canonical tag so the manifest and the
rename report see them:

```elixir
use Noizu.Tessera.Component,
  tag: "persona-card-v2",
  js: "persona_card.mjs",
  tag_aliases: ["persona-card"]
```

Each alias must be a valid contract tag and must not equal the component's
own tag. A derived module (`use Base, tag: …`) inherits the base's aliases
unless it declares its own (additive, like `form_associated`).
`__tessera_manifest__/0` carries `"tag_aliases"` only when declared
(existing manifests stay byte-identical).

## Build-time check: `mix tessera.tag_aliases`

    mix tessera.tag_aliases           # report
    mix tessera.tag_aliases --strict  # exit non-zero on findings (CI gate)

Scans every tessera component in the project + loaded deps (run after
`mix compile`) and reports:

1. **invalid aliases** — grammar violations, aliases equal to the own tag;
2. **collisions** — an alias claimed by two components, or matching another
   component's canonical tag;
3. **UNALIASED RENAMES** — a `*-vN`-shaped canonical tag with no declared
   aliases. The report names the expected prior tag, so the fix is
   mechanical: `tag_aliases: ["<prior>"]`.

Pure report logic lives in `Noizu.Tessera.Aliases` (`versioned_tag?/1`,
`prior_tag/1`, `findings/1`); the mix task only renders it.

## Cutover checklist

1. Rename: `tag: "x" → tag: "x-v2"`, add `tag_aliases: ["x"]`, ship.
2. `mix tessera.tag_aliases` — clean; islands render under both tags.
3. Migrate island markup to `x-v2` (search: the old tag in site repos).
4. Retire: drop the alias, delete the old tag. The report goes quiet.
