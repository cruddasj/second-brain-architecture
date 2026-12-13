import assert from "node:assert/strict";
import test from "node:test";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import MarkdownContent from "../app/records/[...path]/markdown-content.tsx";
import { collectImages, imagePath } from "../offline/reader-markdown.mjs";

const render = (markdown, resolveImage) =>
  renderToStaticMarkup(React.createElement(MarkdownContent, { markdown, resolveImage }));

test("alerts retain formatted paragraphs and lists without changing ordinary quotes", () => {
  for (const kind of ["Important", "Tip", "Warning", "Note", "Caution"]) {
    const html = render(`> [!${kind.toUpperCase()}]\n> **First**\n>\n> Second\n>\n> - Third`);
    assert.ok(html.includes(`data-alert="${kind.toLowerCase()}"`));
    assert.ok(html.includes(`class="alert-title">${kind}</strong>`));
    assert.match(html, /<p><strong>First<\/strong><\/p><p>Second<\/p><ul><li>Third/);
  }
  assert.match(render("> [!OTHER]\n> Text"), /<blockquote><p>\[!OTHER\]/);
  assert.doesNotMatch(render("```\n> [!IMPORTANT]\n```"), /data-alert/);
});

test("image discovery uses the same references and repository boundaries as the reader", async () => {
  const path = "notes/sub/page.md";
  const content = [
    "![A *small* map][map]", "", '[map]: ../A%20map.png "Key"', "",
    "![Again](/notes/A%20map.png)", "", "`![Example](code.png)`",
    "![External](https://example.org/map.jpg)", "![Escape](../../../escape.png)",
    "![Other](file.txt)", "![Missing](missing.jpg)",
  ].join("\n");
  const requests = [];
  const images = await collectImages([{ path, content }], async target => {
    requests.push(target);
    if (target === "notes/A map.png") return { sha: "sample", content: "YWJj" };
  });
  assert.deepEqual(requests, ["notes/A map.png", "notes/sub/missing.jpg"]);
  const html = render(content, href => images[imagePath(path, href)]?.src);
  assert.match(html, /src="data:image\/png;base64,YWJj" alt="A small map" title="Key"/);
  assert.match(html, /Load image from example.org/);
  assert.doesNotMatch(html, /src="https?:/);
  assert.match(html, /<span>Missing<\/span>/);
});

test("unsafe sources stay inert and raw HTML is text", () => {
  const html = render("![bad](javascript:alert) ![data](data:text/html,x) [link](javascript:alert) <script>bad()</script>");
  assert.doesNotMatch(html, /<img|<script|href=|<button/);
  assert.match(html, /&lt;script&gt;/);
});

test("standard block and inline syntax render together", () => {
  const html = render([
    "Overview", "========", "", "4) **Bold and *italic***", "", "~~old~~  ",
    "[new][ref] &amp; \\*literal\\* <https://example.org>", "", '[ref]: https://example.org/new "Title"',
    "", "Left | Right", ":--- | ---:", "a\\|b | value", "", "___",
  ].join("\n"));
  assert.match(html, /<h1 id="overview">/);
  assert.match(html, /<ol start="4"><li><strong>Bold and <em>italic<\/em><\/strong>/);
  assert.match(html, /<del>old<\/del><br\/>/);
  assert.match(html, /href="https:\/\/example.org\/new" title="Title"/);
  assert.match(html, /&amp; \*literal\* <a href="https:\/\/example.org"/);
  assert.match(html, /text-align:left">a\|b<\/td><td style="text-align:right">value/);
  assert.match(html, /<hr\/>/);
});
