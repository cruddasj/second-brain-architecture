import tempfile
import unittest
from unittest.mock import patch
from pathlib import Path

import check_second_brain as check


class PublicLaunchLinkTests(unittest.TestCase):
    def test_only_exact_launch_link_in_explorer_readme_is_exempt(self):
        link = ("[Open the hosted Second Brain Explorer (external site)]"
                "(https://cruddasj.github.io/second-brain-architecture/)")
        with tempfile.TemporaryDirectory() as directory:
            addons = Path(directory)
            readme = addons / "browser-explorer/README.md"
            readme.parent.mkdir()
            with patch.object(check, "ADDONS", addons):
                readme.write_text(link, encoding="utf-8")
                self.assertFalse(check.text_has_portability_marker(check.portability_scan_text(readme), "github"))
                for content in (link + "\nUse GitHub hosting", link + "\n" + link,
                                link.replace("architecture/)", "architecture/other)")):
                    readme.write_text(content, encoding="utf-8")
                    self.assertTrue(check.text_has_portability_marker(check.portability_scan_text(readme), "github"))
                other = addons / "browser-explorer/other.md"
                other.write_text(link, encoding="utf-8")
                self.assertTrue(check.text_has_portability_marker(check.portability_scan_text(other), "github"))


class RepositoryConfigTests(unittest.TestCase):
    def test_valid_config_is_parsed(self):
        errors = []
        categories, themes = check.parse_repository_config(
            {
                "knowledge_categories": ["about-me", "projects"],
                "required_theme_pages": ["finances.md"],
            },
            errors,
        )
        self.assertEqual(errors, [])
        self.assertEqual(categories, ("about-me", "projects"))
        self.assertEqual(themes, ("finances.md",))

    def test_invalid_config_paths_are_rejected(self):
        errors = []
        check.parse_repository_config(
            {
                "knowledge_categories": ["../outside"],
                "required_theme_pages": ["themes/finances.md"],
            },
            errors,
        )
        self.assertEqual(len(errors), 2)

    def test_configured_requirements_build_paths(self):
        files, dirs = check.configured_requirements(
            ("custom-area",), ("custom-theme.md",)
        )
        self.assertTrue(files[0].as_posix().endswith("2.core/themes/custom-theme.md"))
        self.assertTrue(dirs[0].as_posix().endswith("2.core/knowledge/custom-area"))


class RootShimTests(unittest.TestCase):
    def test_valid_root_shim_register_is_parsed(self):
        errors = []
        shims = check.parse_root_shims(
            {
                "root_shims": [
                    {
                        "path": "TOOL.md",
                        "plugin": "vendor",
                        "exact_content": "@AGENTS.md\n",
                    }
                ]
            },
            errors,
        )
        self.assertEqual(errors, [])
        self.assertEqual(shims, {"TOOL.md": ("vendor", "@AGENTS.md\n")})

    def test_nested_root_shim_path_is_rejected(self):
        errors = []
        shims = check.parse_root_shims(
            {
                "root_shims": [
                    {
                        "path": "nested/TOOL.md",
                        "plugin": "vendor",
                        "exact_content": "@AGENTS.md\n",
                    }
                ]
            },
            errors,
        )
        self.assertEqual(shims, {})
        self.assertEqual(len(errors), 1)


class PluginRegistryTests(unittest.TestCase):
    def test_valid_registry_is_parsed(self):
        errors = []
        registry = check.parse_plugin_registry(
            {
                "plugins": [
                    {
                        "id": "550e8400-e29b-41d4-a716-446655440000",
                        "path": "vendor",
                    }
                ]
            },
            errors,
        )
        self.assertEqual(errors, [])
        self.assertEqual(
            registry,
            {"550e8400-e29b-41d4-a716-446655440000": "vendor"},
        )

    def test_non_v4_or_duplicate_registry_entries_are_rejected(self):
        errors = []
        registry = check.parse_plugin_registry(
            {
                "plugins": [
                    {
                        "id": "550e8400-e29b-11d4-a716-446655440000",
                        "path": "vendor",
                    },
                    {
                        "id": "9f7c2e13-8b65-4d2a-a6f1-6cbe7e649b77",
                        "path": "vendor",
                    },
                    {
                        "id": "6fa459ea-ee8a-4ca4-894e-db77e160355e",
                        "path": "vendor",
                    },
                ]
            },
            errors,
        )
        self.assertEqual(
            registry,
            {"9f7c2e13-8b65-4d2a-a6f1-6cbe7e649b77": "vendor"},
        )
        self.assertEqual(len(errors), 2)


class SourceReferenceTests(unittest.TestCase):
    PLUGIN_ID = "550e8400-e29b-41d4-a716-446655440000"

    def check_note(self, body):
        with tempfile.TemporaryDirectory() as temp_dir:
            source_root = Path(temp_dir)
            (source_root / "note.md").write_text(body, encoding="utf-8")
            errors = []
            check.check_source_note_references(
                errors,
                {self.PLUGIN_ID: "vendor"},
                source_root,
            )
            return errors

    def test_direct_source_requires_original_source(self):
        self.assertEqual(
            self.check_note("- Source kind: direct\n- Original source: https://example.test\n"),
            [],
        )
        self.assertEqual(len(self.check_note("- Source kind: direct\n")), 1)

    def test_plugin_source_uses_registered_opaque_reference(self):
        self.assertEqual(
            self.check_note(
                f"- Source kind: plugin\n"
                f"- Plugin ID: {self.PLUGIN_ID}\n"
                "- Plugin provider resource ID: opaque-123\n"
            ),
            [],
        )

    def test_plugin_source_rejects_unknown_id_and_original_source(self):
        errors = self.check_note(
            "- Source kind: plugin\n"
            "- Plugin ID: 6fa459ea-ee8a-4ca4-894e-db77e160355e\n"
            "- Plugin provider resource ID: opaque-123\n"
            "- Original source: https://provider.test/item/opaque-123\n"
        )
        self.assertEqual(len(errors), 2)


    def test_reference_uses_visible_record_and_purpose_only(self):
        note = (
            "## Source record\n- Storage mode: reference\n- Source kind: plugin\n"
            f"- Plugin ID: {self.PLUGIN_ID}\n- Plugin provider resource ID: file-1\n"
            "## When to consult\nWorkshop arrangements\n"
            "## Source-note event log\n- Plugin ID: previous\n"
        )
        self.assertEqual(self.check_note(note), [])
        for old, new in (
            ("- Storage mode: reference", "## Elsewhere\n- Storage mode: reference"),
            ("reference", "unknown"),
            ("reference", ""),
            ("reference", "reference\n- Storage mode: reference"),
            ("file-1", "https://example.test/item"),
            ("file-1", ""),
            ("file-1", "file-1\n- Plugin provider resource ID: file-2"),
            ("Workshop arrangements", "<!-- missing -->"),
            ("When to consult", "Other"),
            ("Source record", "Other"),
        ):
            with self.subTest(new=new):
                self.assertTrue(self.check_note(note.replace(old, new)))

    def test_direct_reference_and_legacy_ingestion(self):
        body = "## Source record\n- Source kind: direct\n- Original source: guide.txt\n"
        self.assertEqual(self.check_note(body + "## Summary\nWorkshop guide"), [])
        reference = body + "- Storage mode: reference\n## When to consult\nArrival"
        self.assertEqual(self.check_note(reference), [])
        self.assertTrue(self.check_note(reference.replace("guide.txt", "")))

    def test_retired_plugin_preserves_reference_without_resolving(self):
        retired = set()
        errors = []
        active = check.parse_plugin_registry(
            {"plugins": [], "retired_ids": [self.PLUGIN_ID]}, errors, retired
        )
        self.assertEqual(active, {})
        self.assertEqual(retired, {self.PLUGIN_ID})
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            (root / "note.md").write_text(
                f"- Source kind: plugin\n- Plugin ID: {self.PLUGIN_ID}\n"
                "- Plugin provider resource ID: opaque-123\n", encoding="utf-8"
            )
            with patch("builtins.print") as output:
                check.check_source_note_references(errors, active, root, retired=retired)
                self.assertIn("retired Plugin ID", output.call_args.args[0])
        self.assertEqual(errors, [])

    def test_invalid_retired_registry_entries(self):
        active = [{"id": self.PLUGIN_ID, "path": "vendor"}]
        for plugins, retired in (
            (active, [self.PLUGIN_ID]), ([], [self.PLUGIN_ID] * 2),
            ([], ["invalid"]), ([], self.PLUGIN_ID),
        ):
            with self.subTest(retired=retired):
                errors = []
                check.parse_plugin_registry({"plugins": plugins, "retired_ids": retired}, errors)
                self.assertTrue(errors)


class PortabilityMarkerTests(unittest.TestCase):
    def test_simple_marker_uses_token_boundaries(self):
        self.assertTrue(check.text_has_portability_marker("use x3 for this", "x3"))
        self.assertFalse(
            check.text_has_portability_marker("prefixx3suffix", "x3")
        )

    def test_path_style_marker_uses_literal_matching(self):
        self.assertTrue(
            check.text_has_portability_marker("load .vendor/rules", ".vendor/")
        )

    def test_core_governance_paths_are_scanned(self):
        self.assertTrue(
            check.is_portability_scanned_path(
                check.CORE / "system/operating-rules.md", check.CORE
            )
        )

    def test_saved_knowledge_paths_are_not_scanned(self):
        for relative in (
            "knowledge/projects/example.md",
            "memory/core.md",
            "sources/notes/example.md",
            "themes/example.md",
        ):
            with self.subTest(relative=relative):
                self.assertFalse(
                    check.is_portability_scanned_path(check.CORE / relative, check.CORE)
                )


class RawSourceFormatTests(unittest.TestCase):
    def test_allowed_raw_source_formats_are_accepted_case_insensitively(self):
        with tempfile.TemporaryDirectory() as temp_dir:
            raw = Path(temp_dir)
            (raw / ".gitkeep").write_text("", encoding="utf-8")
            (raw / "one.txt").write_text("one", encoding="utf-8")
            (raw / "two.RTF").write_text(r"{\rtf1 two}", encoding="utf-8")
            nested = raw / "collection"
            nested.mkdir()
            (nested / "three.Md").write_text("# Three", encoding="utf-8")

            errors = []
            check.check_raw_source_formats(errors, raw)
            self.assertEqual(errors, [])

    def test_other_raw_source_formats_are_rejected(self):
        with tempfile.TemporaryDirectory() as temp_dir:
            raw = Path(temp_dir)
            (raw / "document.pdf").write_bytes(b"%PDF")

            errors = []
            check.check_raw_source_formats(errors, raw)
            self.assertEqual(len(errors), 1)
            self.assertIn("document.pdf", errors[0])
            self.assertIn(".md, .rtf, .txt", errors[0])


if __name__ == "__main__":
    unittest.main()
