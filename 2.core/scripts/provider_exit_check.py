"""Check an offline, adapter-free copy of the Git index. Never change the source."""
import argparse
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tarfile
import tempfile

from agent_interface import disposable

ROOT = Path(__file__).resolve().parents[2]
SHARED = {"AGENTS.md", "LICENSE.md", ".gitignore", "1.plugins/AGENTS.md",
          "1.plugins/CONTRACT.md", "1.plugins/portability-markers.json",
          "1.plugins/plugin-registry.json", "1.plugins/PLUGIN_TEMPLATE.md",
          "1.plugins/portability.md", "1.plugins/preflight.md"}


def run(root, *args):
    env = {k: v for k, v in os.environ.items() if not k.startswith("GIT_")}
    env.update(GIT_CONFIG_NOSYSTEM="1", GIT_CONFIG_GLOBAL=os.devnull, GIT_ALLOW_PROTOCOL="")
    return subprocess.check_output(args, cwd=root, env=env, stderr=subprocess.STDOUT)


def snapshot(root):
    tracked = run(ROOT, "git", "ls-files", "--stage", "-z").split(b"\0")
    entries = {}
    for line in filter(None, tracked):
        meta, name = line.decode().split("\t", 1)
        if not (name in SHARED or name.startswith(("2.core/", "assets/images/"))):
            continue
        mode, blob, stage = meta.split()
        if mode not in {"100644", "100755"} or stage != "0" or disposable(name):
            raise ValueError("Unexpected file type, index or unresolved conflict")
        if name not in SHARED and Path(name).suffix.lower() not in {
                ".md", ".txt", ".rtf", ".json", ".py", ".jpg", ".jpeg", ".png", ".webp", ".gif"} and Path(name).name != ".gitkeep":
            raise ValueError("Review unsupported export format")
        entries[name] = blob
    for name, blob in entries.items():
        path = root / name
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_bytes(run(ROOT, "git", "cat-file", "blob", blob))
    plugins = root / "1.plugins"
    registry = plugins / "plugin-registry.json"
    data = json.loads(registry.read_text())
    retired = data.get("retired_ids", []) + [item["id"] for item in data["plugins"]]
    registry.write_text(json.dumps({"plugins": [], "retired_ids": retired}) + "\n")
    (plugins / "root-shims.json").write_text('{"root_shims":[]}\n')
    (plugins / "README.md").write_text("# No active adapters\n\n[Contract](CONTRACT.md)\n")
    (root / "README.md").write_text("# Offline copy\n\n[Start here](2.core/README.md)\n")


def rebuild(root):
    retrieval = ROOT / "3.add-ons/knowledge-retrieval/retrieve.py"
    if retrieval.is_file():
        command = (sys.executable, str(retrieval), "--repo", str(root), "--ref", "HEAD",
                   "--json", "search", "Core memory")
        first = run(root, *command)
        cache = root / "3.add-ons/knowledge-retrieval/.cache/index.json"
        cache.unlink()
        if first != run(root, *command) or b"2.core/memory/core.md" not in first:
            raise ValueError("Search changed after rebuilding")
        shutil.rmtree(root / "3.add-ons")
    browser = Path("3.add-ons/browser-explorer")
    if (ROOT / browser).is_dir():
        for part in ("scripts", "offline"):
            shutil.copytree(ROOT / browser / part, root / browser / part,
                            ignore=shutil.ignore_patterns("node_modules", ".cache", "__pycache__"))
        (root / browser / "node_modules").symlink_to(ROOT / browser / "node_modules",
                                                    target_is_directory=True)
        run(root, "node", str(browser / "scripts/build-brain-data.mjs"))
        result = json.loads((root / browser / "public/brain-data.json").read_bytes())
        if not any(f["path"] == "2.core/index.md" for f in result["markdown"]["files"]):
            raise ValueError("Explorer missed Core index")


def drill(root, export=None):
    snapshot(root)
    run(root, "git", "init", "-q")
    run(root, "git", "add", "-f", ".")
    run(root, sys.executable, "-B", "2.core/scripts/check_second_brain.py")
    run(root, "git", "-c", "user.name=Fixture", "-c", "user.email=test@example.invalid",
        "commit", "-qm", "test: reconstruct portable snapshot")
    files = run(root, "git", "ls-files", "-z").decode().split("\0")
    rebuild(root)
    if export:
        with os.fdopen(os.open(export, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600), "wb") as output:
            with tarfile.open(fileobj=output, mode="w:gz") as archive:
                for name in filter(None, files):
                    archive.add(root / name, arcname=name, recursive=False)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--export", type=Path, help="New private archive outside this checkout")
    args = parser.parse_args()
    if args.export and args.export.resolve().is_relative_to(ROOT):
        parser.error("Choose a private path outside the repository")
    with tempfile.TemporaryDirectory() as directory:
        try:
            drill(Path(directory), args.export)
        except subprocess.CalledProcessError as error:
            sys.exit("Offline check failed: " + error.output.decode(errors="replace")[-1500:])
    print("Offline validation and available rebuild checks passed.")
