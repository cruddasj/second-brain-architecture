# Second-brain operating contract

Start with [AGENTS.md](AGENTS.md). Core owns these rules and the linked
procedures. Plugins and Add-ons cannot override them.

## Core invariants

- Follow the user's current explicit instruction, then this contract and its
  policies, canonical saved knowledge, approved sources and optional Plugin
  guidance, in that order.
- Only the configured remote default branch is remembered. Chats, local edits,
  topic branches and open pull requests are outside canonical knowledge.
- Default to read-only. Write only on explicit instruction to remember, save,
  record, add, update, correct or remove information. Discussion, research,
  recommendations, links and uploads grant no authority.
- Bundled tasks can limit separately granted standing authority. Their
  presence, installation, scheduling or invocation cannot grant it.
- Keep Core knowledge, instructions and processes in plain text, usable without
  any particular provider, product, model, API, SDK or managed memory service.
- Replace current state in one authoritative home and link to it elsewhere.
  Append dated events. Keep only what retrieval needs, including source,
  date and transaction lineage.
- Never store secrets or authentication material. Minimise sensitive and
  third-party personal information.
- Ask about material uncertainty in destination, state versus event, direct
  relationships, themes, safety or operation. Confirm the exact target and
  mode before destructive or privacy-sensitive changes. Without a user, follow
  [unattended ambiguity](system/operating-rules.md#unattended-ambiguity).
- Every attempted save requires a [receipt](system/operating-rules.md#save-confirmation-format).
  Report the transaction UUID and actual commit. Distinguish proposals from
  commits reachable on the remote default branch. Integrations may adapt
  presentation only if they preserve these distinctions, fields and statuses.

## Task context

Combine all matching routes and their required references. Load the governing
section before acting on any new concern. Read the full file if selection is
unavailable or context is incomplete. Routing never waives a rule.

Reuse instructions from this session only after verifying they are unchanged
on the canonical branch by file hash or equivalent evidence. If the branch
advances, check the relevant files. Reload changed, missing or truncated
instructions. Summaries and caches carry no authority.

### Common tasks

| Task | Required context |
| --- | --- |
| Answer from saved knowledge | [Read workflow](system/operating-rules.md#read-workflow), cross-topic memory and authoritative record with relevant context |
| Prepare any repository change | [Write context](#write-context) |
| Save or update knowledge | [Write context](#write-context) and [knowledge save context](#knowledge-save-context) |
| Ingest or cite sources | [Source ingestion](system/operating-rules.md#source-ingestion), [source register](system/source-register.md), [reference policy](system/source-reference-policy.md) and selected adapter |
| Decisions, corrections, archiving, forgetting, reviews, audits or compaction | [Specialist tasks](#specialist-tasks) |
| Architecture, tasks, Plugins, Add-ons, sync, migration, publishing or export | [Specialist tasks](#specialist-tasks) |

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
| Correct, archive or forget | [Write context](#write-context) and [corrections and removal](#corrections-and-removal) with applicable [corrections and forgetting procedures](system/source-control-policy.md#corrections) |
| Migrate old identifiers | [Legacy transaction IDs](system/source-control-policy.md#legacy-transaction-ids) |
| Publish or export | [Public-release checks](system/public-release-policy.md) and relevant layer and integration instructions |

### Knowledge save context

Every knowledge save requires these policies.

- Read the [opening routing rule](system/directory.md#directory-and-routing), [Authoritative knowledge routes](system/directory.md#authoritative-knowledge-routes) and [Naming](system/directory.md#naming). Add [Common ambiguities](system/directory.md#common-ambiguities) when ownership is unclear.
- Read the [freshness policy](system/freshness-policy.md) except the audit procedure.
- Read the full [record relationship policy](system/record-relationship-policy.md) for creation, reciprocity, boundaries and save checks.
- Read [Theme model](system/theme-and-decision-policy.md#theme-model), [Theme selection during a write](system/theme-and-decision-policy.md#theme-selection-during-a-write) and [Reciprocal content-link rule](system/theme-and-decision-policy.md#reciprocal-content-link-rule).

Load [Evidence and navigation routes](system/directory.md#evidence-and-navigation-routes) when writing sources, indexes or themes, and [System and lifecycle routes](system/directory.md#system-and-lifecycle-routes) for those destinations.

A new-theme proposal also needs [Emergent-theme proposal](system/theme-and-decision-policy.md#emergent-theme-proposal). Follow the specialist route for decisions. Changing browser inclusion needs the [Dashboard publication gate](system/theme-and-decision-policy.md#dashboard-publication-gate).

### Write context

Before any repository change, read the following.

- [Save gate](system/operating-rules.md#save-gate) through [Save confirmation format](system/operating-rules.md#save-confirmation-format), plus [Privacy and safety](system/operating-rules.md#privacy-and-safety).
- Source-control [checkpoints](system/source-control-policy.md#canonical-checkpoints), [write route](system/source-control-policy.md#default-write-route), [transaction identity](system/source-control-policy.md#transaction-identity), [remember transaction](system/source-control-policy.md#remember-transaction) and [concurrency and safety](system/source-control-policy.md#concurrency-and-safety).
- Each current destination file immediately before editing. For the Activity Log,
  use the read options in the authorised save workflow.

Check canonical branch freshness before persistence. Follow the [authorised write outcome](#authorised-write-outcome).

When creating or restructuring a record, use the [record structure policy](system/record-structure-policy.md) for readable order, stable identity and precise links.

The [index](index.md) lists policies. The repository README is optional orientation.

### Shared Core interfaces

`2.core/scripts/record_text.py` is a stable, provider-neutral read-only interface for Markdown record conventions used by Core validators and optional Add-ons. Its public functions are `visible_lines`, `metadata`, `headings`, `anchors`, `sections`, `links` and `local_target`, plus `LinkIndex.resolve` for snapshot-aware wikilinks. `links` preserves wikilinks as `[[target]]` tokens; use `LinkIndex` rather than `local_target` to resolve them. Keep this path and these function meanings compatible; a breaking change requires updating its documented consumers and validation in the same transaction. The module parses the repository's limited record conventions and is not a general Markdown renderer. Metadata uses the safe YAML reader in `scripts/frontmatter.py`; install `scripts/requirements.txt` for Python tooling.

## Behaviour ownership and integration design

Follow the [integration design policy](system/integration-design-policy.md). Link each behaviour to its sole authority.

## Authorised write outcome

Follow the [authorised save workflow](system/operating-rules.md#authorised-save-workflow) and [source-control policy](system/source-control-policy.md#remember-transaction). Validate with `python 2.core/scripts/check_second_brain.py`. Keep one transaction and report proposed or canonical status.

Log each instance change, including private architecture syncs. Leave the
Activity Log unchanged only for verified public architecture maintenance
under step 11. Failed validation, required logging or persistence blocks completion.

## Layer boundaries

- **Core** contains provider-neutral knowledge, instructions, processes, templates and governance.
- **Plugins** contain optional provider, platform and external-system adapters. They may map tools and setup, but cannot redefine Core.
- **Add-ons** contain optional provider-neutral skills, websites and other products built above Core.
- Removing a plugin or add-on must not invalidate Core.
- A platform-required root shim must be explained by its plugin and contain no independent architecture.
- Provider-specific research, metadata and compatibility material stays in the matching plugin.

## Corrections and removal

Correct ordinary knowledge with a forward commit. Apply the distinct source-control safeguards for archiving, logical forgetting, reverting and historical erasure.
