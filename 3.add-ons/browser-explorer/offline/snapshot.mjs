// Pure snapshot interpretation shared by the local builder and on-device reader.
import { metadata, markdownLinks, createWikilinkIndex } from "./markdown-links.mjs";
export function resolveRecordLink(current, href) {
  if (/^[a-z][a-z0-9+.-]*:|^\/\//i.test(href) || href.includes("\\")) return null;
  try {
    const decoded = decodeURIComponent(href.split("#")[0].split("?")[0]);
    if (!decoded) return current;
    const parts = decoded.startsWith("/") ? [] : current.split("/").slice(0, -1);
    for (const part of decoded.split("/")) {
      if (!part || part === ".") continue;
      if (part === "..") { if (!parts.length) return null; parts.pop(); }
      else parts.push(part);
    }
    return parts.join("/");
  } catch { return null; }
}

export function parseMarkdown(content) {
  const match = content.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?/);
  const fields = metadata(content);
  let body = content;
  if (match) {
    body = content.slice(match[0].length);
  }
  return { metadata: fields, body };
}

function section(body, title) {
  const escaped = title.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const heading = body.match(new RegExp(`^## ${escaped}\\s*$`, "m"));
  if (!heading || heading.index === undefined) return "";
  const remaining = body.slice(heading.index + heading[0].length).replace(/^\r?\n/, "");
  const nextHeading = remaining.search(/^##\s+/m);
  return (nextHeading === -1 ? remaining : remaining.slice(0, nextHeading)).trim();
}

const recordRoots = ["memory", "knowledge", "sources/notes", "themes"];

function recordKind(relativePath, metadata) {
  if (metadata.type) return String(metadata.type);
  if (relativePath.startsWith("2.core/memory/")) return "memory";
  if (relativePath.startsWith("2.core/themes/")) return "theme";
  if (relativePath.startsWith("2.core/sources/notes/")) return "source note";
  return "record";
}

function recordCollection(relativePath) {
  const parts = relativePath.replace(/^2\.core\//, "").split("/");
  if (parts[0] === "knowledge") return parts.length > 2 ? parts[1].replaceAll("-", " ") : "knowledge";
  if (parts[0] === "sources") return "source notes";
  return parts[0];
}

function plainText(markdown) {
  return markdown
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/^---[\s\S]*?---/m, " ")
    .replace(/!??\[([^\]]*)\]\([^)]+\)/g, "$1")
    .replace(/<[^>]+>/g, " ")
    .replace(/^[#>*-]+\s*/gm, "")
    .replace(/[`*_]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

function currentStatePreview(body) {
  const currentState = section(body, "Current state");
  const firstRecord = currentState.match(/^[-*+]\s+(.+)((?:\r?\n[ \t]+[-*+]\s+.+)*)/m);
  if (!firstRecord) return { excerpt: plainText(currentState || body), details: {} };

  const details = {};
  for (const line of firstRecord[2].split(/\r?\n/)) {
    const field = line.match(/^\s+[-*+]\s+(Effective|Last confirmed|Source):\s*(.+)\s*$/i);
    if (!field) continue;
    const key = field[1].toLowerCase() === "effective" ? "effectiveDate"
      : field[1].toLowerCase() === "last confirmed" ? "lastConfirmedDate"
        : "source";
    details[key] = plainText(field[2]);
  }

  return {
    excerpt: plainText(firstRecord[1].replace(/^\[state:[^\]]+\]\s*/, "")),
    details,
  };
}

export function buildGraph(entries, linkEntries = entries) {
  const resolveWiki = createWikilinkIndex(linkEntries);
  const resolveLink = (current, link) => link.startsWith("[[") ? resolveWiki(current, link)?.path : resolveRecordLink(current, link);
  const contents = new Map(entries.map(({ path, content }) => [path, content]));
  const discoveredFiles = [...contents.keys()].filter((file) => recordRoots.some((root) => file.startsWith("2.core/" + root + "/"))).sort();
  const collectionIndexPaths = new Map(discoveredFiles
    .filter((file) => file.split("/").pop() === "index.md")
    .map((file) => {
      const relativePath = file;
      return [recordCollection(relativePath), relativePath];
    }));
  const files = discoveredFiles
    .filter((file) => file.split("/").pop() !== "index.md")
    .filter((file) => file !== "2.core/memory/core.md");
  const records = [];
  const byPath = new Map();
  const collectionCounts = new Map();
  const themeMembership = new Map();

  for (const file of files) {
    const relativePath = file;
    const content = contents.get(file);
    const parsed = parseMarkdown(content);
    const title = parsed.metadata.title || parsed.body.match(/^#\s+(.+)$/m)?.[1]?.trim() || file.split("/").pop().replace(/\.md$/, "");
    const id = relativePath.replace(/\.md$/, "");
    const headings = [...parsed.body.matchAll(/^##\s+(.+)$/gm)].map((match) => match[1].trim());
    const stateCount = (parsed.body.match(/\[state:[^\]]+\]/g) || []).length;
    const eventCount = (parsed.body.match(/\[event:[^\]]+\]/g) || []).length;
    const links = markdownLinks(content);
    const preview = currentStatePreview(parsed.body);
    const record = {
      id,
      title,
      kind: recordKind(relativePath, parsed.metadata),
      collection: recordCollection(relativePath),
      path: relativePath,
      excerpt: preview.excerpt.slice(0, 240),
      details: preview.details,
      headings,
      stateCount,
      eventCount,
      links,
      file,
    };
    records.push(record);
    byPath.set(file, record);
    collectionCounts.set(record.collection, (collectionCounts.get(record.collection) || 0) + 1);
    if (record.kind !== "theme") themeMembership.set(record.id, []);
  }

  const resolvedLinks = new Map(records.map((record) => [record.id, new Set()]));
  for (const record of records) {
    for (const link of record.links) {
      const target = byPath.get(resolveLink(record.file, link));
      if (target && target.id !== record.id) resolvedLinks.get(record.id).add(target.id);
    }
  }
  const themes = records.filter((record) => record.kind === "theme");
  // Visit actual links in theme order so the primary theme stays stable.
  for (const theme of themes) {
    for (const target of resolvedLinks.get(theme.id)) {
      if (themeMembership.has(target) && resolvedLinks.get(target).has(theme.id)) {
        themeMembership.get(target).push(theme.id);
      }
    }
  }

  const collections = [...collectionCounts.keys()].sort();
  const nodes = [
    ...collections.map((collection) => ({
      id: `collection:${collection}`,
      title: collection.replace(/\b\w/g, (letter) => letter.toUpperCase()),
      kind: "collection",
      collection,
      path: collectionIndexPaths.get(collection) || "",
      excerpt: `Collection containing ${collectionCounts.get(collection)} records.`,
      details: {}, headings: [], stateCount: 0, eventCount: 0, themeIds: [],
    })),
    ...records.map((record) => ({
      id: record.id, title: record.title, kind: record.kind, collection: record.collection,
      path: record.path, excerpt: record.excerpt, details: record.details, headings: record.headings,
      stateCount: record.stateCount, eventCount: record.eventCount, themeIds: themeMembership.get(record.id) ?? [],
    })),
  ];
  const edges = records.map((record) => ({ source: `collection:${record.collection}`, target: record.id, kind: "collection" }));
  for (const record of records) {
    for (const target of resolvedLinks.get(record.id)) {
      edges.push({ source: record.id, target, kind: "reference" });
    }
  }
  return { nodes, edges, themes: themes.map(({ id, title }) => ({ id, title })) };
}

// Both local and downloaded indexes use normalized repository-relative paths.
export function markdownFileEntry({ path, content }) {
  const parsed = parseMarkdown(content);
  const filename = path.split("/").pop();
  const title = String(parsed.metadata.title || parsed.body.match(/^#\s+(.+)$/m)?.[1]?.trim() || filename.replace(/\.md$/, ""));
  return { path, title, filename, folders: path.split("/").slice(0, -1) };
}

export function buildBrainData(entries) {
  const files = entries.map(markdownFileEntry).sort((a, b) => a.path.localeCompare(b.path));
  return {
    schemaVersion: 5,
    source: "repository snapshot (read-only)",
    graph: buildGraph(entries),
    markdown: { files },
  };
}
