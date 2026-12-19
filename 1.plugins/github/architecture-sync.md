# GitHub architecture baseline

Read the [field definitions](README.md#provider-owned-state) and follow
[Core architecture synchronisation](../../2.core/system/source-control-policy.md#architecture-synchronisation).

In the verified public distribution, the [root workflow](../../.github/workflows/architecture-sync.yml) invokes the
[baseline updater](scripts/update-architecture-sync.cjs) on pushes to `main`. It looks up the
pull requests associated with the pushed commit and records the SHA in a separate
bot commit only when it matches a merged PR targeting this repository’s `main`.
Direct pushes without a matching merge leave the baseline unchanged. Only the public distribution revision is recorded.
The bot commit cannot contain its own SHA. A copy made at that bot commit may
retain the recorded preceding merge as its architecture baseline. For other
revisions, use the exact revision copied as described in setup.

The workflow is restricted to that exact public repository and uses only code
from `main`, including for merged fork pull requests. It skips closed unmerged
PRs, repeated events and older merges, retries file-update conflicts, and changes
only the baseline file. It uses `GITHUB_TOKEN` with job-scoped `contents: write` and `pull-requests: read`.
No extra secret is required. Bot writes do not trigger another workflow run.
Repository rules must permit this bot update to `main`. Permission or protection
failures appear in the Actions run and leave the baseline unchanged. This
workflow does not bypass repository rules or reconcile private instances.

Preserve each private instance's record during later syncs. Never copy the
public record over an established instance baseline. The record contains no
private repository location, credentials or automatic access grant.

For authorised upstream reads, resolve these values with GitHub repository,
commit and file lookups. An inaccessible repository or commit is an input
failure to report to Core. Do not substitute another revision. Updating the
record and determining whether a sync is complete remain governed by Core.

## Preview an upgrade

From a clean instance checkout with a verified, committed baseline, point the
adapter at a separate trusted local clone of the recorded upstream. Ensure
both revisions are available there. For example, with a sibling clone named
`scaffold`, inspect the intended target before running the preview.

```bash
target=$(git -C ../scaffold rev-parse --verify HEAD)
python 1.plugins/github/scripts/preview_sync.py --dry-run --upstream ../scaffold --target "$target"
```

The adapter checks the clone's HTTPS or SSH origin against the recorded
repository and supplies the committed baseline and protected paths to
[Core](../../2.core/system/source-control-policy.md#architecture-synchronisation).
An origin match alone cannot authenticate a clone. No fetch is performed.
