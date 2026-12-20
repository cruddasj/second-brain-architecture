"""Independent expectations for every routine route and session reuse."""
import json
from pathlib import Path
import subprocess
import tempfile
import unittest

import task_context as context

ROOT = context.ROOT


class ContextTests(unittest.TestCase):
    def setUp(self):
        directory = tempfile.TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        self.repo = Path(directory.name)
        self.git("init", "-q")
        self.paths = ["AGENTS.md", "2.core/AGENTS.md", context.CONTRACT] + [
            f"2.core/system/{name}.md" for name in context.POLICIES]
        for path in self.paths:
            file = self.repo / path
            file.parent.mkdir(parents=True, exist_ok=True)
            file.write_bytes((ROOT / path).read_bytes())
        self.rev = self.commit()

    def git(self, *args):
        return subprocess.check_output(["git", "-c", "user.name=Example",
            "-c", "user.email=test@example.invalid", *args], cwd=self.repo, text=True).strip()

    def commit(self):
        self.git("add", ".")
        self.git("commit", "-qm", "test: snapshot public instructions")
        return self.git("rev-parse", "HEAD")

    def test_read_and_connector_match_exact_ranges(self):
        result = context.render(self.repo, self.rev, ["read"])
        manifest = json.loads(context.render(self.repo, self.rev, ["read"], manifest=True))
        self.assertEqual(manifest["revision"], self.rev)
        self.assertEqual([x["path"] for x in manifest["instructions"]],
                         self.paths[:3] + ["2.core/system/operating-rules.md"])
        for item in manifest["instructions"]:
            text = (ROOT / item["path"]).read_text()
            self.assertEqual(self.git("rev-parse", self.rev+":"+item["path"]), item["blob"])
            if item["path"] == context.CONTRACT:
                text = text.split("### Specialist tasks")[0]
            if item["path"].endswith("operating-rules.md"):
                text = text[text.index("## Read workflow"):text.index("## Save gate")]
            self.assertIn(text, result)
        self.assertNotIn("### Specialist tasks", result)
        self.assertNotIn("## Save gate", result)

    def test_save_has_all_gates_once_and_conditional_sections(self):
        result = context.render(self.repo, self.rev, ["update-state", "append-event"])
        for title in ("Knowledge save context", "Write context", "Authorised write outcome",
                      "Save gate", "Authorised save workflow", "Save confirmation", "Privacy and safety",
                      "Canonical checkpoints", "Default write route", "Transaction identity",
                      "Transaction referential integrity", "Remember transaction", "Concurrency and safety",
                      "Authoritative knowledge routes", "Classify before writing", "One authoritative state home",
                      "State update workflow", "Event workflow", "Reciprocal link rule",
                      "Theme model", "Theme selection during a write"):
            self.assertEqual(result.count("# "+title+"\n"), 1, title)
        extra = ["Unattended ambiguity", "Validator coverage", "Emergent-theme proposal",
                 "Reciprocal content-link rule", "Wikilinks", "Orphan checks", "Common ambiguities",
                 "Naming", "Evidence and navigation routes", "System and lifecycle routes",
                 "Cohesion and growth", "Validated frontmatter", "Precise links", "Reading order"]
        full = context.render(self.repo, self.rev, ["new-record", "unattended", "theme", "propose-theme",
            "ambiguous", "naming", "evidence", "lifecycle", "wikilinks", "orphans", "validation"])
        for title in extra:
            self.assertNotIn("# "+title+"\n", result)
            self.assertEqual(full.count("# "+title+"\n"), 1, title)
        self.assertIn("## YYYY-MM-DD Update description", result)
        self.assertNotIn("### Legacy transaction IDs", full)

    def test_stale_or_lost_context(self):
        initial = context.render(self.repo, self.rev, ["read"])
        receipt = initial.splitlines()[1].split()[-1]
        self.assertEqual(initial, context.render(self.repo, self.rev, ["read"], "invalid"))
        same = context.render(self.repo, self.rev, ["read"], receipt)
        self.assertNotIn("## Core invariants", same)
        self.assertIn("Reuse visible instructions from 4 files", same)
        file = self.repo / "2.core/system/operating-rules.md"
        file.write_text(file.read_text().replace("## Read workflow", "## Read workflow\nFresh rule"))
        self.assertEqual(initial, context.render(self.repo, self.rev, ["read"]))
        new = self.commit()
        delta = context.render(self.repo, new, ["read"], receipt)
        self.assertIn("Fresh rule", delta)
        self.assertIn("Reuse visible instructions from 3 files", delta)
        self.assertIn("## Save gate", context.render(self.repo, new, ["update-state"], receipt))
        self.assertIn("## Core invariants", context.render(self.repo, new, ["read"]))

    def test_scope_change_only_emits_missing_policy_ranges(self):
        state = context.render(self.repo, self.rev, ["update-state"])
        receipt = state.splitlines()[1].split()[-1]
        extended = ["update-state", "append-event", "theme"]
        delta = context.render(self.repo, self.rev, extended, receipt)
        self.assertIn("## Event workflow", delta)
        self.assertIn("Reciprocal content-link rule", delta)
        self.assertNotIn("## State update workflow", delta)
        self.assertNotIn("## Save gate", delta)
        self.assertLess(len(delta), len(state) // 3)
        # Chained receipts describe the whole current selection, never a
        # permanent union of everything that was requested in the session.
        narrower = context.render(self.repo, self.rev, ["read"], delta.splitlines()[1].split()[-1])
        self.assertIn("## Read workflow", narrower)
        back = context.render(self.repo, self.rev, extended, narrower.splitlines()[1].split()[-1])
        self.assertIn("## Save gate", back)
        self.assertIn("## State update workflow", back)
        self.assertNotIn("## Core invariants", back)

    def test_receipt_mismatch_falls_back_and_changed_files_reload(self):
        tasks = ["update-state"]
        full = context.render(self.repo, self.rev, tasks)
        receipt = full.splitlines()[1].split()[-1]
        for bad in (receipt.replace("update-state", "new-record"), receipt[:-1], receipt + ".extra",
                    receipt.replace("update-state", "unknown"), "x" * 1025):
            self.assertEqual(context.render(self.repo, self.rev, tasks, bad), full)
        policy = self.repo / "2.core/system/freshness-policy.md"
        policy.write_text(policy.read_text().replace("## State update workflow",
                                                     "## State update workflow\nNew requirement"))
        delta = context.render(self.repo, self.commit(), ["new-record"], receipt)
        self.assertIn("New requirement", delta)
        self.assertIn("## Event workflow", delta)
        self.assertIn("## Validated frontmatter", delta)
        self.assertNotIn("## Save gate", delta)

    def test_range_subtraction_preserves_exact_coverage(self):
        spans = [[], [[1, 10]], [[3, 4], [6, 9]], [[2, 3], [7, 8], [10, 14]], [[4, 4]]]

        def lines(intervals):
            return [n for a, b in intervals for n in range(a, b + 1)]

        for required in spans:
            for visible in spans:
                expected = sorted(set(lines(required)) - set(lines(visible)))
                self.assertEqual(lines(context.remaining(required, visible)), expected)

    def test_sizes_do_not_emit_instructions(self):
        counts = context.sizes(self.repo, self.rev, ["read"])
        self.assertEqual(counts["first"]["characters"],
                         len(context.render(self.repo, self.rev, ["read"])) + 1)
        self.assertLess(counts["repeat"]["bytes"], counts["first"]["bytes"])
        self.assertTrue(all(type(value) is int for row in counts.values() for value in row.values()))

    def test_invalid_or_incomplete_selections_stop(self):
        for task in ("unknown", "base", "write"):
            with self.assertRaises(ValueError):
                context.render(self.repo, self.rev, [task])
        with self.assertRaises(ValueError):
            context.render(self.repo, "HEAD", ["read"])
        for text in ("## Renamed", "## Read workflow\n## Read workflow", "```\n## Read workflow\n```"):
            with self.assertRaises(ValueError):
                context.ranges(text, ["read-workflow"])
