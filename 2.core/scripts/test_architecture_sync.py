"""Three-way previews in two unrelated, synthetic repositories."""
import json
from pathlib import Path
import subprocess
import tempfile
import unittest

import architecture_sync as sync


def commit(repo, files):
    for name, text in files.items():
        path = repo / name
        if text is None:
            path.unlink()
        else:
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_text(text, encoding="utf-8")
    sync.git(repo, "add", ".")
    sync.git(repo, "-c", "user.name=Example", "-c", "user.email=test@example.invalid",
             "commit", "-qm", "test: create synthetic snapshot")
    return sync.git(repo, "rev-parse", "HEAD").strip()


class PreviewTests(unittest.TestCase):
    def setUp(self):
        directory = tempfile.TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        self.upstream = Path(directory.name) / "distribution"
        self.instance = Path(directory.name) / "instance"
        for repo in (self.upstream, self.instance):
            repo.mkdir()
            subprocess.run(["git", "init", "-q", str(repo)], check=True)
        original = dict.fromkeys(["update", "adapted", "both", "remove", "gone", "same", "old"], "v1")
        self.base = commit(self.upstream, original)
        self.target = commit(self.upstream, {
            "update": "v2", "both": "v2", "remove": None, "gone": None, "same": "v2",
            "added": "v2", "old": None, "renamed": "v1", "1.plugins/example/config.json": "{}",
            "2.core/memory/core.md": "template", "collision": "new",
        })
        self.head = commit(self.instance, {
            **original, "adapted": "custom", "both": "custom", "same": "v2", "gone": "custom",
            "collision": "different", "2.core/knowledge/synthetic.md": "local only",
        })

    def test_preview_is_repeatable_and_preserves_instance(self):
        def report():
            return sync.preview(self.upstream, self.base, self.target, self.instance)

        first = report()
        self.assertEqual(first, report())
        self.assertEqual(first["instance"], self.head)
        self.assertEqual(first["counts"]["instance_only"], 1)
        self.assertNotIn("synthetic.md", json.dumps(first))
        self.assertEqual({c["path"]: c["status"] for c in first["changes"]}, {
            "update": "update", "adapted": "local_change", "both": "conflict",
            "remove": "review_deletion", "gone": "conflict", "same": "already_applied",
            "added": "addition", "old": "review_deletion", "renamed": "addition",
            "1.plugins/example/config.json": "review_plugin", "2.core/memory/core.md": "instance_owned",
            "collision": "conflict",
        })
        for repo, revision in ((self.upstream, self.target), (self.instance, self.head)):
            self.assertEqual(sync.git(repo, "rev-parse", "HEAD").strip(), revision)
            self.assertEqual(sync.git(repo, "status", "--porcelain"), "")

    def test_reject_unknown_reversed_and_dirty_inputs(self):
        for base, target in ((None, self.target), (self.base, "HEAD"), ("0"*40, self.target),
                             (self.target, self.base)):
            with self.subTest(base=base, target=target), self.assertRaises(ValueError):
                sync.preview(self.upstream, base, target, self.instance)
        (self.instance / "pending").touch()
        with self.assertRaisesRegex(ValueError, "clean"):
            sync.preview(self.upstream, self.base, self.target, self.instance)


if __name__ == "__main__":
    unittest.main()
