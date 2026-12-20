# Adapter preflight and migration

## Upgrade existing Plugins

Add `capabilities.json` to each registered adapter before upgrading. Start
with this read-only example. Leave external model transfers disabled until
the operator checks the exact service configuration. No supplied manifest
asserts a service guarantee or grants access.

```json
{
  "version": "1",
  "operations": {"core.get_context": "read pinned files"},
  "tasks": [],
  "validation": false,
  "scheduling": false,
  "models": {},
  "data_policy": {
    "retention": "unknown",
    "training_use": "unknown",
    "regions": ["unknown"],
    "scope": "disabled",
    "max_context_chars": 0
  }
}
```

Use the [Plugin contract](CONTRACT.md) and generate the wire schema from
`python 2.core/scripts/agent_interface.py --schema`. The definitions describe
one exchange. Validate manifests with the Core validator too, which checks
cross-field conditions. Reject unknown versions or operations. Map an operation
to a tool description in the manifest. Confirm the actual tool, scope, access
and validation capability on every run. Return `unsupported` when absent,
`blocked` for a failed prerequisite or `failed` for an execution failure.

## Load the authoritative instructions

Use `python 2.core/scripts/task_context.py --ref "$REV" --manifest new-record`
with the verified full commit and all applicable routine task IDs and modifiers.
Omit `--manifest` for the text. The versioned manifest lists the selected tasks,
paths, blobs, headings and ranges. The [Core contract](../2.core/CONTRACT.md)
owns routing. Use its manual paths for specialist tasks. Load the applicable
references and complete destinations too. Run `preflight` before dispatch.
A missing or mismatched bundle blocks the operation until resolved.

| Operation | Input in addition to version and revision | Success |
| --- | --- | --- |
| core.search | query | Evidence with matching paths |
| core.get_context | paths | Evidence with the requested record links |
| core.run_task | task_id, instruction, sources by path, max_context_chars | Evidence with text and citations from the supplied sources |
| core.propose_change | path, content | Proposed with reviewed candidate tree ID |
| core.persist_change | proposal_id | Saved with verified canonical revision |

Use Evidence text for answers, Markdown summaries and extracted text. Check
each citation and factual claim against the selected revision. Version 1
reserves embed and tool-call as unsupported. No model output can authorise
a tool. A read-only adapter must never substitute a proposal for a save.

For direct routine instance saves, the trusted host follows the
[save workflow](../2.core/system/operating-rules.md#authorised-save-workflow)
before invoking `persist` in a dedicated full checkout. Supply authority,
the independently reviewed tree ID, a fresh default-branch reader and an
atomic publish callback from the host. Require explicit human or generated
origin on new knowledge and memory records for this automated path. The callback must check the expected
base, commit exactly the given tree, publish without force and return the
locally available commit ID. Treat exceptions as unverified outcomes and
inspect the remote before retrying. Use normal Core procedures for other
routes including PRs. The helper cannot verify user intent or enforce rules
on tools which bypass it.

## Data handling and attribution

Before approving real model transfers, document retention, training use and
regions, set scope to approved and choose a positive character limit. Apply
the smaller request and policy limit to the complete outbound payload. Check
the actual model's token limit separately. Use `pack` only with authorised,
minimal evidence. A trusted harness alone can mark input synthetic. Never
truncate instructions to fit. Native sessions and manual paste require the
same review before sharing. The software cannot inspect their traffic.

For an approved transfer, populate the model map and add a `review` object to
`data_policy`. Supply a non-secret reference to the applicable plan, contract
or administrative settings in `evidence`, and calendar dates in `checked` and
`expires` (YYYY-MM-DD). Record what applies to the actual account and region.
Do not copy a default from a different service tier. The operator must verify
the terms and review changes. The transfer gate checks the review window,
including its start and excluding its expiry. An expired review blocks
transfers while leaving existing records readable.

For manual chat or a checkout session, check the exact JSON run request
locally before sharing. Supply only approved source paths and text. For example,
with a private request file outside the repository, run

```sh
python 2.core/scripts/agent_interface.py --check-transfer 1.plugins/manual-chat/capabilities.json < "$REQUEST_FILE"
```

The shipped disabled policy rejects this command. A pass covers only the
submitted request and budget. Check any extra material supplied by the client
separately. If its scope cannot be established, do not share it.

For generated records map stable keys such as `m1` to exact model versions in
`models`. Allocate a new key on change. Keep old keys for historical resolution.
Follow [record provenance](../2.core/system/record-structure-policy.md#validated-frontmatter).
Before retirement inventory affected records with `git grep -l "$PLUGIN_UUID" -- 2.core`
and retain the mapping privately if later regeneration is needed.

## Switch and exit tests

Run `python 1.plugins/switch_test.py` for deterministic synthetic responses.
The local-llm and openai-compatible Plugins exercise distinct HTTP request
and reply formats against a temporary loopback server. Both must answer,
summarise and extract with exact citations and a matching model identifier.
For each transport the host creates an isolated model mapping and checks
a proposal, a refused save and a validated save of the summary with its
generation metadata in a temporary Git repository. Only the host writes.
These mappings have no effect on installed Plugins.
For a separately authorised live smoke test set LOCAL_CHAT_URL to a numeric
loopback HTTP endpoint ending in /api/chat, HOSTED_CHAT_URL to the approved
HTTPS chat completions endpoint, LOCAL_CHAT_MODEL and HOSTED_CHAT_MODEL
to exact identifiers that the services return, and HOSTED_CHAT_KEY through a secret store. Run
`python 1.plugins/switch_test.py --live`. The three requests include only the model,
synthetic prompts, fixture source and test revision metadata. Both services
must pass the same checks. Run this command in a trusted environment with
access to both services. Ordinary CI runs only the loopback test. It cannot
establish compatibility with a particular live model or actual provider terms.

Run `python 2.core/scripts/provider_exit_check.py` quarterly from a trusted
clean checkout with validation and available Explorer dependencies installed.
It uses the Git index, retires all adapter IDs in a temporary copy, validates
without active Plugins, rebuilds optional keyword search twice and checks
optional Explorer data generation. No embedding dependency exists today.
External source references remain unresolved. The drill does not launch a UI.

For a private migration add `--export /private/location/exit.tar.gz`. Review
all tracked inputs first. The new archive contains Core, images, neutral
instructions and registry metadata. It excludes history, active adapters,
credentials from the environment and derived indexes. Treat it as sensitive.
Secret scanning cannot guarantee that arbitrary notes or images are safe.
Follow the [release policy](../2.core/system/public-release-policy.md) for publication.

## Reviewing root changes

When upgrading, reconcile [the root register](root-shims.json) with the
activation files and platform references in your checkout. Preserve existing
private pointer entries. Root documentation and setup scripts stay subject to
the same AI marker check as workflows. Each hosting file requires its own
entry. Adding another file under the activation directory fails validation even
when that file contains no known markers.

Review the diff and identify the owning Plugin first. To obtain the digest
for one reviewed path, run this from the repository root with the Core
dependencies installed. Replace README.md with the path being reviewed.

```sh
PYTHONPATH=2.core/scripts python - README.md <<'PY'
from pathlib import Path
import sys
import check_second_brain as check

errors = []
_, platforms = check.load_portability_markers(errors)
if errors:
    raise SystemExit(errors)
print(check.platform_digest(Path(sys.argv[1]).read_text(encoding="utf-8"), platforms))
PY
```

The digest covers matching lines in order, joined with LF and no final newline.
Use JSON null for a result of None. Check the registration in the same review.
Unrelated edits need no digest refresh. Marker matching is a regression check,
not a semantic audit. Python assignment targets and their lower-case variable
uses are excluded. Imports, attributes, comments and strings are still checked.
