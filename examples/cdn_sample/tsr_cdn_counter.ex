defmodule Tessera.CdnSample.TsrCdnCounter do
  @moduledoc """
  DSL source of truth for the committed CDN sample element
  (`examples/cdn_sample/tsr-cdn-counter.element.mjs`, bundled by
  `js/vite.cdn.config.mjs` as `components/tsr-cdn-counter`).

  The element imports the GENERATED contract module
  (`tsr_cdn_counter.contract.generated.mjs`) instead of hand-writing its
  contract object — that file is committed (the one `.gitignore`
  re-inclusion of `*.contract.generated.mjs`) and kept in lockstep with this
  module by `mix tessera.contracts` / `mix tessera.contracts --check`, so a
  fresh checkout can vite-build with zero mix involvement and a hand-edited
  contract fails the check.
  """

  use Noizu.Tessera.Component, tag: "tsr-cdn-counter", js: "tsr-cdn-counter.element.mjs"

  attr :label, :string, default: "Count"
  event("count-change", detail: %{count: :integer, delta: :integer})
  cy("tsr-cdn-counter-root")
end
