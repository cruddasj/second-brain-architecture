import { collectImages } from "../offline/reader-markdown.mjs";
import { buildGraph, markdownFileEntry } from "../offline/snapshot.mjs";
import { promises as fs } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { execFile } from "node:child_process";
import { promisify } from "node:util";

const addonRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const repositoryRoot = path.resolve(addonRoot, "../..");
const execFileAsync = promisify(execFile);
const excludedDirectories = new Set([".git", ".next", "node_modules"]);

async function trackedFiles() {
  const { stdout } = await execFileAsync("git", ["ls-files", "-z"], { cwd: repositoryRoot, encoding: "buffer", maxBuffer: 10 * 1024 * 1024 });
  return stdout.toString("utf8").split("\0").filter(Boolean)
    .map((value) => value.replaceAll("\\", "/"))
    .filter((value) => !value.split("/").some((part) => excludedDirectories.has(part)))
    .filter((value) => { const resolved = path.resolve(repositoryRoot, value); return resolved.startsWith(`${repositoryRoot}${path.sep}`); })
    .sort((a, b) => a.localeCompare(b));
}

async function markdownFiles(directory) {
  const results = [];
  let entries = [];
  try {
    entries = await fs.readdir(directory, { withFileTypes: true });
  } catch (error) {
    if (error.code === "ENOENT") return results;
    throw error;
  }
  for (const entry of entries) {
    const fullPath = path.join(directory, entry.name);
    if (entry.isDirectory()) results.push(...(await markdownFiles(fullPath)));
    if (entry.isFile() && entry.name.endsWith(".md")) results.push(fullPath);
  }
  return results.sort();
}

async function loadGraph(indexEntries) {
  const files = (await Promise.all(["memory", "knowledge", "sources/notes", "themes"].map((root) => markdownFiles(path.join(repositoryRoot, "2.core", root))))).flat();
  const entries = await Promise.all(files.map(async (file) => ({ path: path.relative(repositoryRoot, file).split(path.sep).join("/"), content: await fs.readFile(file, "utf8") })));
  return buildGraph(entries, [...indexEntries, ...entries]);
}

async function loadMarkdownIndex(tracked) {
  const files = [];
  for (const relativePath of tracked) {
    if (!relativePath.endsWith(".md")) continue;
    const candidate = path.join(repositoryRoot, relativePath);
    const realPath = await fs.realpath(candidate);
    if (!realPath.startsWith(`${repositoryRoot}${path.sep}`)) continue;
    const content = await fs.readFile(realPath, "utf8");
    files.push({ ...markdownFileEntry({ path: relativePath, content }), content });
  }
  return { files };
}

const tracked = new Set(await trackedFiles());
const markdown = await loadMarkdownIndex(tracked);
const images = await collectImages(markdown.files, async (relative, limit) => {
  if (!tracked.has(relative)) return;
  const candidate = path.join(repositoryRoot, relative);
  const real = await fs.realpath(candidate).catch(() => null);
  if (real !== candidate || (await fs.stat(real)).size > limit) return;
  return { sha: "", content: await fs.readFile(real, "base64") };
});
const output = {
  schemaVersion: 5,
  source: "committed repository Markdown plus Core-only graph records (read-only; no dashboard flag required)",
  graph: await loadGraph(markdown.files),
  markdown,
};
output.snapshot = { images, version: 1, repositoryId: 0, repository: "Local checkout", branch: "local", commit: "", checkedAt: new Date().toISOString(), downloadedAt: new Date().toISOString(), files: output.markdown.files.map(({ path, content }) => ({ path, content, sha: "" })) };
output.markdown.files = output.markdown.files.map(({ path, title, filename, folders }) => ({ path, title, filename, folders }));

await fs.mkdir(path.join(addonRoot, "public"), { recursive: true });
await fs.writeFile(path.join(addonRoot, "public", "brain-data.json"), `${JSON.stringify(output, null, 2)}\n`, "utf8");
console.log(`Built explorer data for ${output.graph.nodes.length} graph node(s), ${output.graph.themes.length} theme(s), and ${output.markdown.files.length} Markdown file(s).`);
