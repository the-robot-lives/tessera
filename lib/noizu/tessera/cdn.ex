defmodule Noizu.Tessera.CDN do
  @moduledoc """
  CDN bundle manifest for @noizu/tessera-core — mirrors tobor-kit's
  `web/cdn-dist` serving shape:

    cdn-dist/
      sha-<40hex>/          # one dir per content identity (vite build output)
        index.js            #   compiled @noizu/tessera-core
        bus/client.js       #   per-module entries + components/
        chunks/…            #   shared rollup chunks
      manifest.json         # {sha, version, baseUrl, entry, integrity}

  `integrity` maps every emitted file (relative to the sha dir) to its
  `sha384-<base64>` digest, exactly the field tobor-kit's manifest carries, so
  the same serving/subresource-integrity path works for both kits.

  Nothing here publishes anywhere: `write_manifest/3` and `verify/1` operate
  on local files only.
  """

  @manifest_name "manifest.json"

  @doc "Manifest file name written at the cdn-dist root."
  def manifest_name, do: @manifest_name

  @doc """
  Build the manifest document.

    * `files` — map of relative-path-inside-the-sha-dir => absolute path on
      disk (or binary contents when the value starts with `contents:`).
    * `opts`:
      * `:sha` — 40-hex content identity (REQUIRED);
      * `:version` — kit version string (REQUIRED);
      * `:base_url` — public CDN root ending in the sha segment; defaults to
        `https://cdn.derobot.is/tessera/sha-<sha>/`;
      * `:entry` — manifest entry file relative to the sha dir (default `index.js`);
      * `:extra` — map of additional named entry fields (e.g. `%{"auth" => url}`).
  """
  def manifest_doc(files, opts) when is_map(files) and is_list(opts) do
    sha = Keyword.fetch!(opts, :sha)
    version = Keyword.fetch!(opts, :version)
    base_url = Keyword.get(opts, :base_url) || "https://cdn.derobot.is/tessera/sha-#{sha}/"
    entry_rel = Keyword.get(opts, :entry) || "index.js"
    base = String.trim_trailing(base_url, "/")

    doc = %{
      "sha" => sha,
      "version" => version,
      "baseUrl" => base <> "/",
      "entry" => base <> "/" <> entry_rel,
      "integrity" => integrity_map(files)
    }

    Map.merge(doc, Map.new(Keyword.get(opts, :extra, [])))
  end

  @doc "sha384-<base64> digest for one file (binary contents or absolute path)."
  def integrity(contents) when is_binary(contents),
    do: "sha384-" <> b64(:crypto.hash(:sha384, contents))

  def integrity({:file, path}) when is_binary(path) do
    integrity(File.read!(path))
  end

  @doc "Sorted map of relpath => integrity for every file entry."
  def integrity_map(files) do
    files
    |> Enum.map(fn {rel, source} -> {rel, integrity(entry_source(source))} end)
    |> Enum.into(%{})
  end

  @doc """
  Write `manifest.json` at the cdn-dist root. `files` is the relpath => source
  map for everything inside `sha_dir`; unknown-file discovery lives in the mix
  task (it walks the vite output). Returns the manifest document.
  """
  def write_manifest(cdn_dist_root, files, opts) do
    doc = manifest_doc(files, opts)
    File.mkdir_p!(cdn_dist_root)

    File.write!(
      Path.join(cdn_dist_root, @manifest_name),
      Jason.encode!(doc, pretty: true) <> "\n"
    )

    doc
  end

  @doc """
  Verify a written manifest against the files on disk: every integrity entry
  must recompute to the same digest. Returns `:ok` or `{:error, reasons}`,
  where reasons are `{relpath, :missing | :integrity_mismatch}`.
  """
  def verify(cdn_dist_root, opts \\ []) do
    path = Keyword.get(opts, :manifest_path) || Path.join(cdn_dist_root, @manifest_name)
    sha_dir = Keyword.get(opts, :sha_dir) || cdn_dist_root

    with {:ok, doc} <- read_doc(path) do
      bad =
        for {rel, expected} <- Map.get(doc, "integrity", %{}), reduce: [] do
          acc ->
            abs = Path.join(sha_dir, rel)

            cond do
              not File.exists?(abs) -> [{rel, :missing} | acc]
              integrity({:file, abs}) != expected -> [{rel, :integrity_mismatch} | acc]
              true -> acc
            end
        end

      case Enum.reverse(bad) do
        [] -> :ok
        reasons -> {:error, reasons}
      end
    end
  end

  defp read_doc(path) do
    case File.read(path) do
      {:ok, body} -> {:ok, Jason.decode!(body)}
      {:error, _} = err -> err
    end
  end

  defp entry_source("contents:" <> contents), do: contents
  defp entry_source({:file, path}), do: {:file, path}
  defp entry_source(path) when is_binary(path), do: {:file, path}

  defp b64(digest), do: Base.encode64(digest, padding: true)
end
