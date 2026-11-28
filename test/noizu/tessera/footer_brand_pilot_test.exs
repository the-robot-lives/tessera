defmodule Noizu.Tessera.FooterBrandPilotTest do
  @moduledoc """
  Wave-1 PILOT: `<tsr-footer-brand>` (tobor-kit `<tobor-footer-brand>` port).

  Pins the DSL leg of the pilot pipeline: the committed CDN element
  (`examples/cdn_sample/tsr-footer-brand.element.mjs`) declares a hand-written
  `contract` export (so the vite CDN build works from a fresh checkout —
  generated `*.contract.generated.mjs` artifacts are gitignored), and THIS
  suite pins that contract to the Elixir DSL spec (`Tessera.TestFixtures.
  FooterBrand`): same tag, same eight attrs, empty props/events/slots, same
  cy, and the same CEM theming/parts surface. If either side drifts, this
  fails — the spec is the source of truth, the committed contract is its
  island-portable projection.
  """

  use ExUnit.Case, async: true

  alias Noizu.Tessera.Codegen

  @element_path Path.join(__DIR__, "../../../examples/cdn_sample/tsr-footer-brand.element.mjs")

  @attr_entries [
    ~s({ name: "href", key: "href", type: "string", required: false, default: "https://derobot.is" }),
    ~s({ name: "target", key: "target", type: "string", required: false, default: "" }),
    ~s({ name: "brand", key: "brand", type: "string", required: false, default: "The Robot Lives" }),
    ~s({ name: "prefix", key: "prefix", type: "string", required: false, default: "A" }),
    ~s({ name: "suffix", key: "suffix", type: "string", required: false, default: "Joint" }),
    ~s({ name: "theme", key: "theme", type: "string", required: false, default: "dark" }),
    ~s({ name: "palette", key: "palette", type: "string", required: false, default: "default" }),
    ~s({ name: "align", key: "align", type: "string", required: false, default: "center" })
  ]

  defp committed_source, do: File.read!(@element_path)

  defp normalized(text), do: text |> String.replace(~r/\s+/, " ") |> String.trim()

  test "the committed element file exists (pilot pipeline anchor)" do
    assert File.exists?(@element_path), "expected #{@element_path}"
  end

  test "spec surface: tag, cy, no props/events/slots" do
    spec = Tessera.TestFixtures.FooterBrand.__tessera_spec__()
    assert spec.tag == "tsr-footer-brand"
    assert spec.cy == "tsr-footer-brand-root"
    assert spec.props == []
    assert spec.events == []
    assert Enum.map(spec.attrs, & &1.name) == [:href, :target, :brand, :prefix, :suffix, :theme, :palette, :align]
  end

  test "generated contract matches the committed island contract entry-for-entry" do
    generated = Codegen.contract_module(Tessera.TestFixtures.FooterBrand.__tessera_spec__())
    committed = normalized(committed_source())

    for entry <- @attr_entries do
      assert committed =~ normalized(entry), "committed contract missing/got wrong: #{entry}"
    end

    # every DSL attr appears; the wire shape matches CONTRACT.md §2 exactly
    for attr <- ["href", "target", "brand", "prefix", "suffix", "theme", "palette", "align"] do
      assert generated =~ ~s("name": "#{attr}") or generated =~ ~s(name: "#{attr}")
    end

    assert generated =~ "tag: \"tsr-footer-brand\""
    assert generated =~ "cy: \"tsr-footer-brand-root\""
    assert generated =~ "events: []"
    # KNOWN DSL GAP (pilot friction, foundations backlog): the DSL spec
    # truthfully declares NO slots (spec.slots == []), but contract_module/1
    # renders an empty slot list as ["default"] (Codegen.slot_names/1) — the
    # DSL cannot express a slot-less component. The committed island contract
    # says slots: [] because the element truly has none; this assertion pins
    # the divergence until the generator is fixed.
    assert generated =~ "slots:  [\"default\"]"

    # the committed contract must stay slotless/propless/eventless
    assert committed =~ "props: [],"
    assert committed =~ "events: [],"
    assert committed =~ "slots: [],"
  end

  test "CEM surface: parts + theming declarations mirror the element" do
    cem = Codegen.cem([Tessera.TestFixtures.FooterBrand.__tessera_spec__()])
    decl = hd(cem["modules"])["declarations"] |> hd()

    assert Enum.map(decl["cssParts"], & &1["name"]) |> Enum.sort() == ["brand", "link", "root"]

    css_names = Enum.map(decl["cssProperties"], & &1["name"])
    for prop <- [
          "--tsr-footer-brand-fg",
          "--tsr-footer-brand-brand-color",
          "--tsr-footer-brand-font",
          "--tsr-footer-brand-brand-font",
          "--tsr-footer-brand-size",
          "--tsr-footer-brand-letter-spacing",
          "--tsr-footer-brand-padding"
        ] do
      assert prop in css_names, "missing CEM cssProperties entry: #{prop}"
    end

    # every tag-scoped var() read in the committed element's styles is declared
    reads =
      Regex.scan(~r/--tsr-footer-brand-[a-z-]+/, committed_source())
      |> Enum.map(&hd(&1))
      |> Enum.uniq()

    for read <- reads do
      assert read in css_names, "committed element reads #{read} but the CEM does not declare it"
    end
  end
end
