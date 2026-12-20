# Plugin contract

Start at [AGENTS.md](AGENTS.md). Each optional Plugin adapts a named provider,
platform or external system. Follow the [Core contract](../2.core/CONTRACT.md).

## Boundaries

Plugins own provider configuration, tool mappings, setup, metadata and
integration history. Keep them self-contained under `1.plugins/<plugin>/`
except for explicitly accepted root shims under the authoring rules.
Keep provider-specific instructions and metadata inside Plugins.
Core must remain usable after removal.
Never store secrets, credentials or live tokens. A Plugin grants no access or
write authority and cannot redefine Core routing, records, source controls,
safety or persistence.

Read [Authoring pattern](#authoring-pattern) for Plugin or root shim changes,
[Portable Plugin references](#portable-plugin-references) for identifying an
adapter and [Source reference resolution](#source-reference-resolution) for
Plugin-backed sources.

## Authoring pattern

Link each Plugin and its agent entry point to the [Core contract](../2.core/CONTRACT.md).
Link each behaviour to its authority instead of repeating operating rules.
Add missing provider-neutral behaviour in Core first. Document only the
provider's capabilities and implementation here.

- Create each README from [PLUGIN_TEMPLATE.md](PLUGIN_TEMPLATE.md). For new or
  substantially changed Plugins, replace the prompts, preserve the exact H1/H2
  structure and order, and put detail within those sections or linked files.
- Register each Plugin once in [plugin-registry.json](plugin-registry.json)
  with an immutable lowercase UUIDv4. Never derive it from names or user data,
  change it with configuration or reuse it.
- A provider recommendation alone never justifies a root file. For a required
  platform shim, explain the portability exception and disclose the exact
  filename, provider, purpose and proposed contents. Explain that this adds
  provider-specific content at the private repository root. Obtain explicit
  user acceptance before creation. Without it leave the root unchanged.
  Keep accepted shims free of operating rules and register them in [root-shims.json](root-shims.json).
- Keep provider discovery and installation packaging for reusable skills in
  `1.plugins/<plugin>/skills/<name>/`. Link to the generic Add-on catalogue
  source for workflow semantics.

## Portable Plugin references

Core and Add-ons may identify an optional adapter by its registered UUID.
Resolve it through the registry and that Plugin's documentation. It identifies
a contract, never an installation, account or credential. Keep provider names,
paths, configuration, resource labels and installation details inside Plugins.
Only a portable contract can require a generic capability, which any conforming
Plugin may supply.

## Removing a Plugin

When removing an adapter with outstanding references, move its registered
UUID from its active entry to the optional `retired_ids` array in the registry.
Keep each ID unique. A retired ID preserves existing references as unresolved
and cannot be used for new captures. Only the same adapter may reclaim its ID.
Disabling a connection leaves its registration intact.

## Source reference resolution

Follow Core's [source reference policy](../2.core/system/source-reference-policy.md).
For Plugin-backed sources, Core stores only the registered Plugin UUID and
opaque provider resource identifier as the locator. The Plugin owns the native
field name, lookup or URL construction, access, scope and failure handling.

For [on-demand files](../2.core/system/source-reference-policy.md#reference-mode),
document how to select one file and read it by stable ID across sessions.
Report identity, current content, coverage and available revision evidence.
Distinguish denied access, missing files, unsupported formats and incomplete
or stale results. Map these capabilities to actual authorised tools.

## Adapter interface

Every registered Plugin supplies a versioned `capabilities.json` including
the operation mapping and data policy. See [preflight and migration](portability.md).
The [Core interface](../2.core/scripts/agent_interface.py) defines the types.
Declare only supported operations. Omission means unsupported. Keep adapter
instructions as pointers to the Core routes. Never copy Core policy headings.

## Activation files and platform references

Keep exact Markdown activation pointers in `root_shims`. Register each hosting
activation file and each platform reference in a root document or setup script
under `platform_files` in [the same register](root-shims.json). Name the
registered owning Plugin and provide `lines_sha256` for the ordered lines
containing platform markers. Use null when none match. AI markers remain
prohibited even in registered hosting files. The [migration guide](portability.md)
explains how to review a change. Remove registrations alongside their files or
references when removing an integration.
