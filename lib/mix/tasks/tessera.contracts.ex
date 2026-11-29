defmodule Mix.Tasks.Tessera.Contracts do
  @shortdoc "Regenerate (+ --check) the committed generated contracts of CDN sample elements"

  @moduledoc """
  Closes the DSL → committed-CDN-contract seam (Wave-1 pilot gap 2).

  CDN-bundled sample elements (`examples/cdn_sample/*.element.mjs`, bundled
  by `js/vite.cdn.config.mjs`) must import a contract module that EXISTS in a
  fresh checkout — but `*.contract.generated.mjs` is globally gitignored
  (compile-time artifact, written next to the component by
  `Noizu.Tessera.Hologram.Adapter.write_contract_next_to_mjs/1` when the host
  app compiles the spec module). The one re-inclusion in `.gitignore` is
  `examples/cdn_sample/*.contract.generated.mjs`: those committed files are
  bundle inputs, so the vite build never depends on a `mix compile` having
  run in this checkout.

  This task is the freshness gate for that seam — it loads the DSL spec
  modules under `examples/cdn_sample/*.ex`, regenerates each contract via
  `Noizu.Tessera.Codegen.contract_module/1`, and either writes or verifies:

      mix tessera.contracts           # (re)write the committed contracts
      mix tessera.contracts --check   # fail if any is missing or stale

  `--check` exits non-zero on a missing or drifted committed contract, so a
  pre-build or CI leg can prove the committed file matches the DSL. Hand-edit
  a committed contract and the DSL out-votes you on the next check. (The eval
  itself re-runs the compile-time writer, so a drifted file also gets healed
  on disk in the same run — the verdict still reflects the pre-check state.)
  """

  use Mix.Task

  alias Noizu.Tessera.Codegen

  @sample_dir "examples/cdn_sample"
  @switches [check: :boolean]

  @impl Mix.Task
  def run(args) do
    {opts, _argv, _invalid} = OptionParser.parse(args, strict: @switches)

    repo_root = File.cwd!()
    dir = Path.join(repo_root, @sample_dir)
    sources = spec_sources(dir)

    # The DSL (`use Noizu.Tessera.Component`) must be compiled + loaded.
    Mix.Task.run("app.start")

    check? = Keyword.get(opts, :check, false)

    # Snapshot BEFORE eval: `use Noizu.Tessera.Component` re-runs the
    # compile-time contract writer (Adapter.write_contract_next_to_mjs/1),
    # which would silently heal a stale/missing committed file mid-check and
    # make --check vacuously green. The verdict compares against this
    # pre-eval snapshot, not the post-eval disk.
    snapshot = snapshot_contracts(dir)

    results = Enum.flat_map(sources, &process_source(&1, check?, snapshot))
    failures = for {:fail, reason} <- results, do: reason

    cond do
      sources == [] ->
        Mix.raise("tessera.contracts: no spec modules under #{dir} — nothing to generate")

      failures != [] ->
        for reason <- failures, do: Mix.shell().error("tessera.contracts: #{reason}")

        Mix.raise(
          "tessera.contracts: committed contract check FAILED (#{length(failures)} of " <>
            "#{length(sources)} sources stale/missing) — run `mix tessera.contracts` to regenerate"
        )

      check? ->
        Mix.shell().info(
          "tessera.contracts: check ok (#{length(sources)} committed contracts match the DSL)"
        )

      true ->
        Mix.shell().info("tessera.contracts: #{length(sources)} committed contract(s) in sync")
    end

    :ok
  end

  defp spec_sources(dir) do
    if File.dir?(dir) do
      Path.wildcard(Path.join(dir, "*.ex"))
    else
      Mix.raise("tessera.contracts: missing sample dir #{dir}")
    end
  end

  # Eval the spec source (examples/ is NOT on the project's elixirc_paths, so
  # mix never compiles it — the task materializes the module in-memory), then
  # regenerate + write-or-verify its committed contract(s). In check mode the
  # verdict uses the PRE-EVAL snapshot of the committed file.
  defp process_source(path, check?, snapshot) do
    case load_spec_modules(path) do
      [] ->
        [{:fail, "#{path}: no component module (use Noizu.Tessera.Component) defined"}]

      modules ->
        Enum.map(modules, fn module ->
          spec = module.__tessera_spec__()
          content = Codegen.contract_module(spec)
          contract = Codegen.contract_path(spec, Path.dirname(spec.file))

          cond do
            not check? ->
              case Codegen.write_contract_module(spec, Path.dirname(path)) do
                :written -> Mix.shell().info("tessera.contracts: wrote #{contract}")
                :unchanged -> Mix.shell().info("tessera.contracts: unchanged #{contract}")
                {:error, reason} -> {:fail, "#{contract}: write failed: #{inspect(reason)}"}
              end

            true ->
              case Map.get(snapshot, Path.absname(contract)) do
                {:ok, disk} when disk == content ->
                  Mix.shell().info("tessera.contracts: ok #{contract}")

                {:ok, _stale} ->
                  {:fail, "#{contract}: stale — committed file differs from the DSL regeneration"}

                :missing ->
                  {:fail,
                   "#{contract}: missing — commit it (globally gitignored, re-included under #{@sample_dir})"}
              end
          end
        end)
    end
  end

  defp snapshot_contracts(dir),
    do:
      dir
      |> Path.join("*.contract.generated.mjs")
      |> Path.wildcard()
      |> Map.new(fn p ->
        {Path.absname(p),
         case File.read(p) do
           {:ok, content} -> {:ok, content}
           {:error, _} -> :missing
         end}
      end)

  # `Code.eval_file/1` runs the DSL and defines the module(s) in-memory; the
  # spec modules are identified by the `file` their spec records (spec.file
  # is the absolute path of the eval'd source).
  defp load_spec_modules(path) do
    Code.eval_file(path)

    :code.all_loaded()
    |> Enum.map(fn {mod, _beam} -> mod end)
    |> Enum.filter(&(Code.ensure_loaded?(&1) and function_exported?(&1, :__tessera_spec__, 0)))
    |> Enum.map(& &1.__tessera_spec__())
    |> Enum.filter(&(&1.file == path))
    |> Enum.map(& &1.module)
  end
end
