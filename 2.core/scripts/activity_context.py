"""Read the full Activity Log and show the insertion point for a routine prepend."""
from __future__ import annotations

import argparse
from pathlib import Path
import re
import subprocess
import sys
from uuid import UUID

import record_text


LOG = "2.core/system/activity-log.md"


def prepend_context(root: Path, revision: str, transaction: str) -> str:
    """Compare against the caller's verified snapshot before omitting old entries."""
    if not re.fullmatch(r"[0-9a-f]{40}|[0-9a-f]{64}", revision):
        raise ValueError("Supply the full verified canonical commit ID")
    identifier = UUID(transaction)
    if identifier.version != 4 or str(identifier) != transaction:
        raise ValueError("Expected a lowercase UUIDv4")

    path = root / LOG
    if path.resolve() != root.resolve() / LOG or not path.is_file():
        raise ValueError("Expected a regular Activity Log without symbolic links")
    commit = subprocess.check_output(
        ["git", "rev-parse", "--verify", f"{revision}^{{commit}}"], cwd=root, text=True
    ).strip()
    if commit != revision:
        raise ValueError("Expected the full commit ID, not a tag or abbreviated ID")
    snapshot = subprocess.check_output(
        ["git", "cat-file", "blob", f"{revision}:{LOG}"], cwd=root
    )
    current = path.read_bytes()
    if current != snapshot:
        raise ValueError("Activity Log differs from the supplied revision")
    text = current.decode("utf-8")
    if transaction in text.lower():
        raise ValueError("Transaction ID already appears in the Activity Log")

    preamble, *entries = record_text.sections(text)
    if not preamble["text"].strip():
        raise ValueError("Missing Activity Log introduction")
    # Keep the complete first entry as context for the insertion, even if long.
    shown = preamble["text"] + (entries[0]["text"] if entries else "")
    omitted = max(0, len(entries) - 1)
    return f"Checked {LOG} at {revision}. Older H2 sections omitted: {omitted}.\n\n{shown}"


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("revision", help="Verified canonical commit ID")
    parser.add_argument("transaction", help="New transaction UUIDv4")
    args = parser.parse_args()
    try:
        result = prepend_context(Path(__file__).resolve().parents[2], args.revision, args.transaction)
    except (ValueError, OSError, subprocess.CalledProcessError) as error:
        print(f"Cannot prepare Activity Log context: {error}", file=sys.stderr)
        return 1
    sys.stdout.write(result)
    return 0


if __name__ == "__main__":
    sys.exit(main())
