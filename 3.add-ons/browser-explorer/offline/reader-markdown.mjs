import { Marked, Tokenizer } from "marked";
import { decodeHTMLStrict } from "entities";
import { parseWikilink } from "./markdown-links.mjs";

// Use the same lexer for display and image discovery. Never insert generated HTML.
export const reader = new Marked({
  extensions: [{
    name: "wikilink",
    level: "inline",
    start: source => source.search(/!?\[\[/),
    tokenizer(source) {
      const raw = /^!?\[\[[^\]\n]+\]\]/.exec(source)?.[0];
      if (!raw) return;
      const wiki = parseWikilink(raw);
      if (!wiki || this.lexer.state.inLink) return { type: "text", raw, text: raw };
      return { type: "link", raw, href: raw, tokens: [{ type: "text", raw, text: wiki.label }] };
    },
  }],
  tokenizer: {
    table(source) {
      // An alias separator inside a table cell is not a column separator.
      if (!/^[^\n]+\n[ |:]*-/.test(source)) return false;
      const candidate = source.split(/\n[ \t]*\n/, 1)[0];
      if (!candidate.includes("[[")) return false;
      const protectedText = candidate.replace(/\[\[[^\]\n]+\]\]/g, wiki => wiki.replaceAll("|", "\\|"));
      const table = Tokenizer.prototype.table.call(this, protectedText);
      if (!table) return false;
      const lines = table.raw.trimEnd().split("\n").length;
      table.raw = candidate.split("\n", lines).join("\n");
      return table;
    },
  },
});

export function lexDocument(markdown) {
  return reader.lexer(markdown.replace(/^---[ \t]*\r?\n[\s\S]*?\r?\n---[ \t]*(?:\r?\n|$)/, ""));
}

export function imagePath(current, href) {
  let path;
  try { path = decodeURIComponent(decodeHTMLStrict(href).split(/[?#]/)[0]); }
  catch { return; }
  if (/^[a-z][\w+.-]*:|^\/\/|[\\\x00-\x1f]/i.test(path)) return;
  const parts = path.startsWith("/") ? [] : current.split("/").slice(0, -1);
  for (const part of path.split("/")) {
    if (!part || part === ".") continue;
    if (part === "..") {
      if (!parts.pop()) return;
    } else {
      if ([".git", ".next", "node_modules", "out", "dist"].includes(part)) return;
      parts.push(part);
    }
  }
  return parts.join("/");
}

export function referencedImages(files) {
  const images = new Map();
  for (const { path, content } of files) {
    if (!content.includes("![")) continue;
    reader.walkTokens(lexDocument(content), token => {
      if (token.type !== "image") return;
      const target = imagePath(path, token.href);
      const ext = target?.match(/\.(png|jpe?g|gif|webp|avif|svg)$/i)?.[1].toLowerCase();
      if (ext) images.set(target, "image/" + (ext === "jpg" ? "jpeg" : ext === "svg" ? "svg+xml" : ext));
    });
  }
  return images;
}

// Keep image bytes separate from searchable Markdown and bound the offline copy.
export async function collectImages(files, read) {
  const images = {};
  let count = 0;
  let remaining = 25 * 1024 * 1024;
  for (const [path, mime] of referencedImages(files)) {
    if (count >= 200 || !remaining) break;
    const file = await read(path, remaining);
    if (!file?.content || !/^[A-Za-z0-9+/]+={0,2}$/.test(file.content)) continue;
    const padding = file.content.endsWith("==") ? 2 : file.content.endsWith("=") ? 1 : 0;
    const size = file.content.length * 3 / 4 - padding;
    if (size > remaining) continue;
    count++;
    remaining -= size;
    images[path] = { sha: file.sha, src: `data:${mime};base64,${file.content}` };
  }
  return images;
}
