---
title: Source-control and memory transaction policy
type: system
updated: 2026-12-13
---

# Source-control and memory transaction policy

This policy governs repository changes. For normal navigation through saved knowledge, use the [Core index](../index.md).

Git is both the persistence mechanism and the audit trail for this second brain. The canonical state is the configured remote default branch, not a local working tree, a chat, an open pull request or an unpushed branch.

## Canonical checkpoints

| Checkpoint | Status |
| --- | --- |
| Edited but uncommitted | Draft |
| Committed locally but not pushed | Locally durable, not canonical |
| Pushed to a topic branch or included in an open pull request | Proposed |
| Reachable from the remote default branch | Remembered |
| Removed from the current default branch by a later commit | Logically forgotten, normally still in history |

Retrieval uses only the remote default branch unless the user explicitly asks about a draft, branch or pull request.

## Default write route

Check **all** changed paths. If any fall under `3.add-ons/`, use one topic
branch and pull request for the entire change. Otherwise commit directly
to the latest remote default branch. An explicit user instruction can
override the route. Both routes require validation and one focused commit.

## Architecture synchronisation

This procedure supports private instances copied, templated or forked from a
public architecture. It requires an explicitly authorised architecture change;
a baseline record or access to upstream does not grant write authority. Use the
[authorised save workflow](operating-rules.md#authorised-save-workflow) and the
[default write route](#default-write-route).

The selected hosting Plugin owns the upstream location and instance baseline
record. The baseline identifies the full upstream commit whose architecture
changes have been incorporated or explicitly reconciled. It is not the private
commit that performed the sync, and it does not mean the instance is identical
to upstream. The public distribution may supply an unset baseline or a recorded
public revision through its hosting Plugin. Establish the originating revision
for each private copy; each private instance maintains its own value.

1. **Establish the baseline and target.** Read the Plugin's baseline record and
   resolve both the recorded upstream revision and the intended target to
   immutable commits. Check that the baseline is an ancestor of the target.
   If the baseline is unset, do not infer it from the latest public commit or
   the private repository's HEAD. Establish the originating revision from
   reliable evidence, or explicitly reconcile the current upstream snapshot
   against the instance before setting the first baseline. If a recorded
   baseline is inaccessible or outside the target's history, stop and report
   the issue; changing it requires an explicitly authorised reconciliation
   rather than silently substituting another revision.
2. **Define scope before editing.** Identify architecture changes between the
   baseline and target, including additions, renames and deletions. Inspect the
   current instance destinations and any previously recorded adaptations or
   exclusions. Personal knowledge, memory, sources, themes, activity history,
   configured integrations and the baseline record itself are instance-owned.
   Shared file paths can also contain local policy, standing authority or
   configuration; a path being present upstream never makes it safe to replace
   wholesale. Upstream scaffold defaults must not erase those values.
3. **Compare three versions.** For each in-scope path, compare its baseline
   upstream contents, target upstream contents and current instance contents.
   Incorporate upstream-only changes and retain instance-only changes.
   Reconcile overlapping edits explicitly and stop on unresolved conflicts.
   An upstream deletion is a proposal to review, not authority to delete
   instance content. This comparison works without shared private Git history
   when the upstream snapshots remain available.
4. **Account for every upstream change.** Record intentional adaptations and
   exclusions, their affected paths, reasons and upstream target revision in
   the same transaction's Activity Log entry. Those decisions must be read
   during later syncs. A partial sync with unresolved or unreviewed changes
   leaves the completed baseline unchanged; documenting an omission alone
   does not make it an approved exclusion.
5. **Validate and persist together.** Follow the existing save workflow's
   validation, complete-diff review, logging and persistence requirements, plus
   checks appropriate to affected Plugins and Add-ons. Update the baseline in
   the same focused transaction as the reconciled architecture changes only
   when the whole selected upstream range has been accounted for. On a topic
   branch, that value is proposed; it becomes the completed instance baseline
   only when the validated transaction reaches the canonical default branch.
   Do not advance it for a failed validation or an unfinished sync.

### Read-only upgrade preview

Use the hosting Plugin's preview adapter when available. For other hosts,
supply the verified full upstream commit IDs from step 1 directly to
`python 2.core/scripts/architecture_sync.py --dry-run --upstream PATH --baseline BASE --target TARGET`.
Use a clean checkout of the intended instance revision and a separate local
upstream repository. The tool compares committed paths, modes and object IDs.
It never applies changes, advances a baseline or grants approval.

The JSON report identifies all three revisions. It counts instance-only files
without naming them. It lists upstream paths with changes on either side,
including local adaptations, additions, updates, previously applied changes,
conflicts and deletions. Renames appear as deletion and addition. Review
these pairs together. Preserve instance-owned paths and review Plugin changes
against local configuration. Keep reports private. Exit 1 indicates conflicts,
2 indicates invalid inputs or unavailable history, and 0 indicates a completed
comparison without detected conflicts. Always review the report against prior
adaptations and exclusions before proceeding with steps 2–5.

Replacing the upstream location requires an explicitly reconciled new baseline;
do not reuse a commit ID against a different source. Keep public architecture
maintenance separate from private instance sync history and follow the
[public-release policy](public-release-policy.md) for any exported artefact.

## Transaction identity

Before editing, generate one opaque UUIDv4 with a standard UUID library or
trusted platform function. Use canonical lowercase, hyphenated text. Never
encode meaningful data. Use it in every changed record, the commit scope and any
required Activity Log entry. A canonical ID is immutable and never reusable.

Find the commit by UUID or, for logged changes, with
`git log -- 2.core/system/activity-log.md`. A commit cannot contain its own
SHA. A PR's SHA identifies a proposal.
After merge, verify the commit reachable from the remote default branch,
which can have a different SHA. The UUID stays the same.

### Transaction referential integrity

Each saved `[state:...]` or `[event:...]` transaction must match exactly one
H2 in `2.core/system/activity-log.md`. Use a dated description and these
fields once each.

```markdown
## YYYY-MM-DD Update description
- Transaction: <transaction UUID>
- Affected paths: <path>, 2.core/system/activity-log.md
- Commit: enclosing commit
```

List every affected repository-relative file path exactly, comma-separated,
including all referencing records. Paths and the identifier may use backticks.
`Paths` is accepted for `Affected paths`. Keep `enclosing commit` literal.
Retain entries even after paths or references disappear.

#### Validator coverage

The validator reports missing or duplicate matches, malformed fields and
missing referencing paths with locations. It matches legacy IDs exactly
without requiring migration. It cannot prove the complete diff, Git ancestry
or SHA and does not audit unreferenced entries.

The check joins live Core knowledge, memory, source notes, themes and system
registers to the log, including fictional records placed there. It ignores
fenced code, comments and frontmatter. Templates, worked examples, documentation,
scripts, test fixtures, raw sources, archives, Plugins and Add-ons are outside
the join. Fixture tests use temporary repositories with synthetic logs.

### Legacy transaction IDs

Repositories created under an earlier version of this architecture may contain semantic transaction IDs such as date-and-slug identifiers.

When adopting UUID transaction IDs:

1. Use UUIDv4 for every new transaction from the migration point onwards.
2. Do not rewrite shared Git history merely to replace an old transaction ID.
3. When a current record must be migrated, assign a new UUID as its canonical transaction identity and preserve the old identifier only as a legacy alias or migration mapping where that history is still needed.
4. Do not keep provider-specific or integration-specific legacy aliases in Core. Preserve those mappings in the relevant Plugin so Core remains provider-neutral.
5. Never reuse an old identifier or UUID for a different transaction.

The UUID is the permanent identity. Human-readable labels and legacy aliases are metadata, not identities.

## Remember transaction

1. Complete editing, logging and validation under the
   [save workflow](operating-rules.md#authorised-save-workflow).
2. Fetch the latest remote default branch before persistence. Stop on
   unresolved divergence or conflicts.
3. Persist one focused commit via the [selected route](#default-write-route)
   with the transaction UUID as scope, e.g.
   `system(<transaction-uuid>): update routing policy`.
4. [Explain what persisted](operating-rules.md#save-confirmation).

## Corrections

Correct current state with a new forward commit. Do not rewrite a shared commit merely because a saved fact changed. Preserve the former value as a dated event when it remains useful history. Use a revert only when the whole earlier transaction was wrong and the whole inverse is desired.

## Archive and restore

Archive a whole inactive record that still has historical value, such as a
closed project. Age, an overdue review or a completed milestone alone never
authorises a move. Keep live subjects in place and put settled facts in their
event logs. For removal requests, first distinguish [forgetting](#forgetting-modes).

Require explicit authority for the operation and exact record. Resolve ambiguity
before editing. This procedure covers knowledge (including decisions) and
source notes. Leave raw evidence, required files and system registers in place.

### Archive

1. Read the whole record and search for its path, ID, aliases, state keys and
   incoming Markdown links and wikilinks. Check memory, indexes, themes and
   dependencies. If live work still needs the record, propose retaining it
   or moving the active material under separate authority. Never silently
   discard a dependency or break a citation.
2. Move the file from `2.core/<relative-path>` to
   `2.core/archive/<relative-path>`. Stop on a collision. Preserve its identity,
   dates, state, evidence, events and original transaction IDs. Repair relative
   links and anchors. Keep former associations as historical context.
3. Remove active index entries and reciprocal references from live records
   and themes. Remove both sides of active associations, retaining the former
   targets in an archive note. Update other references only where authorised.
   Check for ambiguous bare wikilinks across the whole tree.
4. Record the date, original path and reason when supplied in the archive
   note. The file remains in the repository and can appear in full-text search,
   history and offline copies. Exclude it from ordinary knowledge retrieval,
   current claims, decision reminders and the active graph.

### Restore

1. Read the archived record and its history. Check the original destination,
   record ID, keys, aliases and any live successor. Stop on a conflict or
   missing route and ask how to reconcile it. Never overwrite a newer record.
2. Move it back to the original path so existing transaction references still
   match the Activity Log. Preserve original IDs and dates. Recheck current
   claims, dependencies and review dates against newer evidence. Mark unresolved
   claims explicitly and never advance confirmation dates simply for restoring.
3. Restore the index entry, repair links and reinstate only still-valid,
   authorised relationships and themes on both sides. Retain the archive and
   restoration dates as history.

For either move, follow the [save workflow](operating-rules.md#authorised-save-workflow)
in one transaction. Log both paths and all changed files. Validate links,
identity and transaction history. Check that normal retrieval excludes the
archived record or finds the restored record once. Refresh any affected local
derived indexes when available and report stale copies that remain.

## Forgetting modes

The word `forget` can describe materially different operations. Confirm the exact target before any of them.

### Logical forget from current retrieval

This is the default meaning after confirmation. Create a new forward commit that removes the fact from current state and any current index or pointer. Append a forget entry to the Activity Log. The original content normally remains in Git history and may remain in clones, forks, caches or backups.

Moving a page to `2.core/archive/` is not forgetting. It retains the content in the current tree and only excludes it from normal retrieval.

### Revert-assisted logical forget

Use this only when one earlier commit contains exactly the one memory transaction to undo and the inverse does not remove unrelated work.

Because the Activity Log is append-only, do not blindly revert a commit if doing so would delete its original log entry. In a command-line workflow:

1. Inspect the target commit and confirm its transaction UUID and complete diff.
2. Apply the inverse without committing, for example with `git revert --no-commit <sha>`.
3. Restore the original Activity Log entry, then append a new forget entry referencing the reverted SHA.
4. Validate the resulting current tree.
5. Commit the focused inverse as the new forget transaction and push or merge it.

If the connected GitHub surface cannot perform a revert without violating these rules, apply the equivalent inverse as a normal forward commit. A revert reverses effects with a new commit; it does not erase the original commit.

### Historical erasure

History rewriting is a separate, exceptional privacy or security operation. It may require `git filter-repo`, force-pushing every affected branch and tag, invalidating pull requests and coordinating with every clone or fork. It cannot guarantee removal from third-party copies, caches or backups.

Never interpret a routine `forget` instruction as authority to rewrite shared history. Obtain a separate, explicit confirmation that names the exact data and accepts the consequences. If a secret was committed, treat it as compromised and revoke or rotate it before repository clean-up.

## Concurrency and safety

- Never force-push for routine memory work.
- Never use `git reset --hard` or destructive clean-up as a memory operation.
- Stop on conflicts and ask rather than choosing between competing personal facts.
- Keep raw evidence immutable in normal history. Correct derived notes forward.
- Do not change visibility, collaborators, branch protection or integrations without separate authority.

## Repository configuration

Core defines the provider-neutral meaning of draft, proposed and canonical Git states. A hosting plugin records the current remote URL, default branch and supported write mode. Changing or removing that plugin must not change the record model in this policy.
