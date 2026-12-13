import type { Token, Tokens } from "marked";
import { lexDocument, reader } from "../offline/reader-markdown.mjs";

export type Heading = {
  type: "heading";
  level: number;
  text: string;
  id: string;
};

export function headingText(text: string) {
  return text
    .replace(/\[\[([^\]|]+)(?:\|([^\]]+))?\]\]/g, (_, target, label) => label || target)
    .replace(/!?\[([^\]]+)\]\([^)]+\)/g, "$1")
    .replace(/[`*_~]/g, "")
    .trim();
}

export function headingSlug(text: string) {
  return (
    headingText(text)
      .normalize("NFKD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase()
      .replace(/[^\p{Letter}\p{Number}]+/gu, "-")
      .replace(/^-+|-+$/g, "") || "section"
  );
}

export function headingDefinition(source: string) {
  const explicit = source.match(/\s+\{#([A-Za-z][\w:.-]*)\}\s*$/);
  const text = explicit ? source.slice(0, explicit.index).trim() : source;
  return { text, base: explicit?.[1] || headingSlug(text) };
}

export function uniqueHeadingId(base: string, used: Set<string>) {
  let id = base;
  let suffix = 2;
  while (used.has(id)) id = `${base}-${suffix++}`;
  used.add(id);
  return id;
}

export type ReaderHeading = Tokens.Heading & Heading;

export function parseMarkdown(markdown: string): Token[] {
  const blocks = lexDocument(markdown);
  const used = new Set<string>();
  reader.walkTokens(blocks, (block: Token) => {
    if (block.type !== "heading") return;
    const { text, base } = headingDefinition(block.text);
    if (text !== block.text) {
      const last = block.tokens?.at(-1);
      if (last?.type === "text") last.text = last.text.replace(/\s*\{#[\w:.-]+\}\s*$/, "");
    }
    Object.assign(block, { text, level: block.depth, id: uniqueHeadingId(base, used) });
  });
  return blocks;
}

export function headingOutline(markdown: string): Heading[] {
  return parseMarkdown(markdown).filter(
    (block): block is ReaderHeading => block.type === "heading",
  );
}
