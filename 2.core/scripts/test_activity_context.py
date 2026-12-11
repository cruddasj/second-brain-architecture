"""Only synthetic logs in temporary Git repositories."""
from pathlib import Path
import subprocess
import tempfile
import unittest
from uuid import uuid4

from activity_context import LOG, prepend_context


INTRO = "# Activity log\n\nPrepend entries below.\n\n"
NEWEST = "## Latest entry\n\nDetails\n\n```text\n## Example\n```\n\n"


class ActivityContextTests(unittest.TestCase):
    def setUp(self):
        directory = tempfile.TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        self.root = Path(directory.name)
        self.log = self.root / LOG
        self.log.parent.mkdir(parents=True)
        self.transaction = str(uuid4())
        self.git("init", "-q")

    def git(self, *args):
        return subprocess.check_output(["git", *args], cwd=self.root, text=True).strip()

    def snapshot(self, text):
        self.log.write_text(text, encoding="utf-8")
        self.git("add", LOG)
        self.git("-c", "user.name=Fixture", "-c", "user.email=fixture@example.invalid",
                 "commit", "-qm", "Synthetic log")
        return self.git("rev-parse", "HEAD")

    def test_empty_history_keeps_full_introduction(self):
        revision = self.snapshot(INTRO)
        result = prepend_context(self.root, revision, self.transaction)
        self.assertTrue(result.endswith(INTRO))
        self.assertIn("omitted: 0", result)

    def test_prepend_context_is_independent_of_history_length(self):
        text = INTRO + NEWEST + "".join(f"## Earlier {i}\nOld detail\n" for i in range(500))
        revision = self.snapshot(text)
        result = prepend_context(self.root, revision, self.transaction)
        self.assertIn(revision, result)
        self.assertIn("omitted: 500", result)
        self.assertEqual(result.split("\n\n", 1)[1], INTRO + NEWEST)
        self.assertEqual(self.log.read_text(encoding="utf-8"), text)
        self.assertEqual(self.git("status", "--porcelain"), "")

    def test_collision_in_hidden_history_fails(self):
        revision = self.snapshot(INTRO + NEWEST + f"## Earlier\n- Transaction: {self.transaction}\n")
        with self.assertRaisesRegex(ValueError, "already appears"):
            prepend_context(self.root, revision, self.transaction)

    def test_changed_history_fails_even_when_head_entry_is_unchanged(self):
        revision = self.snapshot(INTRO + NEWEST + "## Earlier\nOriginal\n")
        self.log.write_text(INTRO + NEWEST + "## Earlier\nChanged\n", encoding="utf-8")
        with self.assertRaisesRegex(ValueError, "differs"):
            prepend_context(self.root, revision, self.transaction)

    def test_symbolic_link_is_rejected(self):
        revision = self.snapshot(INTRO)
        target = self.log.rename(self.root / "elsewhere.md")
        self.log.symlink_to(target)
        with self.assertRaisesRegex(ValueError, "symbolic links"):
            prepend_context(self.root, revision, self.transaction)

    def test_requires_immutable_revision_and_canonical_uuid(self):
        revision = self.snapshot(INTRO)
        with self.assertRaises(ValueError):
            prepend_context(self.root, "HEAD", self.transaction)
        with self.assertRaises(ValueError):
            prepend_context(self.root, revision, "00000000-0000-0000-0000-000000000000")
