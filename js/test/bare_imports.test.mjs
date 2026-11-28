/**
 * Gap-3 proof: element files outside any node_modules ancestor
 * (examples/wtr_bare_imports/sample.element.mjs) resolve bare `lit` and bare
 * `@noizu/tessera-core` inside the MAIN js/ WTR suite — no bespoke
 * per-element harness required.
 */
import { expect } from "@open-wc/testing";
import { safeExpect } from "./helpers.mjs";

describe("bare-import resolution from outside node_modules ancestors", () => {
  it("imports lit + @noizu/tessera-core in examples/ and renders", async () => {
    const mod = await import("../../examples/wtr_bare_imports/sample.element.mjs");
    expect(mod.tag).to.equal("bare-import-sample");
    const el = document.createElement(mod.tag);
    el.setAttribute("who", "world");
    document.body.appendChild(el);
    await el.updateComplete;
    expect(el.shadowRoot.textContent).to.include("hello world");
    el.remove();
  });
});

