"""Select complete routine instructions from a caller-verified Git snapshot."""
from __future__ import annotations

import argparse
import hashlib
import json
from pathlib import Path
import re
import subprocess

import record_text

ROOT = Path(__file__).resolve().parents[2]
CONTRACT = "2.core/CONTRACT.md"
POLICIES = {"operating-rules", "source-control-policy", "directory", "freshness-policy",
            "record-relationship-policy", "theme-and-decision-policy", "record-structure-policy"}
TASKS = {"read", "update-state", "append-event", "new-record"}


def routes(contract, tasks):
    tables = re.findall(r"^```task-ranges\n(.*?)^```$", contract, re.M | re.S)
    if len(tables) != 1:
        raise ValueError("Expected one task range index")
    selected = set(tasks) | {"base"}
    if not selected & TASKS:
        raise ValueError("Select at least one routine task")
    if selected & (TASKS - {"read"}):
        selected.add("write")
    elif selected - {"base", "read", "ambiguous", "evidence"}:
        raise ValueError("Write modifiers require a write task")
    if "new-record" in selected:
        selected.update(("update-state", "append-event"))
    files = {}
    found = set()
    for row in tables[0].splitlines():
        task, name, *ranges = row.split()
        if name in POLICIES:
            name = f"2.core/system/{name}.md"
        elif name not in {"AGENTS.md", "2.core/AGENTS.md", CONTRACT}:
            raise ValueError("Unexpected instruction path")
        if not ranges:
            raise ValueError("Missing heading selector")
        if task in selected:
            found.add(task)
            files.setdefault(name, []).extend(ranges)
    if selected != found:
        raise ValueError("Missing or unsupported task route")
    return files


def ranges(text, selectors):
    """Return merged inclusive, one-based line ranges with exact source anchors."""
    headings = record_text.headings(text)
    end = len(text.splitlines()) + 1

    def locate(anchor):
        matches = [h for h in headings if h["anchor"] == anchor]
        if len(matches) != 1 or sum(h["title"] == matches[0]["title"] for h in headings) != 1:
            raise ValueError(f"Missing or ambiguous heading: {anchor}")
        return matches[0]

    spans = []
    for selector in selectors:
        start, sep, stop = selector.partition(":")
        first = None if start in ("^", "*") else locate(start)
        line = first["line"] if first else 1
        if sep:
            limit = locate(stop)["line"]
        elif first:
            limit = next((h["line"] for h in headings
                          if h["line"] > line and h["level"] <= first["level"]), end)
        elif start == "*":
            limit = end
        else:
            raise ValueError("Missing end heading")
        if limit <= line:
            raise ValueError("Empty or reversed instruction range")
        spans.append((line, limit - 1))
    merged = []
    for start, stop in sorted(spans):
        if merged and start <= merged[-1][1] + 1:
            merged[-1][1] = max(merged[-1][1], stop)
        else:
            merged.append([start, stop])
    return merged


def git(repo, *args):
    return subprocess.check_output(["git", "--no-replace-objects", *args], cwd=repo,
                                   stderr=subprocess.PIPE).decode("utf-8")


def snapshot(repo, revision, tasks):
    if not re.fullmatch(r"[a-f0-9]{40}|[a-f0-9]{64}", revision):
        raise ValueError("Supply the full verified commit ID")
    if git(repo, "rev-parse", "--verify", revision + "^{commit}").strip() != revision:
        raise ValueError("Expected a commit")
    files = {}

    def load(path):
        if path not in files:
            entry = git(repo, "ls-tree", revision, "--", path)
            mode, kind, blob, name = entry.split()
            if mode not in ("100644", "100755") or kind != "blob" or name != path:
                raise ValueError("Expected a regular instruction file")
            files[path] = blob, git(repo, "cat-file", "blob", blob)
        return files[path]

    plan = []
    for path, selectors in routes(load(CONTRACT)[1], tasks).items():
        blob, text = load(path)
        spans = ranges(text, selectors)
        plan.append(dict(path=path, blob=blob, selectors=selectors, lines=spans))
    return plan, files


def receipt(repo, revision, plan, tasks):
    # Session hint only. Reconstruct the previous selection before trusting a match.
    reader = hashlib.sha256(Path(record_text.__file__).read_bytes() + Path(__file__).read_bytes()).hexdigest()
    scope = ",".join(sorted(set(tasks)))
    key = json.dumps([reader, str(repo.resolve()), revision, plan, scope], sort_keys=True)
    return ".".join((revision, scope, hashlib.sha256(key.encode()).hexdigest()))


def visible_ranges(repo, visible):
    """Recover only ranges covered by the prior, still-visible selection."""
    if not visible or len(visible) > 1024:
        return {}
    try:
        old, scope, digest = visible.split(".")
        if not re.fullmatch(r"[a-z-]+(?:,[a-z-]+)*", scope) or not re.fullmatch(r"[a-f0-9]{64}", digest):
            return {}
        tasks = scope.split(",")
        prior, _ = snapshot(repo, old, tasks)
        if visible == receipt(repo, old, prior, tasks):
            return {(item["path"], item["blob"]): item["lines"] for item in prior}
    except (OSError, ValueError, subprocess.CalledProcessError):
        pass  # Old reader, malformed receipt or missing snapshot. Reload everything.
    return {}


def remaining(required, covered):
    """Subtract sorted inclusive intervals without cutting any unseen lines."""
    for start, end in required:
        for left, right in covered:
            if right < start:
                continue
            if left > end:
                break
            if start < left:
                yield start, left - 1
            start = max(start, right + 1)
            if start > end:
                break
        if start <= end:
            yield start, end


def render(repo, revision, tasks, visible=None, manifest=False):
    plan, files = snapshot(repo, revision, tasks)
    if manifest:
        return json.dumps({"version": "1", "tasks": sorted(tasks), "revision": revision, "instructions": plan}, separators=(",", ":"))
    previous = visible_ranges(repo, visible)
    output = ["Instructions only. Check conditional routes and read all current destinations before editing.",
              "Receipt: " + receipt(repo, revision, plan, tasks)]
    reused = 0
    for item in plan:
        path = item["path"]
        covered = previous.get((path, item["blob"]), [])
        missing = list(remaining(item["lines"], covered))
        if missing != [tuple(span) for span in item["lines"]]:
            reused += 1
        lines = files[path][1].splitlines(keepends=True)
        for start, end in missing:
            output.extend([f"{path} L{start}-{end}", "".join(lines[start-1:end])])
    if reused:
        output.append(f"Reuse visible instructions from {reused} files. All additional ranges are above.")
    return "\n".join(output)


def sizes(repo, revision, tasks):
    """Only aggregate counts cross the boundary into a synthetic evaluation."""
    first = render(repo, revision, tasks)
    # Use the same verified snapshot and simulate retained, visible instructions.
    plan, _ = snapshot(repo, revision, tasks)
    repeat = render(repo, revision, tasks, receipt(repo, revision, plan, tasks))
    return {key: {"characters": len(text) + 1, "bytes": len(text.encode()) + 1}
            for key, text in (("first", first), ("repeat", repeat))}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--ref", required=True, help="Full verified canonical commit ID")
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument("--manifest", action="store_true", help="Ranges only for a file connector")
    mode.add_argument("--sizes", action="store_true", help="Report only first and repeat instruction sizes")
    mode.add_argument("--visible", help="Prior receipt only while all selected instructions remain visible")
    parser.add_argument("tasks", nargs="+", help="Routine tasks and applicable modifiers from CONTRACT.md")
    args = parser.parse_args()
    try:
        if args.sizes:
            print(json.dumps(sizes(ROOT, args.ref, args.tasks)))
        else:
            print(render(ROOT, args.ref, args.tasks, args.visible, args.manifest))
    except (OSError, ValueError, subprocess.CalledProcessError) as error:
        parser.error(f"Load complete required files instead. Selection failed: {error}")


if __name__ == "__main__":
    main()
