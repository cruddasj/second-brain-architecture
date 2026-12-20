"""Policy, boundary and marker regressions using disposable files."""
from datetime import date, timedelta
import json
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest
from unittest.mock import patch

import agent_interface as api
import check_second_brain as check
from test_agent_interface import adapter
from test_check_second_brain_fixtures import ValidatorFixture


class BoundaryTests(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name)
        self.fixture = ValidatorFixture(self.root)

    def test_root_and_example_integration(self):
        for name in ("README.md", "SETUP.md", "setup.py", "2.core/examples/tutorial.md"):
            self.fixture.write(name, "Use fixture-provider for every save.")
        self.fixture.write(".github/workflows/extra.yml", "name: check")
        result = self.fixture.run()
        self.assertEqual(result.returncode, 1)
        for name in ("README.md", "SETUP.md", "setup.py", "tutorial.md", "extra.yml"):
            self.assertIn(name, result.stdout)

    def test_platform_exception_is_narrow(self):
        name = ".github/workflows/approved.yml"
        markers = ("fixture-platform",)
        text = "name: fixture-platform\n"
        path = self.fixture.write(name, text)
        entries = {name: {"plugin": "hosting", "lines_sha256": check.platform_digest(text, markers)}}

        def scan():
            errors = []
            with patch.object(check, "ROOT", self.root):
                check.check_root_portability(errors, {}, entries, {"id": "hosting"},
                                             ("fixture-provider",), markers)
            return errors

        self.assertFalse(scan())
        for addition in ("# fixture-platform policy", "# fixture-provider policy"):
            path.write_text(text + addition)
            self.assertTrue(scan())
        path.unlink()
        self.assertTrue(scan())

    def test_identifiers_do_not_hide_imports_comments_or_literals(self):
        marker = "offset"
        for extra, expected in (("", False), ("# Offset instructions", True),
                                ("import offset", True), ("print('Offset')", True)):
            path = self.fixture.write("example.py", "offset = 1\nx = offset\n" + extra)
            self.assertEqual(check.text_has_portability_marker(check.portability_scan_text(path), marker),
                             expected)


class TransferTests(unittest.TestCase):
    def test_review_and_exact_text_budget(self):
        request = api.Run(version="1", revision="a"*40, operation="core.run_task", task_id="answer",
                          instruction="Status?", sources={"note": "Ready"}, max_context_chars=500)
        manifest = adapter().model_dump()
        policy = manifest["data_policy"]
        policy.update(scope="approved", regions=["sample"], retention="one day", training_use="excluded")
        with self.assertRaises(ValueError):
            api.Manifest.model_validate(manifest)
        today = date.today()
        policy["review"] = dict(evidence="synthetic review", checked=str(today),
                                expires=str(today + timedelta(days=1)))
        with tempfile.TemporaryDirectory() as tmp:
            file = Path(tmp) / "manifest.json"

            def run(payload):
                file.write_text(json.dumps(manifest))
                result = subprocess.run([sys.executable, api.__file__, "--check-transfer", str(file)],
                                        input=payload, capture_output=True, text=True)
                self.assertNotIn("Ready", result.stdout + result.stderr)
                return result.returncode

            payload = request.model_dump_json()
            self.assertEqual(run(payload), 0)
            self.assertNotEqual(run(payload + " " * 500), 0)
            policy["review"]["expires"] = str(today)
            self.assertNotEqual(run(payload), 0)
