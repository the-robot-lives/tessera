defmodule Mix.Tasks.Tessera.CdnBundles do
  @shortdoc "Build sha-versioned CDN bundles of @noizu/tessera-core + manifest.json (vite)"

  @moduledoc """
  Wave-0 CDN bundle pipeline (tobor-kit cdn-dist shape). Runs the vite build
  (`js/vite.cdn.config.mjs`) into `priv/js/cdn-dist/sha-<sha>/`, then writes
  and verifies `priv/js/cdn-dist/manifest.json` with sha384 integrity for
  every emitted file. Builds LOCALLY ONLY — nothing is published.

      mix tessera.cdn_bundles                       # default: git-sha dir + verify
      mix tessera.cdn_bundles --sha <40hex>         # override the content identity
      mix tessera.cdn_bundles --out <dir>           # alternate cdn-dist root
      mix tessera.cdn_bundles --base-url <url>      # override the manifest baseUrl
      mix tessera.cdn_bundles --no-verify           # skip the post-build verify pass

  Requires `node`/`npm` and the js/ workspace's devDependencies
  (`cd js && npm install` once; vite included). The manifest layout matches
  tobor-kit's cdn-dist manifest so the same serving path works: `{sha,
  version, baseUrl, entry, integrity}`.
  """

  use Mix.Task

  alias Noizu.Tessera.CDN

  @switches [sha: :string, out: :string, base_url: :string, verify: :boolean, version: :string]
  @default_out "priv/js/cdn-dist"
  @default_base "https://cdn.derobot.is/tessera"

  @impl Mix.Task
  def run(args) do
    {opts, _argv, _invalid} = OptionParser.parse(args, strict: @switches)
    repo_root = File.cwd!()
    js_dir = Path.join(repo_root, "js")
    ensure_js_workspace(js_dir)

    out_root = Keyword.get(opts, :out) || Path.join(repo_root, @default_out)
    sha = Keyword.get(opts, :sha) || git_sha(repo_root)
    sha_dir = Path.join(out_root, "sha-" <> sha)
    version = Keyword.get(opts, :version) || package_version(js_dir)
    base_url = Keyword.get(opts, :base_url) || "#{@default_base}/sha-#{sha}/"

    Mix.shell().info("tessera.cdn_bundles: building into #{sha_dir}")
    vite_build(js_dir, sha_dir)

    files = collect_files(sha_dir)

    if files == %{} do
      Mix.raise("tessera.cdn_bundles: vite produced no files under #{sha_dir}")
    end

    doc = CDN.write_manifest(out_root, files, sha: sha, version: version, base_url: base_url)

    if Keyword.get(opts, :verify, true) do
      case CDN.verify(out_root, sha_dir: sha_dir) do
        :ok ->
          Mix.shell().info("tessera.cdn_bundles: verify ok (#{map_size(files)} files)")

        {:error, reasons} ->
          for {rel, why} <- reasons, do: Mix.shell().error("tessera.cdn_bundles: #{rel}: #{why}")
          Mix.raise("tessera.cdn_bundles: manifest verification failed")
      end
    end

    Mix.shell().info(
      "tessera.cdn_bundles: wrote manifest.json (sha #{doc["sha"]}, v#{doc["version"]}, #{map_size(doc["integrity"])} integrity entries)"
    )

    :ok
  end

  defp ensure_js_workspace(js_dir) do
    unless File.dir?(js_dir) do
      Mix.raise("tessera.cdn_bundles: missing js/ workspace at #{js_dir}")
    end

    unless File.exists?(Path.join([js_dir, "node_modules", "vite", "package.json"])) do
      Mix.raise("tessera.cdn_bundles: vite is not installed — run `cd js && npm install` first")
    end
  end

  defp vite_build(js_dir, sha_dir) do
    env = %{"TESSERA_CDN_OUT" => sha_dir}

    case System.cmd("npm", ["exec", "--", "vite", "build", "--config", "vite.cdn.config.mjs"],
           cd: js_dir,
           env: env,
           stderr_to_stdout: true
         ) do
      {output, 0} ->
        Mix.shell().info(String.trim_trailing(output))

      {output, code} ->
        Mix.shell().error(output)
        Mix.raise("tessera.cdn_bundles: vite build failed (exit #{code})")
    end
  end

  @doc "Walk the sha dir into the relpath => {:file, abs} map the manifest needs."
  def collect_files(sha_dir) do
    if File.dir?(sha_dir) do
      sha_dir
      |> Path.join("**/*")
      |> Path.wildcard()
      |> Enum.filter(&File.regular?/1)
      |> Enum.map(&{Path.relative_to(&1, sha_dir), {:file, &1}})
      |> Enum.into(%{})
    else
      %{}
    end
  end

  defp git_sha(repo_root) do
    case System.cmd("git", ["rev-parse", "HEAD"], cd: repo_root) do
      {sha, 0} ->
        sha = String.trim(sha)

        if Regex.match?(~r/^[0-9a-f]{40}$/, sha) do
          sha
        else
          Mix.raise("tessera.cdn_bundles: git rev-parse returned a non-sha: #{inspect(sha)}")
        end

      {err, _} ->
        Mix.raise(
          "tessera.cdn_bundles: cannot determine the build sha (git rev-parse failed): #{String.trim(err)}"
        )
    end
  end

  defp package_version(js_dir) do
    js_dir
    |> Path.join("../priv/js/package.json")
    |> File.read!()
    |> Jason.decode!()
    |> Map.fetch!("version")
  end
end
