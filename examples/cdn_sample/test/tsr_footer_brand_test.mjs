// Wave-1 PILOT: `<tsr-footer-brand>` — the committed CDN port of tobor-kit's
// `<tobor-footer-brand>` (examples/cdn_sample/tsr-footer-brand.element.mjs).
//
// Covers the pilot READY bar: registers on import, renders the faithful DOM
// (prefix/link/suffix, parts, data-cy hooks), attr/property round-trip incl.
// reflection, the theme/palette/align presets, the suppress-on-empty
// prefix/suffix rule, the _blank rel rule, CSS-custom-property override
// precedence, and the "no events, no slots" contract.
import { expect, nextFrame } from "@open-wc/testing";
import { contract, tag, register } from "../tsr-footer-brand.element.mjs";

describe("tsr-footer-brand (wave-1 CDN pilot)", () => {
  it("registers its tag on module import (load-bearing register())", () => {
    expect(register()).to.equal(customElements.get(tag));
    expect(customElements.get(tag)).to.not.be.undefined;
  });

  it("contract is the presentational surface: 8 string attrs, no props/events/slots", () => {
    expect(contract.tag).to.equal("tsr-footer-brand");
    expect(contract.attrs.map((a) => a.name)).to.deep.equal([
      "href",
      "target",
      "brand",
      "prefix",
      "suffix",
      "theme",
      "palette",
      "align",
    ]);
    expect(contract.attrs.every((a) => a.type === "string" && !a.required)).to.be.true;
    expect(contract.props).to.deep.equal([]);
    expect(contract.events).to.deep.equal([]);
    expect(contract.slots).to.deep.equal([]);
    expect(contract.cy).to.equal("tsr-footer-brand-root");
  });

  async function mount(attrs = {}) {
    const el = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
    document.body.appendChild(el);
    await el.updateComplete;
    await nextFrame();
    return el;
  }

  it("renders the default attribution line with parts + data-cy hooks", async () => {
    const el = await mount();
    const root = el.shadowRoot.querySelector("[data-cy=tsr-footer-brand-root]");
    const link = el.shadowRoot.querySelector("[data-cy=tsr-footer-brand-link]");
    expect(root).to.not.be.null;
    expect(link).to.not.be.null;
    expect(root.getAttribute("part")).to.equal("root");
    expect(link.getAttribute("part")).to.equal("link brand");
    expect(link.getAttribute("href")).to.equal("https://derobot.is");
    expect(link.textContent).to.equal("The Robot Lives");
    expect(root.textContent).to.contain("A The Robot Lives Joint");
    el.remove();
  });

  it("round-trips attributes to properties and reflects property writes back", async () => {
    const el = await mount({ brand: "Derobot", align: "end", theme: "light" });
    expect(el.brand).to.equal("Derobot");
    expect(el.align).to.equal("end");
    expect(el.theme).to.equal("light");
    // property write reflects to the attribute (Lit reflect: true) — the
    // :host([theme=…]) presets key off the reflected attribute.
    el.palette = "accent";
    await el.updateComplete;
    expect(el.getAttribute("palette")).to.equal("accent");
    el.remove();
  });

  it("empty prefix/suffix suppress their piece and its spacing", async () => {
    const el = await mount({ prefix: "", suffix: "" });
    const root = el.shadowRoot.querySelector("[data-cy=tsr-footer-brand-root]");
    expect(root.textContent).to.not.contain("A ");
    expect(root.textContent).to.not.contain(" Joint");
    expect(root.textContent).to.equal("The Robot Lives");
    el.remove();
  });

  it("target=_blank renders rel=noopener noreferrer; empty target omits both", async () => {
    const blank = await mount({ target: "_blank" });
    const blankLink = blank.shadowRoot.querySelector("[data-cy=tsr-footer-brand-link]");
    expect(blankLink.getAttribute("target")).to.equal("_blank");
    expect(blankLink.getAttribute("rel")).to.equal("noopener noreferrer");
    blank.remove();

    const bare = await mount();
    const bareLink = bare.shadowRoot.querySelector("[data-cy=tsr-footer-brand-link]");
    expect(bareLink.hasAttribute("target")).to.be.false;
    expect(bareLink.hasAttribute("rel")).to.be.false;
    bare.remove();
  });

  it("theme=light preset flips the scheme inside shadow DOM", async () => {
    const el = await mount({ theme: "light" });
    const link = el.shadowRoot.querySelector("[data-cy=tsr-footer-brand-link]");
    expect(getComputedStyle(link).color).to.equal("rgb(14, 122, 95)");
    el.remove();
  });

  it("palette=mono renders body and brand in the scheme fg", async () => {
    const el = await mount({ palette: "mono" });
    const root = el.shadowRoot.querySelector("[data-cy=tsr-footer-brand-root]");
    const link = el.shadowRoot.querySelector("[data-cy=tsr-footer-brand-link]");
    expect(getComputedStyle(root).color).to.equal(getComputedStyle(link).color);
    el.remove();
  });

  it("an explicit public CSS var beats the theme preset (override precedence)", async () => {
    const el = await mount({ theme: "light" });
    el.style.setProperty("--tsr-footer-brand-brand-color", "#ff0055");
    await el.updateComplete;
    const link = el.shadowRoot.querySelector("[data-cy=tsr-footer-brand-link]");
    expect(getComputedStyle(link).color).to.equal("rgb(255, 0, 85)");
    el.remove();
  });
});
