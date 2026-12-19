# Second-brain operating contract

Start with [AGENTS.md](AGENTS.md). Core owns the linked procedures.

## Core invariants

- Follow the current explicit user instruction, then the Core contract and
  policies, canonical knowledge, approved sources and optional Plugin guidance.
  Plugins and Add-ons cannot override Core.
- Only the configured remote default branch is remembered.
- Default to read-only. Require explicit authority to save or change anything.
  Discussion, research, recommendations, links and uploads grant none.
  Bundled tasks can restrict a separate standing grant but never confer one.
- Keep Core in plain text, independent of providers, products, models, APIs,
  SDKs and managed memory.
- Replace state in one authoritative home. Link elsewhere. Append dated events.
  Retain only useful content with source, date and transaction lineage.
- Never store secrets or authentication material. Minimise sensitive and
  third-party data. Confirm exact target and mode for destructive or
  privacy-sensitive changes. Ask about material ambiguity or follow
  [unattended ambiguity](system/operating-rules.md#unattended-ambiguity).
- After any save attempt, [explain what persisted](system/operating-rules.md#save-confirmation).
  Distinguish local work and proposals from verified canonical changes.

## Task context

Combine matching routes. Load each required section once, including its
subsections unless excluded. Load applicable references before acting.
Recheck routes as scope changes. Read whole files if selection is unreliable
or context incomplete. Routing never waives a rule.

Reuse complete instructions already in this session at the same verified
canonical commit. If it advances, verify relevant file hashes or equivalent
evidence before reuse. Reload changed, missing or truncated text. Summaries
and caches have no authority.

### Common tasks

- Answer from saved knowledge using the [read workflow](system/operating-rules.md#read-workflow).
- For any change load [write context](#write-context). For knowledge saves
  and updates also load [knowledge save context](#knowledge-save-context).
- To register or consult a file on demand, follow the source route below
  and [reference mode](system/source-reference-policy.md#reference-mode).
- To ingest or cite sources load [ingestion](system/operating-rules.md#source-ingestion),
  [register](system/source-register.md), [reference policy](system/source-reference-policy.md)
  and selected adapter.
- Use [specialist tasks](#specialist-tasks) for decisions, corrections,
  archiving, forgetting, reviews, audits, compaction, architecture, tasks,
  Plugins, Add-ons, sync, migration, publishing or export.

### Specialist tasks

| Task | Required additional context |
| --- | --- |
| Architecture work | [Layer boundaries](#layer-boundaries), relevant policies and implementation files, [shared interfaces](#shared-core-interfaces) when used. Leave personal knowledge unloaded for architecture-only work |
| Design or change a task, Plugin or Add-on | [Behaviour ownership and integration design](#behaviour-ownership-and-integration-design), [layer boundaries](#layer-boundaries) and the relevant layer entry point and contract |
| Synchronise architecture from upstream | [Architecture synchronisation](system/source-control-policy.md#architecture-synchronisation), selected hosting Plugin and its baseline record, and affected layer contracts |
| Audit freshness | [Freshness audit task](system/freshness-audit-task.md) and its required inputs |
| Compact history | [Compaction task](system/knowledge-compaction-task.md) and its staged inputs |
| Review themes | [Theme review task](system/theme-review-task.md) |
| Save or review a decision | [Write context](#write-context), [knowledge save context](#knowledge-save-context) and the theme policy's [Save gate](system/theme-and-decision-policy.md#save-gate), [Decision record](system/theme-and-decision-policy.md#decision-record) and, when reviewing an outcome, [Outcome review](system/theme-and-decision-policy.md#outcome-review) |
| Correct or forget | [Write context](#write-context) and [corrections and removal](#corrections-and-removal) with applicable [corrections and forgetting procedures](system/source-control-policy.md#corrections) |
| Archive or restore a record | [Write context](#write-context), [knowledge save context](#knowledge-save-context) and [archive and restore](system/source-control-policy.md#archive-and-restore) |
| Migrate old identifiers | [Legacy transaction IDs](system/source-control-policy.md#legacy-transaction-ids) |
| Publish or export | [Public-release checks](system/public-release-policy.md) and relevant layer and integration instructions |

### Knowledge save context

Every knowledge save requires the following checks.

- [Directory](system/directory.md) introduction and authoritative routes.
  Add Naming for new or changed names, paths or keys, Common ambiguities
  for uncertain ownership and the relevant route for evidence, navigation,
  system or lifecycle destinations.
- [Freshness](system/freshness-policy.md#classify-before-writing) from Classify before writing through
  One authoritative state home. Read State update workflow for state and
  Event workflow for events. Load both for mixed changes, including state
  updates that preserve the former value as an event.
- [Record relationships](system/record-relationship-policy.md) in full.
- [Themes](system/theme-and-decision-policy.md#theme-model) from Theme model through
  Theme selection during a write. Include Reciprocal content-link rule for
  existing or intended associations and Emergent-theme proposal for new themes.
  Follow the specialist route for decisions.

### Write context

Read these sections and files before editing.

- [Operating rules](system/operating-rules.md#save-gate) from Save gate
  through Save confirmation, plus Privacy and safety. Skip
  Unattended ambiguity only for interactive work.
- [Source control](system/source-control-policy.md#canonical-checkpoints) Canonical checkpoints,
  Default write route, Transaction identity through Transaction referential
  integrity, Remember transaction and Concurrency and safety. Include
  Validator coverage only when investigating checks and Legacy transaction
  IDs only for migration.
- Each full current destination immediately before editing, with the Activity
  Log options in step 11. A partial read for answering never suffices.
- For new or restructured records, [record structure](system/record-structure-policy.md)
  from Reading order through Precise links, plus Validated frontmatter and
  Cohesion and growth. Include Wikilinks when used or affected. Include
  Orphan checks for unlinked records or warnings.

Follow the [authorised write outcome](#authorised-write-outcome).

### Shared Core interfaces

`2.core/scripts/record_text.py` is a stable, provider-neutral read-only interface for Markdown record conventions used by Core validators and optional Add-ons. Its public functions are `visible_lines`, `metadata`, `headings`, `anchors`, `sections`, `links` and `local_target`, plus `LinkIndex.resolve` for snapshot-aware wikilinks. `links` preserves wikilinks as `[[target]]` tokens; use `LinkIndex` rather than `local_target` to resolve them. Keep this path and these function meanings compatible; a breaking change requires updating its documented consumers and validation in the same transaction. The module parses the repository's limited record conventions and is not a general Markdown renderer. Metadata uses the safe YAML reader in `scripts/frontmatter.py`; install `scripts/requirements.txt` for Python tooling.

## Behaviour ownership and integration design

Follow the [integration design policy](system/integration-design-policy.md). Link each behaviour to its sole authority.

## Authorised write outcome

Complete the [save workflow](system/operating-rules.md#authorised-save-workflow)
and [persistence checks](system/source-control-policy.md#remember-transaction).
Failed validation, required logging or persistence blocks completion.

## Layer boundaries

- **Core** contains provider-neutral knowledge, instructions, processes, templates and governance.
- **Plugins** contain optional provider, platform and external-system adapters. They may map tools and setup, but cannot redefine Core.
- **Add-ons** contain optional provider-neutral skills, websites and other products built above Core.
- Removing a plugin or add-on must not invalidate Core.
- A platform-required root shim must be explained by its plugin and contain no independent architecture.
- Provider-specific research, metadata and compatibility material stays in the matching plugin.

## Corrections and removal

Correct ordinary knowledge with a forward commit. Apply the distinct source-control safeguards for archiving, logical forgetting, reverting and historical erasure.

## Routine instruction selection

Use this selector only for the routine routes above. It supplies instructions,
never evidence, write authority or proof of persistence. For specialist tasks
or incomplete selection, follow the full applicable routes manually.
[Usage and fallback](scripts/task-context.md).

The following index maps task names to the policy sections above. Each row
selects a file or heading, optionally stopping before a named heading.
Update the index and coverage tests together when routing changes.

```task-ranges
base AGENTS.md *
base 2.core/AGENTS.md *
base 2.core/CONTRACT.md ^:specialist-tasks
read operating-rules read-workflow
write 2.core/CONTRACT.md knowledge-save-context:shared-core-interfaces authorised-write-outcome
write operating-rules save-gate authorised-save-workflow save-confirmation privacy-and-safety
write source-control-policy canonical-checkpoints default-write-route transaction-identity:validator-coverage remember-transaction concurrency-and-safety
write directory ^:evidence-and-navigation-routes
write freshness-policy classify-before-writing one-authoritative-state-home
write record-relationship-policy *
write theme-and-decision-policy theme-model theme-selection-during-a-write
update-state freshness-policy state-update-workflow
append-event freshness-policy event-workflow
new-record directory naming
new-record record-structure-policy reading-order:wikilinks validated-frontmatter cohesion-and-growth
unattended operating-rules unattended-ambiguity
theme theme-and-decision-policy reciprocal-content-link-rule
propose-theme theme-and-decision-policy emergent-theme-proposal
naming directory naming
ambiguous directory common-ambiguities
evidence directory evidence-and-navigation-routes
lifecycle directory system-and-lifecycle-routes
wikilinks record-structure-policy wikilinks
orphans record-structure-policy orphan-checks
validation source-control-policy validator-coverage
```

## Agent interoperability

Use the [versioned operation types](scripts/agent_interface.py) for adapter
exchange. Generate JSON Schema with `python 2.core/scripts/agent_interface.py --schema`.
Use the routine index above with [task context](scripts/task-context.md) for the
instruction manifest. If the required instructions cannot be verified, disable
writes. Treat model output as a proposal and follow the existing save workflow.
Apply [generation provenance](system/record-structure-policy.md#validated-frontmatter)
when creating generated records.

Never commit embeddings, vectors or derived search indexes. Keep them private,
ignored and disposable. Rebuild from the selected Markdown snapshot after
a model or chunking change. A vector implementation must keep a local
`index-manifest.json` with model, dimension, chunking version and source revision,
reject mismatches and demonstrate a second model rebuild before adoption.
The [offline drill](scripts/provider_exit_check.py) exercises available readers.
