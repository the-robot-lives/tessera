defmodule Mix.Tasks.Tessera.TagAliases do
  @shortdoc "Report legacy-tag alias coverage for tessera components (unaliased renames)"

  @moduledoc """
  Scans every tessera component in the current Mix project and its loaded
  deps (compiled beams — run after `mix compile`) and reports the dual-tag
  registry's coverage: which components carry a healthy `tag_aliases`
  inventory, and which carry UNALIASED RENAMES — `*-v2`-shaped tags with no
  declared aliases, where old islands using the pre-rename tag would render
  nothing.

      mix tessera.tag_aliases
      mix tessera.tag_aliases --strict   # non-zero exit on any finding

  `--strict` makes the task exit non-zero on findings (CI gate); without it
  the report is informational. See docs/TAG-MIGRATION.md.
  """

  use Mix.Task

  alias Noizu.Tessera.{Aliases, Registry}

  @impl Mix.Task
  def run(args) do
    {opts, _argv} = OptionParser.parse!(args, strict: [strict: :boolean])
    modules = Registry.all_modules()

    if modules == [] do
      Mix.shell().info("tessera: no tessera components found — nothing to report")
    end

    specs = Enum.map(modules, & &1.__tessera_spec__())
    {findings, ok} = Aliases.findings(specs)

    for {severity, mod, message} <- findings do
      prefix = if severity == :error, do: "ERROR", else: "WARN"
      Mix.shell().info("#{prefix}: #{mod}: #{message}")
    end

    Mix.shell().info(
      "tessera: #{ok} component(s) with healthy alias coverage, " <>
        "#{length(findings)} finding(s) across #{length(specs)} component(s)"
    )

    if opts[:strict] and findings != [] do
      Mix.raise("tessera.tag_aliases: #{length(findings)} finding(s) — fix tag_aliases or drop --strict")
    end

    :ok
  end
end
