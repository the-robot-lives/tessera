defmodule Tessera.TestFixtures.FooterBrand do
  @moduledoc """
  Wave-1 PILOT fixture: the Elixir DSL mirror of the committed CDN element
  `examples/cdn_sample/tsr-footer-brand.element.mjs` (the tessera port of
  tobor-kit's `<tobor-footer-brand>`).

  `footer_brand_pilot_test.exs` pins that this spec's generated wire contract
  (CONTRACT.md §2) declares EXACTLY the surface the committed element's
  hand-written `contract` export carries — so the CDN island contract cannot
  drift from the DSL surface. Spec-only on purpose (no template): the CDN
  element is hand-authored (committed, vite-inlined), the DSL documents and
  validates its surface.

  The styles block mirrors the element's theming reads so the theming
  contract (EXTENSION-CONTRACT.md §7 — tag-scoped `--tsr-footer-brand-*`,
  every read with a var() fallback) is exercised for real, and the
  part/css declarations flow into the CEM like the original's parts
  (root / link / brand) and public CSS custom properties.
  """

  use Noizu.Tessera.Component, tag: "tsr-footer-brand", js: "footer_brand.mjs"

  attr(:href, :string, default: "https://derobot.is", reflect: true)
  attr(:target, :string, default: "", reflect: true)
  attr(:brand, :string, default: "The Robot Lives", reflect: true)
  attr(:prefix, :string, default: "A", reflect: true)
  attr(:suffix, :string, default: "Joint", reflect: true)
  attr(:theme, :string, default: "dark", reflect: true)
  attr(:palette, :string, default: "default", reflect: true)
  attr(:align, :string, default: "center", reflect: true)

  # Presentational: no props, no events, no slots (contract mirrors this).

  part("root")
  part("link")
  part("brand")

  cy("tsr-footer-brand-root")

  css("--tsr-footer-brand-fg", default: "preset (palette body color)")
  css("--tsr-footer-brand-brand-color", default: "preset (palette brand color)")
  css("--tsr-footer-brand-font", default: "system-ui, sans-serif")
  css("--tsr-footer-brand-brand-font", default: ~s("Space Grotesk", system-ui, sans-serif))
  css("--tsr-footer-brand-size", default: "0.875rem")
  css("--tsr-footer-brand-letter-spacing", default: "normal")
  css("--tsr-footer-brand-padding", default: "0")

  styles(~CSS"""
  :host {
    display: block;
    text-align: center;
    --_fg: var(--tsr-footer-brand-fg, var(--_palette-fg));
    --_brand: var(--tsr-footer-brand-brand-color, var(--_palette-brand));
    --_font: var(--tsr-footer-brand-font, system-ui, sans-serif);
    --_brand-font: var(--tsr-footer-brand-brand-font, "Space Grotesk", system-ui, sans-serif);
    --_size: var(--tsr-footer-brand-size, 0.875rem);
    --_letter-spacing: var(--tsr-footer-brand-letter-spacing, normal);
  }
  .root {
    padding: var(--tsr-footer-brand-padding, 0);
    font-family: var(--_font);
    font-size: var(--_size);
    letter-spacing: var(--_letter-spacing);
    color: var(--_fg);
  }
  .link {
    color: var(--_brand);
    font-family: var(--_brand-font);
  }
  """)
end
