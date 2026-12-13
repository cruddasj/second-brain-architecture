import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const source = (path) => readFile(new URL(path, import.meta.url), "utf8");

test("shared shell exposes every destination with pathname-based active semantics", async () => {
  const shell = await source("../app/application-shell.tsx");
  assert.match(shell, /usePathname\(\)/);
  assert.match(shell, /href: "\/", label: "Knowledge graph"/);
  assert.match(shell, /href: "\/markdown", label: "Markdown reader"/);
  assert.match(shell, /href: "\/settings", label: "Settings", icon: "fa-gear"/);
  assert.doesNotMatch(shell, /navigation-icon-pair|fa-arrow-up|fa-arrow-down/);
  assert.match(shell, /aria-current=\{item\.active \? "page"/);
  assert.doesNotMatch(shell, /navigation-note|fa-key/);
  for (const route of ["../app/page.tsx", "../app/markdown/page.tsx", "../app/record/page.tsx", "../app/settings/page.tsx"])
    assert.match(await source(route), /ApplicationShell/);
});

test("responsive navigation becomes a safe-area-aware persistent application bar", async () => {
  const [css, layout] = await Promise.all([source("../app/globals.css"), source("../app/layout.tsx")]);
  assert.match(css, /--bottom-navigation-height: 64px/);
  assert.match(css, /@media \(max-width: 900px\)[\s\S]*?\.navigation-panel, \.navigation-collapsed \.navigation-panel \{[\s\S]*?position: relative;[\s\S]*?grid-row: 2;/);
  assert.match(css, /padding: 0 12px env\(safe-area-inset-bottom\)/);
  assert.match(css, /grid-template-columns: repeat\(3, minmax\(0, 1fr\)\)/);
  assert.match(css, /\.navigation-icon \{[^}]*place-items: center; width: 20px/);
  assert.match(css, /grid-template-rows: minmax\(0, 1fr\) auto/);
  assert.match(css, /@media \(max-width: 519px\)[\s\S]*?clip-path: inset\(50%\)/);
  assert.match(css, /\.application-menu a\[aria-current="page"\] \{[^}]*background-position: center bottom;[^}]*background-size: calc\(100% - 16px\) 3px;/);
  assert.match(layout, /viewportFit: "cover"/);
});

test("reader search is case-insensitive across filename, title, and path and links encoded segments", async () => {
  const reader = await source("../app/markdown/page.tsx");
  const filters = await source("../app/search-filters.ts");
  assert.match(filters, /\[file\.filename, file\.title, file\.path\]/);
  assert.match(filters, /toLocaleLowerCase\(\)/);
  assert.match(reader, /recordHref\(file.path\)/);
  assert.match(reader, /Search Markdown files/);
  assert.match(reader, /<details open=/);
  assert.doesNotMatch(reader, /name: "Repository"/);
  assert.match(reader, /tree\.folders\.map/);
  assert.match(reader, /tree\.files\.map/);
  assert.match(reader, /role="status"/);
  assert.match(reader, /role="alert"/);
});

test("record grid places sticky left-hand contents before the article", async () => {
  const [page, toc, css] = await Promise.all([
    source("../app/record/page.tsx"),
    source("../app/records/[...path]/table-of-contents.tsx"),
    source("../app/globals.css"),
  ]);
  assert.ok(page.indexOf("<TableOfContents") < page.indexOf('<article className="markdown-card"'));
  assert.match(css, /\.record-layout:has\(\.record-toc\) \{ grid-template-columns: 220px minmax\(0, 1fr\); \}/);
  assert.match(css, /\.record-layout \{[^}]*align-items: start/);
  assert.match(css, /\.record-toc \{ position: sticky; top: 0; align-self: start/);
  assert.match(css, /\.record-context \{[^}]*text-align: left/);
  assert.match(css, /\.markdown-card \{ padding: 32px/);
  assert.match(toc, /<aside ref=\{panel\} className="record-toc"/);
  assert.doesNotMatch(toc, /<details|matchMedia/);
});
