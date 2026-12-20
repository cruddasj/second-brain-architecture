"""Run only in synthetic instances with a local bare remote."""
from pathlib import Path
import subprocess
import tempfile
import unittest
from unittest.mock import Mock

import agent_interface as api
from frontmatter import validate_frontmatter
import task_context
import test_check_second_brain_fixtures as fixtures

UID = "be09bf04-fddb-4cc2-b099-dc2559d842cf"
NOTE = "2.core/knowledge/synthetic.md"


def adapter(write=True):
    operations = {"core.run_task": "chat", "core.get_context": "files"}
    if write:
        operations.update({"core.propose_change": "patch", "core.persist_change": "remote"})
    return api.Manifest(version="1", tasks=["answer"], operations=operations,
                        validation=write, scheduling=False, models={"m1": "fixture"},
                        data_policy=dict(retention="unknown", training_use="unknown",
                                         regions=["unknown"], max_context_chars=500, scope="synthetic"))


class ContractTests(unittest.TestCase):
    def test_invalid_declarations(self):
        for update in ({"version": "2"}, {"operations": {"core.override": "invalid"}},
                       {"validation": False}, {"tasks": []}, {"data_policy": {}}):
            with self.assertRaises(ValueError):
                api.Manifest.model_validate(adapter().model_dump() | update)

    def test_budget_and_capability(self):
        request = api.Run(version="1", revision="a"*40, operation="core.run_task", task_id="answer",
                          instruction="Status?", sources={NOTE: "Ready"}, max_context_chars=500)
        self.assertEqual(api.pack(request, adapter()).status, "blocked")
        self.assertIsInstance(api.pack(request, adapter(), synthetic=True), str)
        request.max_context_chars = 1
        self.assertEqual(api.pack(request, adapter(), synthetic=True).status, "blocked")
        request.task_id = "embed"
        self.assertEqual(api.pack(request, adapter(), synthetic=True).status, "unsupported")

    def test_citations_are_bound_to_request(self):
        request = api.Run(version="1", revision="a"*40, operation="core.run_task", task_id="answer",
                          instruction="Status?", sources={NOTE: "Ready"}, max_context_chars=500)
        for bad in (api.Saved(canonical_revision="b"*40), api.Evidence(text="Ready", citations=["other"])):
            with self.assertRaises(ValueError):
                api.Interface(manifest=adapter(), request=request, response=bad)

    def test_generation(self):
        record = ("---\ntitle: Sample\ntype: knowledge\nupdated: 2030-01-01\norigin: generated\n"
                  f"generated_by:\n  plugin_id: {UID}\n  model_id: m1\n"
                  "  template: answer/v1\n  generated_on: 2030-01-01\n---\n")
        self.assertFalse(validate_frontmatter(record, ["knowledge"], {UID: adapter()}))
        self.assertFalse(validate_frontmatter(record, ["knowledge"], {}, {UID}))
        for invalid in (record, record.replace("m1", "m2"), record.replace("01-01", "02-30"),
                        record.split("generated_by")[0] + "---\n"):
            self.assertTrue(validate_frontmatter(invalid, ["knowledge"], {} if invalid == record
                                                 else {UID: adapter()}))

    def test_missing_manifest_duplicate_rules_and_vectors(self):
        with tempfile.TemporaryDirectory() as tmp:
            fixture = fixtures.ValidatorFixture(Path(tmp))
            fixture.write("2.core/CONTRACT.md", "## Shared section\n")
            fixture.write("1.plugins/demo/AGENTS.md", "## Shared section\n")
            errors = []
            api.check_plugins(fixture.root, {UID: "demo"}, errors)
            self.assertEqual(len(errors), 2)
        for file in ("vectors.jsonl", "path/.cache/index.json", "search.faiss", "array.npy"):
            self.assertTrue(api.disposable(file))


class SwitchTests(unittest.TestCase):
    def git(self, *args):
        return subprocess.check_output(["git", "-c", "user.name=Fixture",
            "-c", "user.email=test@example.invalid", *args], cwd=self.repo, text=True,
            stderr=subprocess.PIPE).strip()

    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.repo = Path(tmp.name) / "instance"
        self.fixture = fixtures.ValidatorFixture(self.repo)
        self.fixture.write("2.core/scripts/task-context.md")
        self.fixture.write("2.core/scripts/provider_exit_check.py")
        self.fixture.write("2.core/system/knowledge-compaction-task.md")
        for path in ["AGENTS.md", "2.core/AGENTS.md", task_context.CONTRACT,
                     *(f"2.core/system/{name}.md" for name in task_context.POLICIES)]:
            self.fixture.write(path, (task_context.ROOT / path).read_text())
        self.git("init", "-qb", "main")
        self.git("init", "--bare", "-qb", "main", "../remote")
        self.git("add", ".")
        self.git("commit", "-qm", "test: prepare isolated instance")
        self.git("push", "../remote", "main")
        self.base = self.head()

    def head(self):
        return self.git("ls-remote", "../remote", "refs/heads/main").split()[0]

    def stage(self, log=True):
        example = fixtures.ValidatorRepositoryFixtureTests()
        note = self.fixture.add_knowledge("synthetic", example.transaction_record())
        note.write_text(note.read_text().replace("type: knowledge", "type: knowledge\norigin: human"))
        body = example.transaction_log() if log else "Missing transaction"
        self.fixture.write("2.core/system/activity-log.md", "# Log\n\n" + body)
        self.git("add", ".")
        return api.Persist(version="1", revision=self.base, operation="core.persist_change",
                           proposal_id=self.git("write-tree"))

    def save(self, request, publish, authorised=True, write=True):
        return api.persist(self.repo, request, adapter(write), ["new-record"],
                           authorised=authorised, reviewed_tree=request.proposal_id,
                           canonical_head=self.head, publish=publish)

    def test_denied_and_unsupported(self):
        publish = Mock()
        request = api.Persist(version="1", revision=self.base, operation="core.persist_change",
                              proposal_id="pending")
        self.assertEqual(self.save(request, publish, authorised=False).status, "blocked")
        self.assertEqual(self.save(request, publish, write=False).status, "unsupported")
        self.assertEqual(api.preflight(self.repo, "b"*40, ["new-record"], adapter(),
                                       request.operation, authorised=True).status, "blocked")
        self.assertEqual(self.git("status", "--porcelain"), "")
        publish.assert_not_called()

    def test_visible_receipt_never_grants_authority(self):
        op = "core.propose_change"
        first = api.preflight(self.repo, self.base, ["update-state"], adapter(), op, authorised=True)
        receipt = first.splitlines()[1].split()[-1]
        args = self.repo, self.base, ["update-state", "append-event"], adapter(), op
        self.assertEqual(api.preflight(*args, visible=receipt).status, "blocked")
        self.assertEqual(api.preflight(*args, visible=receipt, authorised=True).count("## Event workflow"), 1)
        self.assertNotIn("## Save gate", api.preflight(*args, visible=receipt, authorised=True))
        self.assertIn("## Save gate", api.preflight(*args, authorised=True))

    def test_incomplete_route(self):
        contract = self.repo / task_context.CONTRACT
        contract.write_text(contract.read_text().replace("write record-relationship-policy *\n", ""))
        self.git("commit", "-qam", "test: simulate missing policy row")
        result = api.preflight(self.repo, self.git("rev-parse", "HEAD"), ["new-record"],
                               adapter(), "core.persist_change", authorised=True)
        self.assertEqual(result.status, "blocked")

    def test_invalid_or_changed_candidate(self):
        publish = Mock()
        request = self.stage(log=False)
        self.assertEqual(self.save(request, publish).status, "blocked")
        self.stage()
        self.assertEqual(self.save(request, publish).status, "blocked")
        publish.assert_not_called()
        self.assertEqual(self.head(), self.base)

    def save_note(self):
        def publish(base, tree):
            self.assertEqual((base, tree), (self.head(), self.git("write-tree")))
            self.git("commit", "-qm", "test: save synthetic note")
            self.git("push", "../remote", "main")
            return self.git("rev-parse", "HEAD")

        request = self.stage()
        self.assertEqual(self.save(request, lambda *_: None).status, "failed")
        revision = self.save(request, publish).canonical_revision
        self.assertEqual(revision, self.head())
        return revision

    def test_switch_from_writer_to_reader(self):
        revision = self.save_note()
        reader = adapter(write=False)
        self.assertIsInstance(api.preflight(self.repo, revision, ["read"], reader, "core.get_context"), str)
        for content in (self.git("show", revision + ":" + NOTE), (self.repo / NOTE).read_text()):
            answer = api.Evidence(text=content.split("[state:synthetic-status] ")[1].splitlines()[0],
                                  citations=[NOTE])
            self.assertEqual((answer.text, answer.citations), ("Ready", [NOTE]))
        self.assertEqual(self.git("status", "--porcelain"), "")
        self.assertEqual(self.head(), revision)
