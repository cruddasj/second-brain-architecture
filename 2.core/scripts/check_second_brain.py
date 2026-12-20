#!/usr/bin/env python3
"""Validate the portable three-layer second-brain repository."""

from __future__ import annotations

import json
import hashlib
import ast
import tokenize
import contextlib
import io
import os
import shutil
import subprocess
import argparse
import re
import sys
from pathlib import Path
from urllib.parse import unquote
from urllib.parse import quote
import posixpath

# Both commands are read-only, including Python import caches.
sys.dont_write_bytecode = True
VALIDATOR_IMPORT_ERROR = None
try:
    import agent_interface
    import record_text
    from frontmatter import validate_frontmatter
except ImportError as error:
    # Health checks still report local setup when record dependencies are absent.
    VALIDATOR_IMPORT_ERROR = error


ROOT = Path(__file__).resolve().parents[2]
CORE = ROOT / "2.core"
PLUGINS = ROOT / "1.plugins"
ADDONS = ROOT / "3.add-ons"
INDEX = CORE / "index.md"
REPOSITORY_CONFIG = CORE / "system/repository-config.json"
RAW_SOURCES = CORE / "sources/raw"
SOURCE_NOTES = CORE / "sources/notes"
PLUGIN_REGISTRY = PLUGINS / "plugin-registry.json"

ARCHITECTURE_REQUIRED_FILES = (
    ROOT / "README.md",
    ROOT / "AGENTS.md",
    ROOT / "LICENSE.md",
    CORE / "README.md",
    CORE / "AGENTS.md",
    CORE / "CONTRACT.md",
    CORE / "docs/research.md",
    INDEX,
    CORE / "memory/core.md",
    CORE / "system/directory.md",
    CORE / "system/operating-rules.md",
    CORE / "system/freshness-policy.md",
    CORE / "system/freshness-audit-task.md",
    CORE / "system/theme-review-task.md",
    CORE / "system/integration-design-policy.md",
    CORE / "system/public-release-policy.md",
    CORE / "scripts/scan_compaction.py",
    CORE / "scripts/test_scan_compaction.py",
    CORE / "system/source-control-policy.md",
    CORE / "system/theme-and-decision-policy.md",
    CORE / "system/activity-log.md",
    CORE / "system/source-register.md",
    CORE / "system/source-reference-policy.md",
    REPOSITORY_CONFIG,
    CORE / "themes/index.md",
    CORE / "templates/decision-record.md",
    CORE / "scripts/check_second_brain.py",
    CORE / "scripts/audit_freshness.py",
    CORE / "scripts/test_audit_freshness.py",
    CORE / "scripts/test_check_second_brain.py",
    PLUGINS / "README.md",
    PLUGINS / "AGENTS.md",
    PLUGINS / "CONTRACT.md",
    PLUGINS / "plugin-registry.json",
    PLUGINS / "portability-markers.json",
    PLUGINS / "root-shims.json",
)
ARCHITECTURE_REQUIRED_DIRS = (
    "assets/images",
    "2.core/memory",
    "2.core/knowledge",
    "2.core/sources/raw",
    "2.core/sources/notes",
    "2.core/themes",
    "2.core/archive",
    "1.plugins",
)
ALLOWED_TOP_LEVEL = {
    # Optional, provider-neutral setup, development and security entry points.
    "setup.py",
    "SETUP.md",
    ".pre-commit-config.yaml",
    "SECURITY.md",
    ".git",
    ".github",
    ".gitignore",
    "README.md",
    "AGENTS.md",
    "LICENSE.md",
    "assets",
    "1.plugins",
    "2.core",
    "3.add-ons",
}
IGNORED_TOP_LEVEL = {
    "__pycache__",
    ".venv",
    ".next",
    ".sites-runtime",
    "dist",
    "node_modules",
}
EXCLUDED_PARTS = {
    ".git",
    ".next",
    ".sites-runtime",
    ".wrangler",
    "dist",
    "node_modules",
    "outputs",
    "out",
}
ALLOWED_RAW_SOURCE_SUFFIXES = {".txt", ".rtf", ".md"}
CATEGORY_PATTERN = re.compile(r"^[a-z0-9][a-z0-9-]*$")
THEME_PAGE_PATTERN = re.compile(r"^[a-z0-9][a-z0-9-]*\.md$")
PLUGIN_PATH_PATTERN = re.compile(r"^[a-z0-9][a-z0-9-]*$")
UUID4_PATTERN = re.compile(
    r"^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$"
)

ENTRY_PATTERN = re.compile(r"^- \[(state|event):([a-z0-9][a-z0-9-]*)\](.*)$")
DATE_PATTERN = re.compile(r"\b\d{4}-\d{2}-\d{2}\b")
SOURCE_FIELD_PATTERN = re.compile(r"^- ([A-Za-z][A-Za-z ]*):[ \t]*(.*?)[ \t]*$", re.MULTILINE)
SECRET_PATTERNS = (
    re.compile(r"-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----"),
    re.compile(r"\bgh[pousr]_[A-Za-z0-9]{30,}\b"),
    re.compile(r"\bsk-[A-Za-z0-9_-]{20,}\b"),
)
PORTABILITY_MARKER_REGISTER = PLUGINS / "portability-markers.json"
ROOT_SHIM_REGISTER = PLUGINS / "root-shims.json"
PORTABILITY_SCAN_SUFFIXES = {
    ".md",
    ".json",
    ".js",
    ".mjs",
    ".ts",
    ".tsx",
    ".py",
    ".sh",
    ".yaml",
    ".yml",
}
PORTABILITY_SCAN_EXCLUSIONS = {
    CORE / "system/activity-log.md",
}
CORE_PORTABILITY_SCAN_ROOTS = (
    CORE / "scripts",
    CORE / "examples",
    CORE / "README.md",
    CORE / "AGENTS.md",
    CORE / "CONTRACT.md",
    CORE / "system",
    CORE / "templates",
    CORE / "docs",
)


def has_frontmatter(path: Path) -> bool:
    lines = path.read_text(encoding="utf-8").splitlines()
    return len(lines) >= 3 and lines[0].strip() == "---" and "---" in lines[1:]


def is_raw_source(path: Path) -> bool:
    try:
        path.resolve().relative_to(RAW_SOURCES.resolve())
    except ValueError:
        return False
    return True


def make_link_index(markdown_files):
    return record_text.LinkIndex({p.relative_to(ROOT).as_posix(): p.read_text(encoding='utf-8') for p in markdown_files})


def link_destinations(text, path, index, definition_source=None):
    current = path.relative_to(ROOT).as_posix()
    for destination in record_text.links(text, definition_source):
        if destination.startswith('[['):
            try:
                target, fragment = index.resolve(current, destination)
            except ValueError:
                continue  # Full-file validation reports unresolved/ambiguous wikilinks.
            relative = posixpath.relpath(target, posixpath.dirname(current))
            yield quote(relative, safe='/') + ('#' + quote(fragment) if fragment else '')
        else:
            yield destination


def local_links(path: Path, index=None) -> list[str]:
    index = index or make_link_index(tracked_markdown())
    return [target[0] for destination in link_destinations(path.read_text(encoding="utf-8"), path, index)
            if (target := record_text.local_target(destination)) and target[0]]


def check_record_links(errors: list[str], markdown_files: list[Path]) -> None:
    """Check precise record links, identity uniqueness and direct backlinks."""
    identities: dict[str, Path] = {}
    texts = {p.resolve(): p.read_text(encoding="utf-8") for p in markdown_files}
    index = make_link_index(markdown_files)
    knowledge = (CORE / "knowledge").resolve()
    memory = (CORE / "memory").resolve()
    source_notes = (CORE / "sources/notes").resolve()
    def authoritative(p: Path) -> bool:
        return p.is_relative_to(knowledge) or p.is_relative_to(memory)
    for path, text in texts.items():
        is_record = authoritative(path) or path.is_relative_to(source_notes)
        if not is_record:
            continue
        record_id = record_text.metadata(text).get("record_id")
        if record_id:
            if not isinstance(record_id, str) or not UUID4_PATTERN.fullmatch(record_id):
                errors.append(f"Invalid record_id: {path.relative_to(ROOT)}")
            elif record_id in identities:
                errors.append(f"Duplicate record_id: {path.relative_to(ROOT)} and {identities[record_id].relative_to(ROOT)}")
            else:
                identities[record_id] = path
        for destination in link_destinations(text, path, index):
            target = record_text.local_target(destination)
            if not target:
                continue
            filename, fragment = target
            resolved = (path.parent / filename).resolve() if filename else path
            if fragment and resolved in texts and fragment not in record_text.anchors(texts[resolved]):
                errors.append(f"Broken record anchor: {path.relative_to(ROOT)} -> {destination}")
        if not authoritative(path):
            continue
        related = [s for s in record_text.sections(text) if s['title'] == 'Related records']
        for section in related:
            for destination in link_destinations(section['text'], path, index, text):
                target = record_text.local_target(destination)
                resolved = (path.parent / target[0]).resolve() if target and target[0] else path
                if not target or not authoritative(resolved) or resolved == path:
                    errors.append(f"Related records target is not another authoritative record: {path.relative_to(ROOT)} -> {destination}")
                    continue
                if resolved not in texts:
                    continue  # Missing files are reported by the normal link check.
                backlinks = set()
                for other in record_text.sections(texts[resolved]):
                    if other['title'] == 'Related records':
                        for link in link_destinations(other['text'], resolved, index, texts[resolved]):
                            back = record_text.local_target(link)
                            if back and back[0]:
                                backlinks.add((resolved.parent / back[0]).resolve())
                if path not in backlinks:
                    errors.append(f"Related records link is not reciprocal: {path.relative_to(ROOT)} -> {destination}")


def resolved_local_links(path: Path, index=None) -> set[Path]:
    return {(path.parent / target).resolve() for target in local_links(path, index)}


def check_theme_link_reciprocity(
    errors: list[str], markdown_files: list[Path]
) -> None:
    theme_root = (CORE / "themes").resolve()
    knowledge_root = (CORE / "knowledge").resolve()
    index = make_link_index(markdown_files)

    for path in markdown_files:
        source = path.resolve()
        if source.is_relative_to(theme_root) and path.name != "index.md":
            counterpart_root = knowledge_root
        elif source.is_relative_to(knowledge_root):
            counterpart_root = theme_root
        else:
            continue

        for target in resolved_local_links(path, index):
            if (
                not target.is_file()
                or not target.is_relative_to(counterpart_root)
                or target == theme_root / "index.md"
            ):
                continue
            if source not in resolved_local_links(target, index):
                errors.append(
                    "Theme link is not reciprocal: "
                    f"{path.relative_to(ROOT)} -> {target.relative_to(ROOT)}"
                )


def memory_entries(text: str) -> list[tuple[str, str, int, str]]:
    """Return non-example state and event entries with their indented metadata."""
    lines = [line.rstrip('\r\n') for line in record_text.visible_lines(text)]
    entries: list[tuple[str, str, int, str]] = []

    for index, line in enumerate(lines):
        match = ENTRY_PATTERN.match(line)
        if not match:
            continue

        block = [line]
        cursor = index + 1
        while cursor < len(lines):
            following = lines[cursor]
            if following.startswith("  ") or not following.strip():
                block.append(following)
                cursor += 1
                continue
            break
        entries.append((match.group(1), match.group(2), index + 1, "\n".join(block)))

    return entries


def transaction_value(value: str) -> str | None:
    """Read an opaque UUID or legacy identifier, optionally in inline code."""
    match = re.fullmatch(r"`([^`\s]+)`|([^`\s]+)", value.strip())
    return (match.group(1) or match.group(2)) if match else None


def check_transactions(errors: list[str], markdown_files: list[Path], *, public_scaffold: bool = False) -> None:
    """Join live structured entries to one complete Activity Log H2 entry."""
    references: dict[str, list[tuple[str, int]]] = {}
    roots = ("knowledge", "memory", "sources/notes", "themes", "system")
    log_path = CORE / "system/activity-log.md"
    for path in markdown_files:
        if path == log_path or not any(path.is_relative_to(CORE / root) for root in roots):
            continue
        text = path.read_text(encoding="utf-8")
        for kind, entry_id, number, block in memory_entries(text):
            values = re.findall(r"^  - Transaction:[ \t]*([^\n]*)$", block, re.MULTILINE)
            transaction = transaction_value(values[0]) if len(values) == 1 else None
            relative = path.relative_to(ROOT).as_posix()
            if not transaction:
                errors.append(
                    f"{kind.title()} '{entry_id}' requires one nonblank Transaction: "
                    f"at {relative}:{number}"
                )
                continue
            references.setdefault(transaction, []).append((relative, number))

    entries: dict[str, list[tuple[int, dict[str, list[str]]]]] = {}
    log_text = log_path.read_text(encoding="utf-8") if log_path.is_file() else ""
    log_entries = record_text.sections(log_text)[1:]
    if public_scaffold and log_entries:
        errors.append("Public scaffold Activity Log must contain no entries")
    for section in log_entries:
        fields: dict[str, list[str]] = {}
        clean = "".join(record_text.visible_lines(section['text']))
        for field, value in re.findall(r"^- (Transaction|Affected paths|Paths|Commit):[ \t]*([^\n]*)$", clean, re.MULTILINE):
            fields.setdefault(field, []).append(value.strip())
        transactions = {transaction_value(value) for value in fields.get("Transaction", [])}
        for transaction in transactions - {None}:
            entries.setdefault(transaction, []).append((section['line'], fields))

    for transaction, locations in sorted(references.items()):
        context = ", ".join(f"{path}:{number}" for path, number in locations)
        matches = entries.get(transaction, [])
        if not matches:
            errors.append(f"Missing Activity Log entry for transaction '{transaction}' referenced at {context}")
            continue
        if len(matches) != 1:
            lines = ", ".join(str(number) for number, _ in matches)
            errors.append(f"Duplicate Activity Log entries for transaction '{transaction}' at {log_path.relative_to(ROOT)}:{lines}")
            continue
        number, fields = matches[0]
        prefix = f"Activity Log transaction '{transaction}' at {log_path.relative_to(ROOT)}:{number}"
        if len(fields.get("Transaction", [])) != 1:
            errors.append(f"{prefix} requires exactly one Transaction field")
        if fields.get("Commit") != ["enclosing commit"]:
            errors.append(f"{prefix} requires exactly one Commit: enclosing commit")
        path_fields = fields.get("Affected paths", []) + fields.get("Paths", [])
        paths = [transaction_value(item) for item in path_fields[0].split(',')] if len(path_fields) == 1 else []
        if not paths or any(
            not path or path.startswith('/')
            or any(part in {'', '.', '..'} for part in path.split('/'))
            or re.search(r"[\s`\\:#?]", path)
            for path in paths
        ):
            errors.append(f"{prefix} requires one Affected paths field with repository-relative paths")
            continue
        for path in sorted({path for path, _ in locations} - set(paths)):
            errors.append(f"{prefix} affected paths omit referenced record {path}")


def tracked_markdown() -> list[Path]:
    return sorted(
        path
        for path in ROOT.rglob("*.md")
        if not EXCLUDED_PARTS.intersection(path.relative_to(ROOT).parts)
        and not is_raw_source(path)
    )


def parse_repository_config(
    data: object, errors: list[str]
) -> tuple[tuple[str, ...], tuple[str, ...]]:
    if not isinstance(data, dict):
        errors.append("Repository config must be a JSON object")
        return (), ()

    categories = data.get("knowledge_categories")
    themes = data.get("required_theme_pages")

    if not isinstance(categories, list) or any(
        not isinstance(value, str) or not CATEGORY_PATTERN.fullmatch(value)
        for value in categories
    ):
        errors.append(
            "Repository config field 'knowledge_categories' must be an array of kebab-case names"
        )
        parsed_categories: tuple[str, ...] = ()
    else:
        parsed_categories = tuple(categories)
        if len(set(parsed_categories)) != len(parsed_categories):
            errors.append("Repository config field 'knowledge_categories' has duplicates")

    if not isinstance(themes, list) or any(
        not isinstance(value, str) or not THEME_PAGE_PATTERN.fullmatch(value)
        for value in themes
    ):
        errors.append(
            "Repository config field 'required_theme_pages' must be an array of kebab-case Markdown filenames"
        )
        parsed_themes: tuple[str, ...] = ()
    else:
        parsed_themes = tuple(themes)
        if len(set(parsed_themes)) != len(parsed_themes):
            errors.append("Repository config field 'required_theme_pages' has duplicates")

    return parsed_categories, parsed_themes


def parse_plugin_registry(
    data: object, errors: list[str], retired: set[str] | None = None,
) -> dict[str, str]:
    if not isinstance(data, dict):
        errors.append("Plugin registry must be a JSON object")
        return {}

    entries = data.get("plugins")
    if not isinstance(entries, list):
        errors.append("Plugin registry field 'plugins' must be an array")
        return {}

    parsed: dict[str, str] = {}
    paths: set[str] = set()
    for entry in entries:
        if not isinstance(entry, dict):
            errors.append("Each Plugin registry entry must be a JSON object")
            continue

        plugin_id = entry.get("id")
        path = entry.get("path")
        if not isinstance(plugin_id, str) or not UUID4_PATTERN.fullmatch(plugin_id):
            errors.append(f"Plugin registry ID must be a lowercase UUIDv4: {plugin_id!r}")
            continue
        if not isinstance(path, str) or not PLUGIN_PATH_PATTERN.fullmatch(path):
            errors.append(f"Plugin registry path must be one Plugin directory name: {path!r}")
            continue
        if plugin_id in parsed:
            errors.append(f"Duplicate Plugin registry ID: {plugin_id}")
            continue
        if path in paths:
            errors.append(f"Duplicate Plugin registry path: {path}")
            continue
        parsed[plugin_id] = path
        paths.add(path)

    removed = data.get("retired_ids", [])
    seen: set[str] = set()
    if not isinstance(removed, list):
        errors.append("Plugin registry retired_ids must be an array")
    else:
        for ident in removed:
            if not isinstance(ident, str) or not UUID4_PATTERN.fullmatch(ident):
                errors.append("Retired Plugin ID must be a lowercase UUIDv4")
            elif ident in parsed or ident in seen:
                errors.append(f"Duplicate or active retired Plugin ID: {ident}")
            else:
                seen.add(ident)
    if retired is not None:
        retired.update(seen)

    return parsed


def plugin_readme_errors(text: str, plugin_id: str, path: str) -> list[str]:
    """Check the registered identity declaration without reading adapter files."""
    return [] if plugin_id in text else [f"Plugin README does not declare registered ID: {path}"]

def load_repository_config(errors: list[str]) -> tuple[tuple[str, ...], tuple[str, ...]]:
    if not REPOSITORY_CONFIG.is_file():
        return (), ()
    try:
        data = json.loads(REPOSITORY_CONFIG.read_text(encoding="utf-8"))
    except (json.JSONDecodeError, OSError) as error:
        errors.append(f"Invalid repository config: {error}")
        return (), ()
    return parse_repository_config(data, errors)


def load_plugin_registry(errors: list[str], retired: set[str]) -> dict[str, str]:
    if not PLUGIN_REGISTRY.is_file():
        return {}
    try:
        data = json.loads(PLUGIN_REGISTRY.read_text(encoding="utf-8"))
    except (json.JSONDecodeError, OSError) as error:
        errors.append(f"Invalid Plugin registry: {error}")
        return {}
    return parse_plugin_registry(data, errors, retired)


def check_plugin_registry(errors: list[str], registry: dict[str, str]) -> None:
    registered_paths = set(registry.values())
    plugin_paths = {
        path.name
        for path in PLUGINS.iterdir()
        if path.is_dir() and (path / "README.md").is_file()
    }

    for path in sorted(registered_paths - plugin_paths):
        errors.append(f"Plugin registry references missing Plugin directory: {path}")
    for path in sorted(plugin_paths - registered_paths):
        errors.append(f"Plugin directory is not registered: {path}")

    for plugin_id, path in registry.items():
        readme = PLUGINS / path / "README.md"
        if readme.is_file():
            errors.extend(plugin_readme_errors(readme.read_text(encoding="utf-8"), plugin_id, path))


def source_fields(text: str, relative: Path, errors: list[str]) -> dict[str, str]:
    visible = "".join(record_text.visible_lines(text))
    sections = record_text.sections(visible)
    records = [s["text"] for s in sections if s["title"].casefold() == "source record"]
    # Older, unsectioned notes store the locator directly in the body.
    body = records[0] if records else visible
    pairs = [(k.strip().lower(), v.strip()) for k, v in SOURCE_FIELD_PATTERN.findall(body)]
    fields = dict(pairs)
    if len(records) > 1:
        errors.append(f"Duplicate Source record section: {relative}")
    if "storage mode" not in fields and re.search(r"^- Storage mode:", visible, re.I | re.M):
        errors.append(f"Storage mode outside Source record: {relative}")
    if "storage mode" in fields:
        if len(records) != 1 or fields["storage mode"] != "reference":
            errors.append(f"Expected Storage mode: reference in Source record: {relative}")
        for key in ("storage mode", "source kind", "original source", "plugin id",
                    "plugin provider resource id"):
            values = [value for name, value in pairs if name == key]
            if len(values) > 1 or "" in values:
                errors.append(f"Duplicate or empty {key}: {relative}")
        purposes = [s["text"] for s in sections if s["title"].casefold() == "when to consult"]
        if len(purposes) != 1 or not purposes[0].partition("\n")[2].strip():
            errors.append(f"Expected one non-empty When to consult section: {relative}")
        if re.search(r"(?i)https?://", fields.get("plugin provider resource id", "")):
            errors.append(f"Expected opaque Plugin resource ID, found URL: {relative}")
    return fields


def check_source_note_references(
    errors: list[str],
    registry: dict[str, str],
    source_root: Path = SOURCE_NOTES,
    *, retired: set[str] | None = None,
) -> None:
    if not source_root.is_dir():
        return

    for path in sorted(source_root.rglob("*.md")):
        try:
            relative = path.relative_to(ROOT)
        except ValueError:
            relative = path

        fields = source_fields(path.read_text(encoding="utf-8"), relative, errors)
        kind = fields.get("source kind", "").lower()

        if kind == "direct":
            if not fields.get("original source"):
                errors.append(f"Direct source note missing Original source: {relative}")
            if fields.get("plugin id") or fields.get("plugin provider resource id"):
                errors.append(f"Direct source note contains Plugin reference fields: {relative}")
        elif kind == "plugin":
            plugin_id = fields.get("plugin id", "")
            resource_id = fields.get("plugin provider resource id", "")
            if retired and plugin_id in retired:
                print(f"WARNING: Unresolved source with retired Plugin ID: {relative}")
            elif plugin_id not in registry:
                errors.append(f"Plugin source note has unknown Plugin ID: {relative}")
            if not resource_id:
                errors.append(
                    f"Plugin source note missing Plugin provider resource ID: {relative}"
                )
            if fields.get("original source"):
                errors.append(
                    f"Plugin source note must not contain Original source: {relative}"
                )
        else:
            errors.append(f"Source note has invalid or missing Source kind: {relative}")


def configured_requirements(
    knowledge_categories: tuple[str, ...], required_theme_pages: tuple[str, ...]
) -> tuple[tuple[Path, ...], tuple[Path, ...]]:
    files = tuple(CORE / "themes" / name for name in required_theme_pages)
    dirs = tuple(CORE / "knowledge" / name for name in knowledge_categories)
    return files, dirs


def parse_root_shims(
    data: object, errors: list[str]
) -> dict[str, tuple[str, str]]:
    if not isinstance(data, dict):
        errors.append("Root-shim register must be a JSON object")
        return {}

    entries = data.get("root_shims")
    if not isinstance(entries, list):
        errors.append("Root-shim register field 'root_shims' must be an array")
        return {}

    parsed: dict[str, tuple[str, str]] = {}
    for entry in entries:
        if not isinstance(entry, dict):
            errors.append("Each root-shim entry must be a JSON object")
            continue

        path = entry.get("path")
        plugin = entry.get("plugin")
        exact_content = entry.get("exact_content")
        if not all(isinstance(value, str) and value for value in (path, plugin, exact_content)):
            errors.append(
                "Each root-shim entry requires non-empty path, plugin and exact_content strings"
            )
            continue
        if "/" in path or "\\" in path or not path.lower().endswith(".md"):
            errors.append(f"Root shim must be a root-level Markdown file: {path!r}")
            continue
        if "/" in plugin or "\\" in plugin or plugin in {".", ".."}:
            errors.append(f"Root-shim plugin must be one plugin directory name: {plugin!r}")
            continue
        if path in parsed:
            errors.append(f"Duplicate root-shim path: {path}")
            continue
        parsed[path] = (plugin, exact_content)

    return parsed


def load_root_shims(errors, activation):
    if not ROOT_SHIM_REGISTER.is_file():
        return {}
    try:
        data = json.loads(ROOT_SHIM_REGISTER.read_text(encoding="utf-8"))
    except (json.JSONDecodeError, OSError) as error:
        errors.append(f"Invalid root-shim register: {error}")
        return {}
    if isinstance(data, dict):
        entries = data.get("platform_files", {})
        if not isinstance(entries, dict):
            errors.append("Expected platform_files mapping")
        else:
            activation.update(entries)
    return parse_root_shims(data, errors)


def check_root_shims(
    errors: list[str], root_shims: dict[str, tuple[str, str]]
) -> None:
    for filename, (plugin, exact_content) in root_shims.items():
        plugin_dir = PLUGINS / plugin
        if not plugin_dir.is_dir():
            errors.append(f"Root shim {filename} references missing Plugin directory: {plugin}")

        path = ROOT / filename
        if not path.is_file():
            errors.append(f"Missing registered root shim: {filename}")
            continue
        try:
            actual = path.read_bytes().decode("utf-8")
        except (OSError, UnicodeError) as error:
            errors.append(f"Cannot read registered root shim {filename}: {error}")
            continue
        if actual != exact_content:
            errors.append(
                f"Root shim {filename} must contain only its registered compatibility pointer"
            )


def check_raw_source_formats(errors: list[str], raw_root: Path = RAW_SOURCES) -> None:
    if not raw_root.is_dir():
        return
    for path in sorted(raw_root.rglob("*")):
        if not path.is_file() or path.name == ".gitkeep":
            continue
        if path.suffix.lower() not in ALLOWED_RAW_SOURCE_SUFFIXES:
            try:
                relative = path.relative_to(ROOT)
            except ValueError:
                relative = path
            allowed = ", ".join(sorted(ALLOWED_RAW_SOURCE_SUFFIXES))
            errors.append(
                f"Unsupported raw source format: {relative} (allowed: {allowed})"
            )


def check_contract_entry_points(errors: list[str]) -> None:
    for layer in (CORE, PLUGINS, ADDONS):
        for name in ("README.md", "AGENTS.md"):
            path = layer / name
            if path.is_file() and "(CONTRACT.md)" not in path.read_text(encoding="utf-8"):
                errors.append(
                    f"{path.relative_to(ROOT)} must link directly to its shared CONTRACT.md"
                )

    root_expectations = {
        ROOT / "AGENTS.md": "(2.core/AGENTS.md)",
    }
    for path, marker in root_expectations.items():
        if path.is_file() and marker not in path.read_text(encoding="utf-8"):
            errors.append(f"{path.name} is not a thin pointer to {marker[1:-1]}")


def load_portability_markers(errors: list[str]) -> tuple[tuple[str, ...], tuple[str, ...]]:
    if not PORTABILITY_MARKER_REGISTER.is_file():
        return (), ()

    try:
        register = json.loads(PORTABILITY_MARKER_REGISTER.read_text(encoding="utf-8"))
    except (json.JSONDecodeError, OSError) as error:
        errors.append(f"Invalid portability marker register: {error}")
        return (), ()

    marker_groups: list[tuple[str, ...]] = []
    for key in ("ai_provider_markers", "add_on_platform_markers"):
        values = register.get(key)
        if not isinstance(values, list) or not values or any(
            not isinstance(value, str) or not value.strip() for value in values
        ):
            errors.append(
                f"Portability marker register field {key!r} must be a non-empty string array"
            )
            marker_groups.append(())
            continue
        normalised = tuple(value.strip().lower() for value in values)
        if len(set(normalised)) != len(normalised):
            errors.append(f"Portability marker register field {key!r} has duplicates")
        marker_groups.append(normalised)

    return marker_groups[0], marker_groups[1]


def text_has_portability_marker(text: str, marker: str) -> bool:
    marker = marker.strip().lower()
    if not marker:
        return False
    if re.fullmatch(r"[a-z0-9]+(?:[ -][a-z0-9]+)*", marker):
        return re.search(
            rf"(?<![a-z0-9]){re.escape(marker)}(?![a-z0-9])", text
        ) is not None
    return marker in text


def platform_digest(text, markers):
    """Bind each platform exception to ordered, complete matching lines only."""
    lines = [line for line in text.splitlines()
             if any(text_has_portability_marker(line.lower(), marker) for marker in markers)]
    return hashlib.sha256("\n".join(lines).encode()).hexdigest() if lines else None


def check_root_portability(errors, pointers, activation, registry, ai, platforms):
    files = [p for p in ROOT.iterdir() if (p.is_file() or p.is_symlink())
             and p.name != ".git" and (p.name in ALLOWED_TOP_LEVEL or p.name in pointers)]
    directory = ROOT / ".github"
    if directory.is_symlink():
        errors.append("Activation directory cannot be a symlink")
        return
    if directory.exists() and not activation:
        errors.append("Unregistered activation directory")
    files.extend(p for p in directory.rglob("*") if p.is_symlink() or p.is_file())
    seen = set()
    for path in files:
        name = path.relative_to(ROOT).as_posix()
        if path.is_symlink():
            errors.append(f"Root or activation symlink: {name}")
            continue
        if name in pointers:
            if name in ALLOWED_TOP_LEVEL or path.parent != ROOT:
                errors.append(f"Pointer cannot replace a scaffold file: {name}")
            if pointers[name][0] not in registry.values():
                errors.append(f"Unregistered pointer owner: {name}")
            continue  # Exact content was verified by check_root_shims.
        try:
            raw = path.read_text(encoding="utf-8")
        except (UnicodeError, OSError):
            errors.append(f"Cannot inspect root or activation file: {name}")
            continue
        text = portability_scan_text(path, ai)
        if any(text_has_portability_marker(name.lower() + "\n" + text, m) for m in ai):
            errors.append(f"Provider-specific marker in root or activation file: {name}")
        digest = platform_digest(raw, platforms)
        if name in activation:
            seen.add(name)
            entry = activation[name]
            if (not isinstance(entry, dict) or entry.get("plugin") not in registry.values()
                    or entry.get("lines_sha256") != digest or "lines_sha256" not in entry):
                errors.append(f"Review platform references or Plugin ownership: {name}")
        elif (path.parent != ROOT or digest or
              any(text_has_portability_marker(name.lower(), m) for m in platforms)):
            errors.append(f"Unregistered platform file or reference: {name}")
    for name in sorted(set(activation) - seen):
        errors.append(f"Missing registered platform file: {name}")


def is_portability_scanned_path(path: Path, layer: Path) -> bool:
    if layer != CORE:
        return True
    return any(
        path == scan_root or path.is_relative_to(scan_root)
        for scan_root in CORE_PORTABILITY_SCAN_ROOTS
    )


def check_portable_layers(
    errors: list[str],
    ai_provider_markers: tuple[str, ...],
    add_on_platform_markers: tuple[str, ...],
) -> None:
    for layer, label in ((CORE, "Core"), (ADDONS, "add-on")):
        if not layer.is_dir():
            continue

        for path in layer.rglob("*"):
            relative = path.relative_to(ROOT)
            if (
                not is_portability_scanned_path(path, layer)
                or path in PORTABILITY_SCAN_EXCLUSIONS
                or is_raw_source(path)
                or EXCLUDED_PARTS.intersection(relative.parts)
            ):
                continue

            markers = ai_provider_markers
            if layer == ADDONS or path.is_relative_to(CORE / "examples"):
                markers += add_on_platform_markers
            lowered_parts = [
                part.lower().lstrip(".") for part in path.relative_to(layer).parts
            ]
            for marker in markers:
                clean_marker = marker.strip("/.").lower()
                if clean_marker and any(clean_marker == part for part in lowered_parts):
                    errors.append(
                        f"Provider-specific path in {label} layer: {relative}"
                    )

            if (
                not path.is_file()
                or path.name in {"package-lock.json", "brain-data.json"}
                or path.suffix.lower() not in PORTABILITY_SCAN_SUFFIXES
            ):
                continue
            text = portability_scan_text(path, markers)
            for marker in markers:
                if text_has_portability_marker(text, marker):
                    errors.append(
                        f"Provider-specific marker '{marker}' in {label} file: {relative}"
                    )


def portability_scan_text(path: Path, markers=None) -> str:
    text = path.read_text(encoding="utf-8", errors="ignore")
    if path.suffix == ".py":
        lower = text.lower()
        if markers is not None and not any(marker in lower for marker in markers):
            return lower
        # Skip locally assigned lower-case names. Preserve strings, comments,
        # imports and attributes, even when they have the same spelling.
        try:
            tree = ast.parse(text)
            assigned = {node.id for node in ast.walk(tree) if isinstance(node, ast.Name)
                        and isinstance(node.ctx, ast.Store) and node.id.islower()}
            positions = {(node.lineno, node.col_offset) for node in ast.walk(tree)
                         if isinstance(node, ast.Name) and node.id in assigned}
            tokens = tokenize.generate_tokens(io.StringIO(text).readline)
            text = tokenize.untokenize([
                token._replace(string="x") if token.type == tokenize.NAME
                and (token.start[0], len(token.line[:token.start[1]].encode())) in positions
                else token for token in tokens])
        except (SyntaxError, tokenize.TokenError, ValueError):
            pass
    # One public launch link is permitted in the explorer's human-facing README.
    # This does not exempt provider-specific instructions or any other file/link.
    if path == ADDONS / "browser-explorer/README.md":
        text = text.replace(
            "[Open the hosted Second Brain Explorer (external site)]"
            "(https://cruddasj.github.io/second-brain-architecture/)",
            "", 1,
        )
    return text.lower()


def check_skill_catalogue(errors: list[str]) -> None:
    catalogue = ADDONS / "skills/catalogue"
    if not catalogue.is_dir():
        return

    manifests: dict[str, list[str]] = {}
    for folder in sorted(path for path in catalogue.iterdir() if path.is_dir()):
        manifest_path = folder / "manifest.json"
        definition_path = folder / "SKILL.md"
        if not manifest_path.is_file():
            errors.append(f"Skill missing manifest.json: {folder.relative_to(ROOT)}")
            continue
        if not definition_path.is_file():
            errors.append(f"Skill missing SKILL.md: {folder.relative_to(ROOT)}")
        if (folder / "agents").exists():
            errors.append(
                "Provider metadata must be moved from add-on catalogue to plugins: "
                f"{(folder / 'agents').relative_to(ROOT)}"
            )
        try:
            manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
        except (json.JSONDecodeError, OSError) as error:
            errors.append(f"Invalid skill manifest {manifest_path.relative_to(ROOT)}: {error}")
            continue

        name = manifest.get("name")
        uses = manifest.get("uses")
        if name != folder.name:
            errors.append(
                f"Skill manifest name {name!r} does not match folder {folder.name!r}"
            )
        if not isinstance(uses, list) or any(not isinstance(item, str) for item in uses):
            errors.append(f"Skill uses must be a string array: {manifest_path.relative_to(ROOT)}")
            continue
        if len(set(uses)) != len(uses):
            errors.append(f"Skill has duplicate dependencies: {folder.name}")
        manifests[folder.name] = uses

    names = set(manifests)
    for name, dependencies in manifests.items():
        for dependency in dependencies:
            if dependency not in names:
                errors.append(f"Skill {name} depends on missing skill {dependency}")

    visiting: set[str] = set()
    visited: set[str] = set()

    def visit(name: str, trail: list[str]) -> None:
        if name in visiting:
            errors.append(f"Skill dependency cycle: {' -> '.join([*trail, name])}")
            return
        if name in visited:
            return
        visiting.add(name)
        for dependency in manifests.get(name, []):
            if dependency in manifests:
                visit(dependency, [*trail, name])
        visiting.remove(name)
        visited.add(name)

    for name in sorted(manifests):
        visit(name, [])


def check_legacy_capability_paths(errors: list[str]) -> None:
    for path in PLUGINS.rglob("capabilities"):
        if path.is_dir():
            errors.append(
                "Legacy capability path must use skills terminology: "
                f"{path.relative_to(ROOT)}"
            )


def frontmatter_types(path):
    if path.is_relative_to(CORE / 'knowledge'):
        return {'knowledge', 'decision'}
    if path.is_relative_to(CORE / 'sources/notes'):
        return {'source-note'}
    if path.is_relative_to(CORE / 'memory'):
        return {'memory'}
    if path.is_relative_to(CORE / 'themes'):
        return {'index'} if path.name == 'index.md' else {'theme'}
    if path.is_relative_to(CORE / 'examples') and path.read_text(encoding='utf-8').startswith(('---\n', '---\r\n')):
        return {'knowledge', 'decision', 'source-note'}
    return None


def optional_navigation(source: Path, target: Path) -> bool:
    """Only scaffold navigation may advertise an absent extension."""
    if source not in {ROOT / "README.md", ROOT / "SETUP.md", CORE / "README.md",
                      INDEX, ADDONS / "README.md"} or not target.is_relative_to(ADDONS):
        return False
    parts = target.relative_to(ADDONS).parts
    if parts == ("README.md",):
        return not ADDONS.exists()
    return (parts in {("browser-explorer", "README.md"), ("skills", "README.md"),
                      ("knowledge-retrieval", "README.md"),
                      ("skills", "catalogue", "work-with-second-brain-architecture")}
            and not (ADDONS / parts[0]).exists())


def orphaned_notes(markdown_files, index):
    # Navigation/index pages, system material, raw sources and teaching examples
    # cannot disguise an isolated live note merely by listing it.
    roots = ('knowledge', 'sources/notes', 'memory', 'themes')
    nodes = {p.resolve(): p for p in markdown_files
             if p.name != 'index.md'
             and any(p.is_relative_to(CORE / root) for root in roots)}
    connected = set()
    for source in nodes:
        for target in resolved_local_links(source, index):
            if target in nodes and target != source:
                connected.update((source, target))
    # Themes are connectors, not notes that require an orphan warning themselves.
    return sorted(nodes[p] for p in nodes.keys() - connected
                  if not p.is_relative_to((CORE / 'themes').resolve())
                  and p != (CORE / 'memory/core.md').resolve())


PLACEHOLDER = re.compile(r"OWNER/REPOSITORY|<[^<>\n]+>")


class Healthcheck:
    def __init__(self, root: Path, strict_orphans: bool = False):
        self.root = root
        self.strict_orphans = strict_orphans
        self.results: list[tuple[str, str, str]] = []

    def report(self, status, check, message):
        self.results.append((status, check, message))
        print(f"[{status}] {check}: {message}")

    def read(self, relative):
        path = self.root / relative
        # Do not follow configuration links into credential stores or other trees.
        if any(p.is_symlink() for p in (path, *path.parents)):
            raise ValueError(f"{relative}: symbolic links are not inspected")
        return path.read_text(encoding="utf-8")

    def configuration(self, relative, parser):
        try:
            text = self.read(relative)
            errors = []
            value = parser(json.loads(text), errors)
            if PLACEHOLDER.search(text):
                errors.append(f"{relative}: replace unresolved setup placeholders")
            for error in errors:
                self.report("FAIL", relative, error)
            if not errors:
                self.report("PASS", relative, "structure and required values are valid")
            return value
        except (OSError, ValueError) as error:
            self.report("FAIL", relative, f"restore or correct configuration ({error})")
            return None

    def plugins(self, registry):
        if registry is None:
            return
        for name in sorted(registry.values()):
            relative = f"1.plugins/{name}"
            try:
                text = self.read(f"{relative}/README.md")
                plugin_id = next(key for key, value in registry.items() if value == name)
                errors = plugin_readme_errors(text, plugin_id, name)
                for error in errors:
                    self.report("FAIL", relative, error)
                if not errors:
                    self.report("PASS", relative, "registered adapter files are present")
                for filename in ("repository.md", "config.json", "source-config.json"):
                    if (self.root / relative / filename).exists() or (self.root / relative / filename).is_symlink():
                        config = self.read(f"{relative}/{filename}")
                        # Instructions describing replacement are not configured values.
                        lines = [line for line in config.splitlines()
                                 if not line.startswith("Before use, replace")]
                        if any(PLACEHOLDER.search(line) for line in lines):
                            self.report("FAIL", f"{relative}/{filename}",
                                        "replace unresolved setup placeholders before use")
                instructions = self.root / relative / "project-instructions.md"
                if instructions.exists() or instructions.is_symlink():
                    text = self.read(f"{relative}/project-instructions.md")
                    if "OWNER/REPOSITORY" in text:
                        self.report("FAIL", f"{relative}/project-instructions.md",
                                    "replace unresolved repository placeholder before use")
                    elif PLACEHOLDER.search(text):
                        self.report("WARN", relative,
                                    "optional project-instructions template is unconfigured; configure it if using this Plugin")
                self.report("WARN", relative,
                            "setup readiness unknown: files cannot establish activation, permissions or external access; verify in the invoking integration")
            except (OSError, ValueError) as error:
                self.report("FAIL", relative, f"restore adapter files ({error})")

    def git(self, *args):
        # Disable optional writes and filesystem-monitor processes. No Git command
        # here reads credentials, invokes hooks, changes config or contacts remotes.
        env = {**os.environ, "GIT_OPTIONAL_LOCKS": "0", "GIT_CONFIG_NOSYSTEM": "1",
               "GIT_CONFIG_GLOBAL": os.devnull}
        return subprocess.run(["git", "-c", "core.fsmonitor=false", *args],
                              cwd=self.root, env=env, capture_output=True, timeout=30)

    def raw_protections(self):
        try:
            self.read(".gitignore")
        except (OSError, ValueError) as error:
            self.report("FAIL", "raw protection", f"restore .gitignore ({error})")
        if not shutil.which("git"):
            self.report("WARN", "raw sources", "unknown: Git unavailable; install Git to check ignore rules and tracked files")
            return
        if not (self.root / ".git").exists():
            self.report("WARN", "raw sources", "unknown: no local Git metadata; check a clone (no repository was initialised)")
            return
        # Check effective ignore behaviour, including nested and uppercase paths.
        probes = {"scan.pdf": True, "nested/photo.PNG": True,
                  "nested/document.docx": True, "nested/unknown.bin": True,
                  ".gitkeep": False}
        probes.update({f"nested/notes{variant}": False
                       for suffix in ALLOWED_RAW_SOURCE_SUFFIXES
                       for variant in (suffix, suffix.upper())})
        failed = False
        for name, ignored in probes.items():
            path = "2.core/sources/raw/" + name
            result = self.git("check-ignore", "--no-index", "-q", "--", path)
            if result.returncode not in (0, 1) or (result.returncode == 0) != ignored:
                failed = True
                self.report("FAIL", "raw protection", f"correct .gitignore rules for {path} (expected {'ignored' if ignored else 'allowed'})")
        if not failed:
            self.report("PASS", "raw protection", "effective deny-by-default ignore rules protect raw sources")
        result = self.git("ls-files", "-z", "--", "2.core/sources/raw/")
        if result.returncode:
            self.report("FAIL", "tracked raw sources", "cannot inspect Git index; repair local Git metadata")
        else:
            invalid = [os.fsdecode(path) for path in result.stdout.split(b"\0") if path
                       and Path(os.fsdecode(path)).name != ".gitkeep"
                       and Path(os.fsdecode(path)).suffix.lower() not in ALLOWED_RAW_SOURCE_SUFFIXES]
            for path in invalid:
                self.report("FAIL", "tracked raw sources", f"{path}: remove unsupported format from tracking after reviewing the raw-source policy")
            if not invalid:
                self.report("PASS", "tracked raw sources", "tracked formats comply with Core policy")
        try:
            hooks = self.read(".pre-commit-config.yaml")
            if "python 2.core/scripts/check_second_brain.py" not in hooks:
                raise ValueError("Core validator hook entry missing")
            self.report("PASS", "validation protection", "Core validator commit-hook configuration is present")
            self.report("WARN", "validation protection", "hook installation/enforcement unknown; verify local installation separately")
        except (OSError, ValueError) as error:
            self.report("FAIL", "validation protection", f"restore Core validator hook configuration ({error})")

    def validator(self):
        if VALIDATOR_IMPORT_ERROR is not None:
            self.report("WARN", "Core validator", "cannot run: install 2.core/scripts/requirements.txt separately, then retry")
            return
        output = io.StringIO()
        with contextlib.redirect_stdout(output):
            result = main(["--strict-orphans"] if self.strict_orphans else [])
        text = output.getvalue().strip()
        if result:
            self.report("FAIL", "Core validator", "validation failed; correct the reported records")
            print(text)
        else:
            status = "WARN" if "Warning:" in text else "PASS"
            self.report(status, "Core validator", text)

    def run(self):
        self.configuration("2.core/system/repository-config.json", parse_repository_config)
        registry = self.configuration("1.plugins/plugin-registry.json", parse_plugin_registry)
        self.plugins(registry)
        for check in (self.raw_protections, self.validator):
            try:
                check()
            except (OSError, ValueError, subprocess.TimeoutExpired) as error:
                self.report("WARN", check.__name__, f"check unavailable ({type(error).__name__}); retry after resolving local tooling")
        counts = {status: sum(item[0] == status for item in self.results)
                  for status in ("PASS", "WARN", "FAIL")}
        print("Summary: " + ", ".join(f"{count} {status.lower()}" for status, count in counts.items()))
        return 1 if counts["FAIL"] else 2 if counts["WARN"] else 0


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--strict-orphans', action='store_true', help='Fail on isolated live notes (warnings by default)')
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument('--public-scaffold', action='store_true', help='Also require an entry-free public Activity Log')
    mode.add_argument('--healthcheck', action='store_true', help='Report read-only local setup and health checks (exit 2 for warnings/unknowns)')
    args = parser.parse_args(argv)
    if args.healthcheck:
        return Healthcheck(ROOT, strict_orphans=args.strict_orphans).run()
    if VALIDATOR_IMPORT_ERROR is not None:
        print("Core validator unavailable: install 2.core/scripts/requirements.txt separately", file=sys.stderr)
        return 1
    errors: list[str] = []
    state_locations: dict[str, list[Path]] = {}
    event_locations: dict[str, list[Path]] = {}

    knowledge_categories, required_theme_pages = load_repository_config(errors)
    configured_files, configured_dirs = configured_requirements(
        knowledge_categories, required_theme_pages
    )
    activation = {}
    root_shims = load_root_shims(errors, activation)
    retired: set[str] = set()
    plugin_registry = load_plugin_registry(errors, retired)

    if ADDONS.exists():
        configured_files += (ADDONS / "README.md", ADDONS / "AGENTS.md", ADDONS / "CONTRACT.md")
    for path in (*ARCHITECTURE_REQUIRED_FILES, *configured_files):
        if not path.is_file():
            errors.append(f"Missing required file: {path.relative_to(ROOT)}")

    for relative in ARCHITECTURE_REQUIRED_DIRS:
        if not (ROOT / relative).is_dir():
            errors.append(f"Missing required directory: {relative}")
    for path in configured_dirs:
        if not path.is_dir():
            errors.append(f"Missing configured knowledge directory: {path.relative_to(ROOT)}")

    for path in ROOT.iterdir():
        if (
            path.name not in ALLOWED_TOP_LEVEL
            and path.name not in IGNORED_TOP_LEVEL
            and path.name not in root_shims
        ):
            errors.append(f"Unexpected top-level path outside the three-layer architecture: {path.name}")

    check_root_shims(errors, root_shims)
    check_plugin_registry(errors, plugin_registry)
    manifests = agent_interface.check_plugins(ROOT, plugin_registry, errors)
    if (ROOT / ".git").exists():
        try:
            tracked = subprocess.check_output(["git", "ls-files", "-z"], cwd=ROOT).decode().split("\0")
            for name in tracked:
                if agent_interface.disposable(name):
                    errors.append(f"Tracked disposable index: {name}")
        except (OSError, UnicodeError, subprocess.CalledProcessError):
            errors.append("Could not verify tracked index artefacts")
    check_raw_source_formats(errors)
    check_source_note_references(errors, plugin_registry, retired=retired)
    check_contract_entry_points(errors)
    ai_provider_markers, add_on_platform_markers = load_portability_markers(errors)
    check_portable_layers(errors, ai_provider_markers, add_on_platform_markers)
    check_root_portability(errors, root_shims, activation, plugin_registry,
                           ai_provider_markers, add_on_platform_markers)
    check_skill_catalogue(errors)
    check_legacy_capability_paths(errors)

    markdown_files = tracked_markdown()
    link_index = make_link_index(markdown_files)
    check_theme_link_reciprocity(errors, markdown_files)
    check_record_links(errors, markdown_files)
    check_transactions(errors, markdown_files, public_scaffold=args.public_scaffold)
    indexed = resolved_local_links(INDEX, link_index) if INDEX.is_file() else set()

    for path in markdown_files:
        relative = path.relative_to(ROOT)
        text = path.read_text(encoding='utf-8')
        allowed_types = frontmatter_types(path)
        if allowed_types:
            errors.extend(f'Frontmatter {relative}: {issue}' for issue in validate_frontmatter(text, allowed_types, manifests, retired))
        for destination in record_text.links(text):
            if destination.startswith('[['):
                try:
                    link_index.resolve(relative.as_posix(), destination)
                except ValueError as error:
                    errors.append(f'{error}: {relative} -> {destination}')

        if path.is_relative_to(CORE / "knowledge") or path.is_relative_to(CORE / "sources/notes"):
            if not has_frontmatter(path):
                errors.append(f"Missing YAML frontmatter: {relative}")
            if path.resolve() not in indexed:
                errors.append(f"Page not listed in 2.core/index.md: {path.relative_to(CORE)}")

        if path.is_relative_to(CORE / "themes"):
            if not has_frontmatter(path):
                errors.append(f"Missing YAML frontmatter: {relative}")
            if path.name != "index.md" and path.resolve() not in indexed:
                errors.append(f"Theme not listed in 2.core/index.md: {path.relative_to(CORE)}")

        if path.is_relative_to(CORE / "knowledge") or path.is_relative_to(CORE / "memory"):
            headings = {h["title"] for h in record_text.headings(text) if h["level"] == 2}
            if path.is_relative_to(CORE / "knowledge"):
                for title in ("Current state", "Event log"):
                    if title not in headings:
                        errors.append(f"Missing {title} section: {relative}")
                if record_text.metadata(text).get("type") == "decision":
                    for title in ("Question", "Options considered", "Decision", "Review plan", "Outcome review"):
                        if title not in headings:
                            errors.append(f"Decision record missing ## {title}: {relative}")
            elif path == CORE / "memory/core.md" and "Current state" not in headings:
                errors.append("2.core/memory/core.md is missing its Current state section")

            for kind, entry_id, line_number, block in memory_entries(text):
                location = Path(f"{relative}:{line_number}")
                if kind == "state":
                    state_locations.setdefault(entry_id, []).append(location)
                    for field in ("Effective:", "Last confirmed:", "Source:", "Transaction:"):
                        if field not in block:
                            errors.append(
                                f"State '{entry_id}' missing {field} at {relative}:{line_number}"
                            )
                else:
                    event_locations.setdefault(entry_id, []).append(location)
                    if not DATE_PATTERN.search(block.splitlines()[0]):
                        errors.append(f"Event '{entry_id}' missing date at {relative}:{line_number}")
                    for field in ("Source:", "Transaction:"):
                        if field not in block:
                            errors.append(
                                f"Event '{entry_id}' missing {field} at {relative}:{line_number}"
                            )

        for target in local_links(path, link_index):
            resolved = (path.parent / target).resolve()
            try:
                resolved.relative_to(ROOT.resolve())
            except ValueError:
                errors.append(f"Link leaves repository: {relative} -> {target}")
                continue
            if not resolved.exists() and not optional_navigation(path, resolved):
                errors.append(f"Broken link: {relative} -> {target}")

    for state_id, locations in sorted(state_locations.items()):
        if len(locations) > 1:
            errors.append(
                f"Duplicate current state key '{state_id}': {', '.join(str(path) for path in locations)}"
            )

    for event_id, locations in sorted(event_locations.items()):
        if len(locations) > 1:
            errors.append(
                f"Duplicate event key '{event_id}': {', '.join(str(path) for path in locations)}"
            )

    for scan_root in (CORE, PLUGINS, ADDONS):
        for path in scan_root.rglob("*"):
            if (
                not path.is_file()
                or path.name == ".gitkeep"
                or EXCLUDED_PARTS.intersection(path.relative_to(ROOT).parts)
            ):
                continue
            try:
                text = path.read_text(encoding="utf-8")
            except UnicodeDecodeError:
                continue
            for pattern in SECRET_PATTERNS:
                if pattern.search(text):
                    errors.append(f"Possible secret in {path.relative_to(ROOT)}")

    orphans = orphaned_notes(markdown_files, link_index)
    for path in orphans:
        message = f'Orphaned note (no links to or from another live record): {path.relative_to(ROOT)}'
        if args.strict_orphans:
            errors.append(message)
        else:
            print(f'Warning: {message}')

    if errors:
        print("Second-brain check failed:")
        for error in sorted(set(errors)):
            print(f"- {error}")
        return 1

    print(
        f"Second-brain check passed for {len(markdown_files)} Markdown files "
        "across Core, Plugins and Add-ons."
    )
    return 0


if __name__ == "__main__":
    sys.exit(main())
