defmodule Noizu.Tessera.AliasesTest do
  use ExUnit.Case, async: true

  alias Noizu.Tessera.Aliases

  defp spec(tag, aliases, module \\ nil) do
    %Noizu.Tessera.Spec{
      tag: tag,
      tag_aliases: aliases,
      module: module || String.to_atom("Elixir.Fake." <> Macro.camelize(String.replace(tag, "-", "_")))
    }
  end

  describe "versioned_tag?/1" do
    test "matches the documented old -> *-vN rename shape" do
      assert Aliases.versioned_tag?("persona-card-v2")
      assert Aliases.versioned_tag?("x-v10")
    end

    test "does not match non-versioned or digit-less tags" do
      refute Aliases.versioned_tag?("persona-card")
      refute Aliases.versioned_tag?("persona-card-v")
    end
  end

  describe "prior_tag/1" do
    test "strips the -vN suffix from a versioned rename" do
      assert Aliases.prior_tag("persona-card-v2") == "persona-card"
    end

    test "identity for non-versioned tags" do
      assert Aliases.prior_tag("persona-card") == "persona-card"
    end
  end

  describe "findings/1" do
    test "flags an unaliased rename naming the expected prior tag" do
      {findings, ok} = Aliases.findings([spec("persona-card-v2", [])])
      assert [{:error, _mod, msg}] = findings
      assert msg =~ "unaliased rename"
      assert msg =~ "persona-card-v2"
      assert msg =~ "persona-card"
      assert ok == 0
    end

    test "a versioned tag WITH aliases is clean" do
      {findings, ok} = Aliases.findings([spec("persona-card-v2", ["persona-card"])])
      assert findings == []
      assert ok == 1
    end

    test "plain non-versioned tags need no aliases" do
      {findings, ok} = Aliases.findings([spec("persona-card", []), spec("greeting-card", [])])
      assert findings == []
      assert ok == 2
    end

    test "rejects an alias equal to the own tag and grammar violations" do
      {findings, _ok} = Aliases.findings([spec("a-tag", ["a-tag", "Not-A-Tag"])])
      assert length(findings) == 2
      assert Enum.all?(findings, fn {:error, _m, msg} -> msg =~ "invalid tag alias" end)
    end

    test "rejects an alias colliding with another component's canonical tag" do
      {findings, _ok} =
        Aliases.findings([
          spec("old-card", []),
          spec("new-card", ["old-card"])
        ])

      assert [{:error, _m, msg}] = findings
      assert msg =~ "collides with canonical tag"
    end

    test "rejects an alias claimed by two components" do
      {findings, _ok} =
        Aliases.findings([
          spec("card-one", ["legacy-card"]),
          spec("card-two", ["legacy-card"])
        ])

      claims =
        Enum.filter(findings, fn {:error, _m, msg} -> msg =~ "also claimed by" end)

      assert length(claims) == 2, "each claimant reports the other"
    end
  end
end
