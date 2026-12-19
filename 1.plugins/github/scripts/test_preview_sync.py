"""Exercise the adapter offline with unrelated synthetic Git histories."""
import json
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
import unittest

import preview_sync as adapter


class AdapterTests(unittest.TestCase):
    def test_preview_uses_committed_baseline_and_checks_origin(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        instance, upstream = (Path(temp.name) / name for name in ("instance", "upstream"))

        def git(repo, *args):
            return subprocess.check_output(
                ["git", "-c", "user.name=Example", "-c", "user.email=test@example.invalid", *args],
                cwd=repo, text=True).strip()

        for repo in (instance, upstream):
            repo.mkdir()
            git(repo, "init", "-q")
        git(upstream, "remote", "add", "origin", "https://github.com/example/scaffold.git")
        (upstream / "guide.md").write_text("old")
        git(upstream, "add", ".")
        git(upstream, "commit", "-qm", "test: establish baseline")
        base = git(upstream, "rev-parse", "HEAD")
        (upstream / "guide.md").write_text("new")
        git(upstream, "commit", "-qam", "test: change guide")
        target = git(upstream, "rev-parse", "HEAD")
        for path in ("2.core/scripts/architecture_sync.py", "1.plugins/github/scripts/preview_sync.py"):
            (instance / path).parent.mkdir(parents=True)
            shutil.copyfile(adapter.ROOT / path, instance / path)
        (instance / adapter.BASELINE).write_text(json.dumps({
            "upstream_repository": "example/scaffold", "last_synced_commit": base}))
        (instance / "guide.md").write_text("custom")
        git(instance, "add", ".")
        git(instance, "commit", "-qm", "test: configure instance")

        def run():
            return subprocess.run([sys.executable, "1.plugins/github/scripts/preview_sync.py",
                                   "--dry-run", "--upstream", str(upstream), "--target", target],
                                  cwd=instance, text=True, capture_output=True)

        result = run()
        self.assertEqual(result.returncode, 1, result.stderr)
        self.assertEqual(json.loads(result.stdout)["counts"]["conflict"], 1)
        self.assertEqual(git(instance, "status", "--porcelain"), "")
        git(upstream, "remote", "set-url", "origin", "https://github.com/example/other.git")
        result = run()
        self.assertEqual(result.returncode, 2)
        self.assertIn("origin differs", result.stderr)
