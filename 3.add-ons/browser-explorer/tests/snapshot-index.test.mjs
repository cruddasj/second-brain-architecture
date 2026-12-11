import assert from "node:assert/strict";
import test from "node:test";
import { buildBrainData, markdownFileEntry } from "../offline/snapshot.mjs";

test("Markdown index titles retain metadata, heading and filename precedence", () => {
  const cases = [
    { content: "---\ntitle: 'Metadata title'\n---\n# Heading", title: "Metadata title" },
    { content: "---\r\ntitle: false\r\n---\r\n# Heading fallback  \r\n", title: "Heading fallback" },
    { content: "---\ntitle: null\n---\nNo heading", title: "a note" },
    { content: "---\ntitle: true\n---\n# Heading", title: "true" },
    { content: "---\ntitle: [First, Second]\n---\n# Heading", title: "First,Second" },
    { content: "---\ntitle: ''\n---\n# First heading\n# Later heading", title: "First heading" },
    { content: "## A subsection only", title: "a note" },
  ];
  for (const { content, title } of cases) {
    assert.deepEqual(markdownFileEntry({ path: "folder/subfolder/a note.md", content }), {
      path: "folder/subfolder/a note.md",
      title,
      filename: "a note.md",
      folders: ["folder", "subfolder"],
    });
  }
});

test("snapshot Markdown index sorts paths, omits content, and preserves its inputs", () => {
  const entries = [
    { path: "z-folder/last.md", content: "# Last" },
    { path: "README.md", content: "# First" },
    { path: "a-folder/middle.md", content: "# Middle" },
  ];
  const original = structuredClone(entries);
  const files = buildBrainData(entries).markdown.files;
  assert.deepEqual(files, [
    { path: "a-folder/middle.md", title: "Middle", filename: "middle.md", folders: ["a-folder"] },
    { path: "README.md", title: "First", filename: "README.md", folders: [] },
    { path: "z-folder/last.md", title: "Last", filename: "last.md", folders: ["z-folder"] },
  ]);
  assert.deepEqual(entries, original);
});

test("snapshot counts collections and keeps reciprocal themes in path order", () => {
  const { graph } = buildBrainData([
    { path: "2.core/themes/z.md", content: "[A](../knowledge/a.md) [X](x.md)" },
    { path: "2.core/themes/x.md", content: "[A](../knowledge/a.md) [B](../knowledge/b.md) [Z](z.md)" },
    { path: "2.core/themes/y.md", content: "# No links" },
    { path: "2.core/knowledge/a.md", content: "[Z](../themes/z.md) [X](../themes/x.md) [Y](../themes/y.md)" },
    { path: "2.core/knowledge/b.md", content: "# No links" },
    { path: "2.core/knowledge/index.md", content: "# Index" },
  ]);
  const [knowledge, themes, a, b, x, y, z] = graph.nodes;
  assert.equal(knowledge.excerpt, "Collection containing 2 records.");
  assert.equal(themes.excerpt, "Collection containing 3 records.");
  assert.deepEqual(a.themeIds, ["2.core/themes/x", "2.core/themes/z"]);
  for (const node of [b, x, y, z]) assert.deepEqual(node.themeIds, []);
});
