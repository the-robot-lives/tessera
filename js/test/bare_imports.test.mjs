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

describe("function-valued assertion args fail fast (gap-3 hang guard)", () => {
  it("safeExpect stringifies a function-valued actual and throws immediately", () => {
    function myFn() { return 1; }
    const started = performance.now();
    let err;
    try {
      safeExpect(myFn).to.equal("never-matches");
    } catch (e) {
      err = e;
    }
    expect(err, "safeExpect should have thrown").to.exist;
    expect(String(err.message)).to.include("[Function myFn]");
    // Pre-fix, the clone failure hung the whole session for 120s; post-fix the
    // assertion throws synchronously.
    expect(performance.now() - started).to.be.lessThan(2000);
  });

  it("safeExpect still passes normal assertions through chai", () => {
    safeExpect(42).to.equal(42);
    safeExpect({ a: 1 }).to.deep.equal({ a: 1 });
    safeExpect("x").to.be.a("string");
  });
});
