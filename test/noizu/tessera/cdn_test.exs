defmodule Noizu.Tessera.CDNTest do
  use ExUnit.Case, async: true

  alias Noizu.Tessera.CDN

  @sha String.duplicate("a1b2", 10)

  defp opts(extra \\ []) do
    [sha: @sha, version: "0.1.0"] ++ extra
  end

  describe "manifest_doc/2" do
    test "mirrors the tobor-kit cdn-dist manifest shape" do
      doc = CDN.manifest_doc(%{"index.js" => "contents:console.log(1)"}, opts())

      assert doc["sha"] == @sha
      assert doc["version"] == "0.1.0"
      assert doc["baseUrl"] == "https://cdn.derobot.is/tessera/sha-#{@sha}/"
      assert doc["entry"] == "https://cdn.derobot.is/tessera/sha-#{@sha}/index.js"
      assert %{"index.js" => "sha384-" <> _} = doc["integrity"]
    end

    test "integrity values are sha384 base64 and content-derived" do
      a = CDN.manifest_doc(%{"f.js" => "contents:aaa"}, opts())["integrity"]["f.js"]
      b = CDN.manifest_doc(%{"f.js" => "contents:bbb"}, opts())["integrity"]["f.js"]

      assert String.starts_with?(a, "sha384-")
      assert Regex.match?(~r/^sha384-[A-Za-z0-9+\/]{64}$/, a)
      assert a != b
      # deterministic for identical content, independent of relpath
      assert a ==
               CDN.manifest_doc(%{"other.js" => "contents:aaa"}, opts())["integrity"]["other.js"]
    end

    test "honours base_url / entry / extra overrides" do
      doc =
        CDN.manifest_doc(
          %{"index.js" => "contents:x", "auth.js" => "contents:y"},
          opts(
            base_url: "https://cdn.example.com/tessera/sha-#{@sha}/",
            entry: "auth.js",
            extra: %{"auth" => "https://cdn.example.com/tessera/sha-#{@sha}/auth.js"}
          )
        )

      assert doc["baseUrl"] == "https://cdn.example.com/tessera/sha-#{@sha}/"
      assert doc["entry"] == "https://cdn.example.com/tessera/sha-#{@sha}/auth.js"
      assert doc["auth"] == "https://cdn.example.com/tessera/sha-#{@sha}/auth.js"
    end

    test "requires sha and version" do
      assert_raise KeyError, fn -> CDN.manifest_doc(%{}, version: "0.1.0") end
      assert_raise KeyError, fn -> CDN.manifest_doc(%{}, sha: @sha) end
    end
  end

  describe "write_manifest/3 + verify/2" do
    setup do
      root =
        Path.join(System.tmp_dir!(), "tessera-cdn-test-#{:erlang.unique_integer([:positive])}")

      sha_dir = Path.join(root, "sha-" <> @sha)
      File.mkdir_p!(sha_dir)
      File.write!(Path.join(sha_dir, "index.js"), "export const one = 1;\n")
      File.write!(Path.join(sha_dir, "bus.js"), "export const two = 2;\n")
      on_exit(fn -> File.rm_rf!(root) end)
      %{root: root, sha_dir: sha_dir}
    end

    test "roundtrip: written manifest verifies clean", %{root: root, sha_dir: sha_dir} do
      files = %{
        "index.js" => Path.join(sha_dir, "index.js"),
        "bus.js" => Path.join(sha_dir, "bus.js")
      }

      doc = CDN.write_manifest(root, files, opts())

      assert MapSet.new(Map.keys(doc["integrity"])) == MapSet.new(["index.js", "bus.js"])
      assert :ok = CDN.verify(root, sha_dir: sha_dir)
    end

    test "verify detects a mutated file", %{root: root, sha_dir: sha_dir} do
      files = %{"index.js" => Path.join(sha_dir, "index.js")}
      CDN.write_manifest(root, files, opts())
      File.write!(Path.join(sha_dir, "index.js"), "export const evil = true;\n")

      assert {:error, [{"index.js", :integrity_mismatch}]} = CDN.verify(root, sha_dir: sha_dir)
    end

    test "verify detects a missing file", %{root: root, sha_dir: sha_dir} do
      files = %{"index.js" => Path.join(sha_dir, "index.js")}
      CDN.write_manifest(root, files, opts())
      File.rm!(Path.join(sha_dir, "index.js"))

      assert {:error, [{"index.js", :missing}]} = CDN.verify(root, sha_dir: sha_dir)
    end

    test "verify reports missing manifest as error tuple", %{root: root} do
      assert {:error, _} = CDN.verify(root)
    end
  end
end
