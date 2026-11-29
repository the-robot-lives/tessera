import { expect } from "@open-wc/testing";
import { defineOnce } from "../../priv/js/src/define.mjs";
import {
  registerTagAliases,
  canonicalTagFor,
  aliasesFor,
  defineTagWithAliases,
} from "../../priv/js/src/tags.mjs";

describe("tag aliases (dual-tag registry)", () => {
  it("defineTagWithAliases defines the canonical tag via defineOnce", () => {
    class Card extends HTMLElement {}
    const result = defineTagWithAliases("tsr-alias-canonical", Card, ["tsr-alias-old"]);
    expect(result).to.equal(Card);
    expect(customElements.get("tsr-alias-canonical")).to.equal(Card);
    expect(customElements.get("tsr-alias-old")).to.not.be.undefined;
  });

  it("each alias is a DISTINCT subclass — one constructor under two tags", () => {
    class Card extends HTMLElement {}
    defineTagWithAliases("tsr-alias-sub", Card, ["tsr-alias-sub-old"]);
    const canonical = customElements.get("tsr-alias-sub");
    const legacy = customElements.get("tsr-alias-sub-old");
    expect(canonical).to.equal(Card, "canonical tag owns the original ctor");
    expect(legacy).to.not.equal(Card, "browser forbids one ctor under two tags");
    expect(new legacy()).to.be.instanceOf(Card, "instanceof works across the subclassing");
    expect(new legacy()).to.be.instanceOf(legacy);
  });

  it("canonicalTagFor resolves alias → canonical and passes canonical/unknown through", () => {
    class Card extends HTMLElement {}
    defineTagWithAliases("tsr-alias-resolve", Card, ["tsr-alias-resolve-old"]);
    expect(canonicalTagFor("tsr-alias-resolve-old")).to.equal("tsr-alias-resolve");
    expect(canonicalTagFor("tsr-alias-resolve")).to.equal("tsr-alias-resolve");
    expect(canonicalTagFor("tsr-never-registered-tag")).to.equal("tsr-never-registered-tag");
  });

  it("aliasesFor lists registered aliases only", () => {
    class Card extends HTMLElement {}
    defineTagWithAliases("tsr-alias-list", Card, ["tsr-alias-list-a", "tsr-alias-list-b"]);
    expect(aliasesFor("tsr-alias-list")).to.deep.equal(["tsr-alias-list-a", "tsr-alias-list-b"]);
    expect(aliasesFor("tsr-alias-list-a")).to.deep.equal([], "an alias is not its own canonical");
    expect(aliasesFor("tsr-unknown-tag")).to.deep.equal([]);
  });

  it("re-registration is idempotent and additive across calls", () => {
    class Card extends HTMLElement {}
    class Other extends HTMLElement {}
    defineTagWithAliases("tsr-alias-idem", Card, ["tsr-alias-idem-old"]);
    defineTagWithAliases("tsr-alias-idem", Card, ["tsr-alias-idem-old"]);
    defineTagWithAliases("tsr-alias-idem", Other, ["tsr-alias-idem-old", "tsr-alias-idem-new"]);
    expect(aliasesFor("tsr-alias-idem")).to.deep.equal(["tsr-alias-idem-old", "tsr-alias-idem-new"]);
    // second call's ctor loses the tag (first definition wins) but its alias set merged
    expect(customElements.get("tsr-alias-idem")).to.equal(Card);
    expect(customElements.get("tsr-alias-idem-new")).to.not.be.undefined;
  });

  it("an alias already taken by a DIFFERENT element is left alone, warned once", () => {
    class Squatter extends HTMLElement {}
    customElements.define("tsr-alias-taken", Squatter);

    const warns = [];
    const original = console.warn;
    console.warn = (msg) => warns.push(String(msg));
    try {
      class Card extends HTMLElement {}
      defineTagWithAliases("tsr-alias-keeper", Card, ["tsr-alias-taken"]);
      defineTagWithAliases("tsr-alias-keeper", Card, ["tsr-alias-taken"]);
    } finally {
      console.warn = original;
    }
    expect(customElements.get("tsr-alias-taken")).to.equal(Squatter, "foreign owner keeps its tag");
    expect(warns).to.have.lengthOf(1, "warn once per alias per document");
    expect(warns[0]).to.include("tsr-alias-taken");
    expect(canonicalTagFor("tsr-alias-taken")).to.equal("tsr-alias-taken", "foreign tag is not remapped");
  });

  it("invalid alias tags are skipped with a warning, never defined", () => {
    const warns = [];
    const original = console.warn;
    console.warn = (msg) => warns.push(String(msg));
    try {
      class Card extends HTMLElement {}
      // GENUINELY invalid per the CONTRACT.md §1 tag grammar (uppercase):
      // NOTE the WTR harness hangs a whole session when a failing assertion
      // carries a FUNCTION as its actual (error serialization), so never let
      // a wrong premise here turn a red test into a 120s timeout.
      defineTagWithAliases("tsr-alias-valid", Card, ["Not-A-Tag", "tsr-alias-valid-ok"]);
    } finally {
      console.warn = original;
    }
    expect(customElements.get("Not-A-Tag")).to.be.undefined;
    expect(customElements.get("tsr-alias-valid-ok")).to.not.be.undefined;
    expect(warns.some((w) => w.includes("invalid alias tag"))).to.be.true;
  });

  it("registerTagAliases records without defining; alias tag stays undefined", () => {
    class Card extends HTMLElement {}
    registerTagAliases("tsr-alias-record", ["tsr-alias-record-old"]);
    expect(aliasesFor("tsr-alias-record")).to.deep.equal(["tsr-alias-record-old"]);
    expect(customElements.get("tsr-alias-record-old")).to.be.undefined;
    expect(canonicalTagFor("tsr-alias-record-old")).to.equal("tsr-alias-record");
  });

  it("alias state is shared across duplicate module copies (globalThis singleton)", async () => {
    const copy2 = await import("../../priv/js/src/tags.mjs?copy=2");
    class Card extends HTMLElement {}
    defineTagWithAliases("tsr-alias-cross-copy", Card, ["tsr-alias-cross-copy-old"]);
    // A fresh module copy sees the same alias inventory.
    expect(copy2.aliasesFor("tsr-alias-cross-copy")).to.deep.equal(["tsr-alias-cross-copy-old"]);
    expect(copy2.canonicalTagFor("tsr-alias-cross-copy-old")).to.equal("tsr-alias-cross-copy");
  });

  it("alias honors a mixin queue composed for the alias tag (§5.9)", async () => {
    const { extendElement } = await import("../../priv/js/src/extend.mjs");
    class Card extends HTMLElement {}
    extendElement("tsr-alias-mixed-old", (Base) => class extends Base { tagMarker = "aliased"; });
    defineTagWithAliases("tsr-alias-mixed", Card, ["tsr-alias-mixed-old"]);
    const Alias = customElements.get("tsr-alias-mixed-old");
    expect(new Alias().tagMarker).to.equal("aliased");
    // canonical class untouched by the alias-tag queue
    expect(new Card().tagMarker).to.be.undefined;
  });

  it("plain defineOnce still works untouched (CONTRACT.md §4 shape)", () => {
    class Plain extends HTMLElement {}
    expect(defineOnce("tsr-alias-plain-define", Plain)).to.equal(Plain);
  });
});
