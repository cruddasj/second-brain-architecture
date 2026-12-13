import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { buildGraph } from "../offline/snapshot.mjs";

const data = JSON.parse(await readFile(new URL("../public/brain-data.json", import.meta.url), "utf8"));

test("explorer data is structurally valid for a clean scaffold", () => {
  assert.equal(data.schemaVersion, 5);
  assert.equal("skills" in data, false);
  assert.ok(data.graph.nodes.every(node => node.kind === "collection" || node.path.startsWith("2.core/")));
  assert.equal(data.graph.nodes.some((node) => node.path === "2.core/memory/core.md"), false);
  assert.equal(data.graph.nodes.some((node) => node.kind !== "collection" && node.path.endsWith("/index.md")), false);
});

test("archiving removes a record from the graph until it is restored", () => {
  const path = "2.core/knowledge/projects/pilot.md";
  const archived = "2.core/archive/knowledge/projects/pilot.md";
  const graphPaths = location => buildGraph([{ path: location, content: "# Pilot" }])
    .nodes.filter(node => node.kind !== "collection").map(node => node.path);
  assert.deepEqual(graphPaths(path), [path]);
  assert.deepEqual(graphPaths(archived), []);
});

test("theme membership remains explicit and reciprocal", () => {
  const themeIds = new Set(data.graph.themes.map((theme) => theme.id));
  for (const node of data.graph.nodes) {
    for (const themeId of node.themeIds) {
      assert.ok(themeIds.has(themeId));
      assert.ok(data.graph.edges.some((edge) => edge.kind === "reference" && edge.source === node.id && edge.target === themeId));
      assert.ok(data.graph.edges.some((edge) => edge.kind === "reference" && edge.source === themeId && edge.target === node.id));
    }
  }
});

test("Markdown index covers the repository deterministically", () => {
  assert.ok(data.markdown.files.some((file) => file.path === "README.md"));
  assert.ok(data.markdown.files.some((file) => file.path === "2.core/system/directory.md"));
  assert.deepEqual(data.markdown.files.map((file) => file.path), [...data.markdown.files.map((file) => file.path)].sort((a, b) => a.localeCompare(b)));
  assert.ok(data.markdown.files.every((file) => file.path.endsWith(".md") && !file.path.split("/").some((part) => [".git", ".next", "node_modules"].includes(part))));
});


test("local snapshot and Markdown index describe the same files", () => {
  assert.deepEqual(data.snapshot.files.map(file => file.path), data.markdown.files.map(file => file.path));
  assert.ok(data.snapshot.files.every(file => typeof file.content === "string"));
});
