/**
 * Sample element file OUTSIDE any node_modules ancestor (examples/), used to
 * prove the js/ WTR suite can host element files that import bare `lit` and
 * bare `@noizu/tessera-core`. Owned by feature/gap3-wtr-imports.
 */
import { LitElement, html } from "lit";
import { defineOnce, TesseraElement } from "@noizu/tessera-core";

const contract = {
  version: 1,
  tag: "bare-import-sample",
  attrs: [{ name: "who", key: "who", type: "string" }],
  props: [],
  events: [],
};

export class BareImportSample extends TesseraElement(LitElement, contract) {
  render() {
    return html`<p>hello ${this.who ?? "world"}</p>`;
  }
}

export const BareImportSampleCtor = defineOnce("bare-import-sample", BareImportSample);
export const tag = "bare-import-sample";
