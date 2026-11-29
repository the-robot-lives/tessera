// `<tsr-footer-brand>` — one-line "made by" attribution for site footers.
//
// Wave-1 PILOT: tessera port of tobor-kit's `<tobor-footer-brand>`
// (web/src/components/footer-brand/noizu-footer-brand.ts). Presentational
// only: no events, no slots, no backend. Committed CDN element for the
// bundle pipeline (`mix tessera.cdn_bundles`) — same pattern as
// tsr-cdn-counter: imports `lit` + `@noizu/tessera-core` by package name,
// both inlined by the vite CDN build, so a plain ESM import registers the
// tag with no import map and no runtime deps.
//
// Parity contract with the Lit original (see the wave-1 migration report):
//   - attrs: href, target, brand, prefix, suffix, theme, palette, align
//     (all string, defaulting identically; prefix/suffix empty string
//     suppresses the piece and its spacing);
//   - DOM: <p part="root"><prefix> <a part="link brand">brand</a> <suffix></p>;
//   - presets: theme="dark"|"light"|"auto" (prefers-color-scheme),
//     palette="default"|"mono"|"accent", align="start"|"center"|"end";
//   - parts: root, link, brand (the original's part="link brand" token list);
//   - NO events, NO slots (contract declares none — the bridge never
//     registers anything for this tag).
//
// Intentional divergences (both cosmetic, both deliberate):
//   1. Public CSS custom properties are re-namespaced to the tessera theming
//      contract (`--tsr-footer-brand-*`, tag-verbatim + lower-kebab prop,
//      every read carrying a var() fallback) instead of the kit's
//      `--noizu-footer-brand-*` names.
//   2. The original's `:host` fallbacks consulted `--tobor-kit-*` kit tokens;
//      a standalone CDN island cannot assume the kit stylesheet, so the
//      scheme fallbacks are the kit's own resolved dark values inline.
//      Plus one defect fix: the original's `.link:focus-visible` outlined
//      with `var(--_accent)` — a variable it never defines, so the outline
//      silently never rendered; here it outlines in the brand color.
import { LitElement, html, css, nothing } from "lit";
import { defineOnce, TesseraElement } from "@noizu/tessera-core";

export const contract = {
  version: 1,
  tag: "tsr-footer-brand",
  attrs: [
    { name: "href", key: "href", type: "string", required: false, default: "https://derobot.is" },
    { name: "target", key: "target", type: "string", required: false, default: "" },
    { name: "brand", key: "brand", type: "string", required: false, default: "The Robot Lives" },
    { name: "prefix", key: "prefix", type: "string", required: false, default: "A" },
    { name: "suffix", key: "suffix", type: "string", required: false, default: "Joint" },
    { name: "theme", key: "theme", type: "string", required: false, default: "dark" },
    { name: "palette", key: "palette", type: "string", required: false, default: "default" },
    { name: "align", key: "align", type: "string", required: false, default: "center" },
  ],
  props: [],
  events: [],
  slots: [],
  cy: "tsr-footer-brand-root",
};

const __t = (v) => (v == null ? undefined : v);

class TsrFooterBrand extends TesseraElement(LitElement, contract) {
  // All eight contract attrs reflect back to the host element — the preset
  // selectors below (:host([theme="light"]) et al.) key off the attributes,
  // so property writes must mirror (the Lit original used reflect: true).
  static properties = {
    href: { type: String, reflect: true },
    target: { type: String, reflect: true },
    brand: { type: String, reflect: true },
    prefix: { type: String, reflect: true },
    suffix: { type: String, reflect: true },
    theme: { type: String, reflect: true },
    palette: { type: String, reflect: true },
    align: { type: String, reflect: true },
  };

  constructor() {
    super();
    this.href = "https://derobot.is";
    this.target = "";
    this.brand = "The Robot Lives";
    this.prefix = "A";
    this.suffix = "Joint";
    this.theme = "dark";
    this.palette = "default";
    this.align = "center";
  }

  // NOTE: `prefix` deliberately shadows the DOM's (unused) Element.prefix
  // namespace accessor — same override the Lit original documents.

  static styles = css`
    :host {
      display: block;
      text-align: center;

      /* Theme (scheme) layer — dark by default (the kit palette's resolved
         values, inlined: a CDN island cannot assume the kit stylesheet). */
      --_scheme-fg: #e8e9f0;
      --_scheme-muted: #9aa0b4;
      --_scheme-brand: #6ee7c7;

      /* Palette layer. default: muted body, accent brand. */
      --_palette-fg: var(--_scheme-muted);
      --_palette-brand: var(--_scheme-brand);
      --_palette-underline: transparent;

      /* Consumed aliases — the public --tsr-footer-brand-* var is consulted
         first, so an explicit host override beats every preset. */
      --_fg: var(--tsr-footer-brand-fg, var(--_palette-fg));
      --_brand: var(--tsr-footer-brand-brand-color, var(--_palette-brand));
      --_muted: var(--_scheme-muted);
      --_font: var(--tsr-footer-brand-font, system-ui, sans-serif);
      --_brand-font: var(--tsr-footer-brand-brand-font, "Space Grotesk", system-ui, sans-serif);
      --_size: var(--tsr-footer-brand-size, 0.875rem);
      --_letter-spacing: var(--tsr-footer-brand-letter-spacing, normal);
    }

    /* theme="light" preset — --tsr-footer-brand-* overrides still win because
       the consumed aliases re-consult the public var. */
    :host([theme="light"]) {
      --_scheme-fg: #14161f;
      --_scheme-muted: #5a5f73;
      --_scheme-brand: #0e7a5f;
    }

    /* theme="auto" — dark defaults above; light inside a light preference. */
    @media (prefers-color-scheme: light) {
      :host([theme="auto"]) {
        --_scheme-fg: #14161f;
        --_scheme-muted: #5a5f73;
        --_scheme-brand: #0e7a5f;
      }
    }

    /* Palette presets — token values only, no runtime logic. */
    :host([palette="mono"]) {
      --_palette-fg: var(--_scheme-fg);
      --_palette-brand: var(--_scheme-fg);
    }

    :host([palette="accent"]) {
      --_palette-fg: var(--_scheme-fg);
      --_palette-brand: var(--_scheme-brand);
      --_palette-underline: var(--_scheme-brand);
    }

    :host([align="start"]) {
      text-align: start;
    }

    :host([align="end"]) {
      text-align: end;
    }

    .root {
      margin: 0;
      padding: var(--tsr-footer-brand-padding, 0);
      font-family: var(--_font);
      font-size: var(--_size);
      letter-spacing: var(--_letter-spacing);
      color: var(--_fg);
    }

    .link {
      color: var(--_brand);
      font-family: var(--_brand-font);
      font-weight: 600;
      text-decoration: none;
      text-decoration-color: var(--_palette-underline);
      text-underline-offset: 3px;
    }

    /* accent palette: underline in the brand accent on hover/focus. */
    :host([palette="accent"]) .link:hover,
    :host([palette="accent"]) .link:focus-visible {
      text-decoration: underline;
    }

    .link:focus-visible {
      outline: 2px solid var(--_brand);
      outline-offset: 2px;
    }

    /* Motion only when the visitor welcomes it. */
    @media (prefers-reduced-motion: no-preference) {
      .link {
        transition: text-decoration-color 320ms ease;
      }
    }
  `;

  render() {
    return html`<p part="root" data-cy="tsr-footer-brand-root" class="root">${__t(this.prefix) ? html`${__t(this.prefix)} ` : null}<a
        part="link brand"
        data-cy="tsr-footer-brand-link"
        class="link"
        href=${__t(this.href)}
        target=${__t(this.target) ? __t(this.target) : nothing}
        rel=${__t(this.target) === "_blank" ? "noopener noreferrer" : nothing}
        >${__t(this.brand)}</a
      >${__t(this.suffix) ? html` ${__t(this.suffix)}` : null}</p>`;
  }
}

export const tag = "tsr-footer-brand";
export { TsrFooterBrand };

export function register() {
  return defineOnce("tsr-footer-brand", TsrFooterBrand);
}

// LOAD-BEARING (CONTRACT.md §3): plain ESM import of this file must register
// the tag — the CDN island consumer never calls register() itself.
register();
