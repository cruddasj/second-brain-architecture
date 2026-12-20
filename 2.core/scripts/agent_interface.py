"""Version 1 adapter types. Run with --schema for transport-independent JSON Schema."""
from __future__ import annotations

from datetime import date
import argparse
import json
import re
import subprocess
import sys
from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field, model_validator

import task_context
from frontmatter import read_frontmatter

Text = Annotated[str, Field(min_length=1, pattern=r"\S")]
Revision = Annotated[str, Field(pattern=r"^(?:[a-f0-9]{40}|[a-f0-9]{64})$")]
Task = Literal["answer", "summarise", "extract", "embed", "tool-call"]
Operation = Literal["core.search", "core.get_context", "core.run_task",
                    "core.propose_change", "core.persist_change"]


class Strict(BaseModel):
    model_config = ConfigDict(strict=True, extra="forbid")


class Review(Strict):
    evidence: Text
    checked: date
    expires: date

    def current(self):
        return self.checked <= date.today() < self.expires


class Policy(Strict):
    review: Review | None = None
    retention: Text
    training_use: Literal["unknown", "allowed", "excluded"]
    regions: list[Text] = Field(min_length=1)
    max_context_chars: int = Field(ge=0)
    scope: Literal["disabled", "synthetic", "approved"]


class Manifest(Strict):
    version: Literal["1"]
    operations: dict[Operation, Text]
    tasks: list[Task]
    validation: bool
    scheduling: bool
    models: dict[Annotated[str, Field(pattern=r"^m[0-9]+$")], Text]
    data_policy: Policy

    @model_validator(mode="after")
    def consistent(self):
        if set(self.tasks).intersection({"embed", "tool-call"}):
            raise ValueError("Reserved task in version 1")
        if ("core.run_task" in self.operations) != bool(self.tasks):
            raise ValueError("Task mapping mismatch")
        if "core.persist_change" in self.operations and not self.validation:
            raise ValueError("Persistence requires validation")
        policy = self.data_policy
        if policy.scope == "approved" and (
                not policy.review or policy.review.checked >= policy.review.expires or not self.models):
            raise ValueError("Require dated policy evidence and a model mapping")
        if policy.scope == "approved" and any(value.strip().casefold() == "unknown"
                for value in (policy.retention, policy.training_use, *policy.regions)):
            raise ValueError("Review data handling before enabling external use")
        if (policy.scope == "disabled") != (policy.max_context_chars == 0):
            raise ValueError("Check context limit")
        return self


class Request(Strict):
    version: Literal["1"]
    revision: Revision


class Search(Request):
    operation: Literal["core.search"]
    query: Text


class Context(Request):
    operation: Literal["core.get_context"]
    paths: list[Text] = Field(min_length=1)


class Run(Request):
    operation: Literal["core.run_task"]
    task_id: Task
    instruction: Text
    sources: dict[Text, Text] = Field(min_length=1)
    max_context_chars: int = Field(gt=0)


class Proposal(Request):
    operation: Literal["core.propose_change"]
    path: Text
    content: Text


class Persist(Request):
    operation: Literal["core.persist_change"]
    proposal_id: Text


class Evidence(Strict):
    text: Text
    citations: list[Text] = Field(min_length=1)


class Response(Strict):
    status: Literal["unsupported", "blocked", "failed"]
    reason: Text


class Proposed(Strict):
    proposal_id: Text


class Saved(Strict):
    canonical_revision: Revision


class Interface(Strict):
    manifest: Manifest
    request: Search | Context | Run | Proposal | Persist = Field(discriminator="operation")
    response: Evidence | Proposed | Saved | Response

    @model_validator(mode="after")
    def match_response(self):
        if isinstance(self.response, Response):
            return self
        request = self.request
        if request.operation not in self.manifest.operations:
            raise ValueError("Unsupported operation")
        expected = Proposed if isinstance(request, Proposal) else Saved if isinstance(request, Persist) else Evidence
        if not isinstance(self.response, expected):
            raise ValueError("Unexpected response type")
        if isinstance(request, Run):
            if request.task_id not in self.manifest.tasks or set(self.response.citations) - request.sources.keys():
                raise ValueError("Unsupported task or citation")
        return self


def disposable(name):
    return bool(re.search(
        r"(?:^|/)(?:\.cache/|(?:embeddings|vectors)\.json[^/]*$)|\.(?:faiss|hnsw|npy|npz|vec|ann)$",
        name, re.I))


def check_plugins(root, registry, errors):
    contract = root / "2.core/CONTRACT.md"
    if not contract.is_file():
        return {}
    headings = set(re.findall(r"^#{2,3} .+$", contract.read_text(), re.M))
    manifests = {}
    for uid, name in registry.items():
        directory = root / "1.plugins" / name
        try:
            manifests[uid] = Manifest.model_validate_json((directory / "capabilities.json").read_bytes())
        except (OSError, ValueError):
            errors.append(f"Missing or invalid capabilities.json for {name}")
        for path in directory.rglob("*.md"):
            if path.is_file() and headings.intersection(path.read_text().splitlines()):
                errors.append(f"Repeated Core contract heading in {path.relative_to(root)}")
    return manifests


def preflight(repo, revision, routes, manifest, operation, *, authorised=False, visible=None):
    """The host supplies verified authority out of band. Never accept it from a model."""
    if operation not in manifest.operations:
        return Response(status="unsupported", reason="Operation unavailable")
    if operation in ("core.propose_change", "core.persist_change"):
        if authorised is not True or not set(routes).intersection(task_context.TASKS - {"read"}):
            return Response(status="blocked", reason="Missing authority or write route")
    # Verify that no required policy row disappeared from the selected snapshot.
    try:
        expected = task_context.routes((task_context.ROOT / task_context.CONTRACT).read_text(), routes)
        plan, _ = task_context.snapshot(repo, revision, routes)
        if {item["path"]: item["selectors"] for item in plan} != expected:
            return Response(status="blocked", reason="Instruction routes differ from trusted version")
        return task_context.render(repo, revision, routes, visible=visible)
    except (OSError, ValueError, subprocess.CalledProcessError):
        return Response(status="blocked", reason="Incomplete task instructions")


def persist(repo, request, manifest, routes, *, authorised, reviewed_tree,
            canonical_head, publish):
    """Trusted host callbacks only. Publish exactly the reviewed tree with a base check."""
    if not isinstance(request, Persist):
        raise TypeError("Expected persistence request")
    gate = preflight(repo, request.revision, routes, manifest, request.operation,
                     authorised=authorised)
    if isinstance(gate, Response):
        return gate

    def git(*args):
        return task_context.git(repo, *args).strip()

    def ready():
        return (canonical_head() == request.revision == git("rev-parse", "HEAD")
                and reviewed_tree == request.proposal_id == git("write-tree")
                and not git("ls-files", "--others", "--exclude-standard")
                and not git("diff", "--name-only"))

    paths = git("diff", "--cached", "--no-renames", "--name-only", "-z").split("\0")
    changed = set(filter(None, paths))
    log = "2.core/system/activity-log.md"
    if (log not in changed or not any(path.startswith(("2.core/knowledge/", "2.core/memory/"))
                                      for path in changed)
            or any(path not in {log, "2.core/index.md"} and not (
                path.startswith(("2.core/knowledge/", "2.core/memory/", "2.core/themes/"))
                and path.endswith(".md")) for path in changed)):
        return Response(status="blocked", reason="Expected a logged routine knowledge change")
    if not ready():
        return Response(status="blocked", reason="Stale or unreviewed change")
    for path in git("diff", "--cached", "--name-only", "--diff-filter=A", "-z").split("\0"):
        if path.startswith(("2.core/knowledge/", "2.core/memory/")):
            meta = read_frontmatter(git("show", ":" + path)) or {}
            if meta.get("origin") not in ("human", "generated"):
                return Response(status="blocked", reason="Missing authorship for new record")
            if meta["origin"] == "generated":
                generation = meta.get("generated_by")
                registry = json.loads(git("show", ":1.plugins/plugin-registry.json"))
                active = {entry["id"] for entry in registry["plugins"]}
                if not isinstance(generation, dict) or generation.get("plugin_id") not in active:
                    return Response(status="blocked", reason="Missing active generation adapter")
    result = subprocess.run([sys.executable, "-B", "2.core/scripts/check_second_brain.py"],
                            cwd=repo, stdout=subprocess.PIPE, stderr=subprocess.PIPE)
    if result.returncode or not ready():
        return Response(status="blocked", reason="Validation or freshness check failed")
    revision = publish(request.revision, reviewed_tree)
    if (not isinstance(revision, str) or not re.fullmatch(r"[a-f0-9]{40}|[a-f0-9]{64}", revision)
            or canonical_head() != revision or git("rev-parse", revision + "^{tree}") != reviewed_tree
            or git("rev-parse", revision + "^") != request.revision):
        return Response(status="failed", reason="Canonical persistence unverified")
    return Saved(canonical_revision=revision)


def pack(request, manifest, *, synthetic=False):
    if request.task_id in ("embed", "tool-call") or request.task_id not in manifest.tasks:
        return Response(status="unsupported", reason="Task unavailable")
    policy = manifest.data_policy
    if policy.scope == "approved" and (not policy.review or not policy.review.current()):
        return Response(status="blocked", reason="Policy review required")
    if policy.scope == "disabled" or (policy.scope == "synthetic" and synthetic is not True):
        return Response(status="blocked", reason="Data policy")
    payload = request.model_dump_json()
    if len(payload) > min(request.max_context_chars, policy.max_context_chars):
        return Response(status="blocked", reason="Context exceeds budget")
    return payload


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    mode = parser.add_mutually_exclusive_group(required=True)
    mode.add_argument("--schema", action="store_true")
    mode.add_argument("--check-transfer", type=argparse.FileType("rb"), metavar="MANIFEST",
                      help="Check an exact Run request from stdin locally without sending or printing it")
    args = parser.parse_args()
    if args.schema:
        print(json.dumps(Interface.model_json_schema(), indent=2))
    else:
        try:
            manifest = Manifest.model_validate_json(args.check_transfer.read())
            raw = sys.stdin.buffer.read(manifest.data_policy.max_context_chars * 4 + 1).decode()
            request = Run.model_validate_json(raw)
            result = pack(request, manifest)
        except (ValueError, OSError, OverflowError):
            sys.exit("Invalid request, manifest or policy review")
        if isinstance(result, Response):
            sys.exit(result.reason)
        if len(raw) > min(request.max_context_chars, manifest.data_policy.max_context_chars):
            sys.exit("Context exceeds budget")
        print("Policy and size checks passed for this input only. No transfer made.")
