"""Read-only comparison of two upstream commits and a committed instance."""
from __future__ import annotations

import argparse
from collections import Counter
import json
import os
from pathlib import Path
import re
import subprocess

ROOT = Path(__file__).resolve().parents[2]
INSTANCE_DIRS = tuple(f"2.core/{name}/" for name in ("knowledge", "memory", "sources", "themes", "archive"))
INSTANCE_FILES = {
    "2.core/index.md", "2.core/system/activity-log.md", "2.core/system/source-register.md",
    "2.core/system/repository-config.json", "1.plugins/plugin-registry.json", "1.plugins/root-shims.json",
}


def git(repo, *args):
    result = subprocess.run(
        ["git", "--no-optional-locks", "--no-replace-objects", "-c", "core.fsmonitor=false", *args],
        cwd=repo, capture_output=True,
        env={**os.environ, "GIT_NO_LAZY_FETCH": "1", "GIT_ALLOW_PROTOCOL": ""},
    )
    if result.returncode:
        raise ValueError(f"Git {args[0]} failed. Check the local repository and available history.")
    return result.stdout.decode("utf-8")


def snapshot(repo, commit):
    """Map names to modes and object IDs without reading any record contents."""
    entries = {}
    for row in git(repo, "ls-tree", "-rz", "--full-tree", commit).split("\0"):
        if row:
            entry, name = row.split("\t", 1)
            entries[name] = entry
    return entries


def classify(path, old, new, local, protected):
    if path.startswith(INSTANCE_DIRS) or path in INSTANCE_FILES or path in protected:
        return "instance_owned"
    if old == new:
        return "local_change"
    if new == local:
        return "already_applied"
    if old != local:
        return "conflict"
    if new is None:
        return "review_deletion"
    if path.startswith("1.plugins/"):
        return "review_plugin"
    return "addition" if old is None else "update"


def upstream_change(old, new):
    if old == new:
        return "unchanged"
    if old is None:
        return "added"
    return "deleted" if new is None else "modified"


def preview(upstream, baseline, target, instance=ROOT, protected=(), head=None):
    for label, revision in (("baseline", baseline), ("target", target)):
        if not isinstance(revision, str) or not re.fullmatch(r"[0-9a-f]{40}|[0-9a-f]{64}", revision):
            raise ValueError(f"Supply a verified full {label} commit ID.")
        if git(upstream, "cat-file", "-t", revision).strip() != "commit":
            raise ValueError(f"The {label} must be a commit.")
    try:
        git(upstream, "merge-base", "--is-ancestor", baseline, target)
    except ValueError as error:
        raise ValueError("Cannot establish that the baseline is an ancestor of the target.") from error
    head = head or git(instance, "rev-parse", "--verify", "HEAD").strip()
    if len(head) != len(baseline):
        raise ValueError("Repositories must use the same Git object format.")
    if git(instance, "status", "--porcelain", "--untracked-files=normal"):
        raise ValueError("Use a clean instance checkout.")
    before, after = snapshot(upstream, baseline), snapshot(upstream, target)
    current = snapshot(instance, head)
    changes = []
    counts = Counter()
    # Only upstream paths can appear by name. Instance-only paths stay private.
    counts["instance_only"] = len(current.keys() - before.keys() - after.keys())
    for path in sorted(before.keys() | after.keys()):
        old, new, local = before.get(path), after.get(path), current.get(path)
        if old == new == local:
            continue
        status = classify(path, old, new, local, protected)
        counts[status] += 1
        changes.append({"path": path, "upstream": upstream_change(old, new), "status": status})
    return {"baseline": baseline, "target": target, "instance": head,
            "counts": dict(counts), "changes": changes, "dry_run": True}


def main(adapter=None):
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--dry-run", required=True, action="store_true", help="Report only")
    parser.add_argument("--upstream", type=Path, required=True, help="Local upstream Git repository")
    parser.add_argument("--target", required=True, help="Full upstream commit ID")
    if adapter is None:
        parser.add_argument("--baseline", required=True, help="Verified upstream baseline commit ID")
    args = parser.parse_args()
    try:
        head = git(ROOT, "rev-parse", "--verify", "HEAD").strip()
        baseline, protected = adapter(args.upstream, head) if adapter else (args.baseline, ())
        report = preview(args.upstream, baseline, args.target, protected=protected, head=head)
    except (OSError, ValueError) as error:
        parser.error(str(error))
    print(json.dumps(report, sort_keys=True, indent=2))
    return 1 if report["counts"].get("conflict") else 0


if __name__ == "__main__":
    raise SystemExit(main())
