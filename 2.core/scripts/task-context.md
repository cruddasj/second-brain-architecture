# Routine agent context

Use this optional helper from a trusted checkout with the [Core dependencies](requirements.txt).
Follow the [Core contract](../CONTRACT.md#task-context) and verify access and the
canonical remote commit through the selected integration first. Set `REV` to
that full commit ID. The helper reads instruction blobs at this revision. It
cannot verify remote freshness, authorise changes or supply record evidence.

```bash
python 2.core/scripts/task_context.py --ref "$REV" read
python 2.core/scripts/task_context.py --ref "$REV" update-state append-event
python 2.core/scripts/task_context.py --ref "$REV" new-record naming theme
```

Choose all matching tasks. Add `append-event` when retaining a former state.
`new-record` includes both workflows conservatively and covers restructuring.
Add applicable modifiers from the [range index](../CONTRACT.md#routine-instruction-selection),
including `unattended` outside interactive work. Check conditional references
in the returned instructions before acting. If the task changes, extend or
replace the selection. Use the manual contract routes for specialist work.

## Reuse and fallback

When the task grows, request the **whole new scope** with the previous
receipt. For example, after loading `update-state`, add the event procedure
without repeating the shared write instructions.

```bash
python 2.core/scripts/task_context.py --ref "$REV" --visible "$RECEIPT" update-state append-event
```

The host can also supply `visible=receipt` to `preflight`. Treat receipts as
opaque. The latest covers just the requested scope, including reused ranges.
Keep all contributing text visible. Only matching paths and unchanged blobs
qualify. Changed files reload their complete selected ranges. Older receipt
formats or failed verification trigger a full selection. Nothing is reused
for evidence, destination checks or authority.

- **Checkout.** Within one session, pass `--visible RECEIPT` only when the
  complete earlier instructions are still visible and the authorised repository,
  permissions and reader are unchanged. The helper reconstructs the previous
  selection and compares paths, blobs and ranges. It stores no state. Treat
  the receipt as a hint. Discard it after truncation, compaction, access or
  tool changes. Recheck the canonical commit and refresh knowledge and search
  results for each new task, including possible new conflicts.
- **File connector.** A trusted checkout can emit `--manifest` for the verified
  commit. Match repository, revision, requested routes and blob IDs. Fetch each
  inclusive, one-based line range at that revision and verify complete coverage.
  The manifest alone contains no instructions. If there is no verified manifest,
  follow the contract manually.
- **Conversation only.** Supply the entry points, complete matching sections
  and required references from the same verified revision. Stop if the necessary
  evidence is unavailable. Never assume the conversation is current.
- **Failure.** For missing, renamed or ambiguous headings, stale indexes,
  unverified revisions or incomplete results, read the full required files
  at the verified revision or stop. A smaller selection cannot waive a rule.

## Before a save

Always follow the [save workflow](../system/operating-rules.md#authorised-save-workflow).
Read every full current destination immediately before editing, including history.
Follow step 11 for the applicable Activity Log procedure. For routine instance
prepends the existing [helper](activity_context.py) verifies the complete log
before limiting output. Use full review where required. Reuse never replaces
validation, complete diff review or canonical persistence checks. Search hits,
partial evidence, benchmark outputs and audit candidates must never be copied
into memory as verified facts.
