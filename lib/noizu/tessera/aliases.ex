defmodule Noizu.Tessera.Aliases do
  @moduledoc """
  Dual-tag registry report logic (docs/TAG-MIGRATION.md).

  Pure functions over compiled tessera specs: validates each component's
  declared `tag_aliases` inventories, finds cross-component alias
  collisions, and flags UNALIASED RENAMES — canonical tags shaped like a
  rename target (`*-v<digits>` suffix) that declare no aliases, i.e. old
  islands still using the pre-rename tag would hit an undefined element.

  Pure over plain spec maps, so it is unit-testable without Mix.
  """

  @doc """
  Versioned-rename shape: a canonical tag ending in `-v<digits>` (the
  documented `old -> *-v2` cutover pattern). True for `persona-card-v2`,
  false for `persona-card` and `persona-card-v` (needs digits).
  """
  @spec versioned_tag?(String.t()) :: boolean()
  def versioned_tag?(tag) when is_binary(tag) do
    String.match?(tag, ~r/-v\d+$/)
  end

  @doc """
  The expected PRIOR tag of a versioned rename: `persona-card-v2` maps to
  `persona-card`; a non-versioned tag maps to itself.
  """
  @spec prior_tag(String.t()) :: String.t()
  def prior_tag(tag) when is_binary(tag) do
    if versioned_tag?(tag) do
      tag |> String.split(~r/-v\d+$/) |> hd()
    else
      tag
    end
  end

  @typedoc "One report finding: a tuple the mix task renders verbatim."
  @type finding :: {severity :: atom(), module :: String.t(), message :: String.t()}

  @doc """
  The alias report for `specs` (tessera spec structs with `:tag`,
  `:tag_aliases`, and `:module` fields).

  Checks, in order:
    1. every declared alias is a valid contract tag (grammar, not self);
    2. no alias is claimed by two components;
    3. no alias collides with another component's canonical tag;
    4. UNALIASED RENAME: a versioned tag (`*-vN`) with no declared aliases —
       the expected prior tag is named in the message so the fix is mechanical
       (`tag_aliases: ["<prior>"]`).

  Returns `{findings, ok_count}`.
  """
  @spec findings([map()]) :: {list(), non_neg_integer()}
  def findings(specs) when is_list(specs) do
    canonical_tags = Map.new(specs, fn s -> {s.tag, s.module} end)
    alias_claims = collect_alias_claims(specs, canonical_tags)

    rename_findings =
      specs
      |> Enum.filter(fn s -> s.tag_aliases == [] and versioned_tag?(s.tag) end)
      |> Enum.map(fn s ->
        {:error, inspect(s.module),
         "unaliased rename: #{s.tag} looks like a rename target but declares no tag_aliases " <>
           "(expected tag_aliases: [#{inspect(prior_tag(s.tag))}]) — old islands using the " <>
           "pre-rename tag will render nothing"}
      end)

    findings = alias_claims ++ rename_findings
    ok =
      Enum.count(specs, fn s ->
        s.tag_aliases != [] or not versioned_tag?(s.tag)
      end)
    {findings, ok}
  end

  # Collect alias-grammar + collision findings across components.
  defp collect_alias_claims(specs, canonical_tags) do
    # Aliases claimed by MORE THAN ONE component (the multi-claim check needs
    # the whole inventory, so it runs beside the per-spec loop below).
    multi_claimed =
      specs
      |> Enum.flat_map(fn s -> Enum.map(s.tag_aliases, &{&1, s.module}) end)
      |> Enum.group_by(fn {alias, _mod} -> alias end)
      |> Enum.filter(fn {_alias, mods} -> length(Enum.uniq(mods)) > 1 end)
      |> Map.new(fn {alias, mods} ->
        {alias, Enum.map(mods, fn {_a, m} -> m end)}
      end)

    Enum.flat_map(specs, fn s ->
      Enum.flat_map(s.tag_aliases, fn alias ->
        grammar =
          if alias == s.tag or not String.match?(alias, ~r/^[a-z][a-z0-9]*(-[a-z0-9]+)+$/) do
            [{:error, inspect(s.module), "invalid tag alias #{inspect(alias)} (docs/TAG-MIGRATION.md)"}]
          else
            []
          end

        canonical_collision =
          if alias != s.tag and Map.has_key?(canonical_tags, alias) do
            owner = Map.fetch!(canonical_tags, alias)
            [
              {:error, inspect(s.module),
               "alias #{inspect(alias)} collides with canonical tag of #{inspect(owner)}"}
            ]
          else
            []
          end

        cross_claim =
          case Map.get(multi_claimed, alias) do
            mods when is_list(mods) and length(mods) > 1 ->
              others = Enum.map(Enum.reject(mods, &(&1 == s.module)), &inspect/1)
              [
                {:error, inspect(s.module),
                 "alias #{inspect(alias)} is also claimed by #{Enum.join(others, ", ")}"}
              ]

            _ ->
              []
          end

        grammar ++ canonical_collision ++ cross_claim
      end)
    end)
  end
end
