"""Bind the read-only Core preview to this instance's GitHub baseline."""
import json
from pathlib import Path
import re
import sys

ROOT = Path(__file__).resolve().parents[3]
sys.dont_write_bytecode = True
sys.path.insert(0, str(ROOT / "2.core/scripts"))
import architecture_sync

BASELINE = "1.plugins/github/architecture-sync.json"


def baseline_for(upstream, head):
    record = json.loads(architecture_sync.git(ROOT, "show", f"{head}:{BASELINE}"))
    if not isinstance(record, dict):
        raise ValueError("Invalid architecture baseline record.")
    repo = record.get("upstream_repository")
    if not isinstance(repo, str) or not re.fullmatch(r"[A-Za-z0-9-]+/[A-Za-z0-9_.-]+", repo):
        raise ValueError("Invalid upstream repository.")
    origin = architecture_sync.git(upstream, "remote", "get-url", "origin").strip()
    if origin not in {f"{prefix}{repo}{suffix}" for prefix in ("https://github.com/", "git@github.com:")
                      for suffix in ("", ".git")}:
        raise ValueError("Upstream origin differs from the recorded repository.")
    return record.get("last_synced_commit"), {BASELINE, "1.plugins/github/repository.md"}


if __name__ == "__main__":
    raise SystemExit(architecture_sync.main(baseline_for))
