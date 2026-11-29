// Committed sample element for the CDN bundle pipeline (`mix tessera.bundles`).
//
// Wave-0 CDN e2e proof: a real tessera element that imports `lit` and
// `@noizu/tessera-core` by package name and gets BOTH inlined by the vite
// CDN build (`js/vite.cdn.config.mjs` aliases the package name to
// `priv/js/src/index.mjs`), so the emitted `components/tsr-cdn-counter.js`
// registers its tag on plain ESM import — no import map, no runtime deps.
//
// Unlike examples/spike_kit's elements (generated + gitignored), this file is
// committed, so a fresh checkout can always rebuild the bundle pipeline.
//
// The wire contract is the DSL-GENERATED module — not a hand-written copy.
// Its source of truth is `tsr_cdn_counter.ex` (the tessera DSL spec); the
// generated file is committed (gitignored globally, re-included under
// examples/cdn_sample/) and kept in lockstep with the DSL by
// `mix tessera.contracts --check`. That keeps the vite build working on a
// fresh checkout with zero mix involvement while removing contract drift.
import { LitElement, html } from "lit";
import { defineOnce, TesseraElement, emit } from "@noizu/tessera-core";
import contract from "./tsr_cdn_counter.contract.generated.mjs";

export { contract };

const __t = (v) => (v == null ? undefined : v);

class TsrCdnCounter extends TesseraElement(LitElement, contract, {
  state: ["count"],
  actions: ["increment"],
  internalActions: [],
  extensionApi: "1.0.0",
}) {
  static properties = {
    count: { type: Number },
    label: { type: String },
  };

  constructor() {
    super();
    this.count = 0;
    this.label = "Count";
  }

  __tesseraState() {
    return { count: this.count };
  }

  __tesseraSetState(next) {
    for (const k of Object.keys(next)) this[k] = next[k];
  }

  __tesseraRunAction(name, params = {}, ev = null) {
    return this.__tesseraDispatch(name, params, ev);
  }

  __action_increment() {
    const state = this.__tesseraState();
    emit(this, "count-change", { count: state.count + 1, delta: 1 });
    return { ...state, count: state.count + 1 };
  }

  render() {
    return html`<div data-cy="tsr-cdn-counter-root">
  <span data-cy="tsr-cdn-counter-label">${__t(this.label)}</span>
  <span data-cy="tsr-cdn-counter-count">${__t(this.count)}</span>
  <button type="button" data-cy="tsr-cdn-counter-inc" @click=${(ev) => this.__tesseraRunAction("increment", {}, ev)}>+</button>
</div>`;
  }
}

export const tag = "tsr-cdn-counter";
export { TsrCdnCounter };

export function register() {
  return defineOnce("tsr-cdn-counter", TsrCdnCounter);
}

register();
