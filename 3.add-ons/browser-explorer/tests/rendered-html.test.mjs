import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { readFile } from "node:fs/promises";
import net from "node:net";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

// Structural checks span the graph modules; runtime behavior is covered by the
// graph presentation tests and the installed-shell browser regression suite.
async function readGraphSource() {
  return (
    await Promise.all(
      [
        "knowledge-graph.tsx",
        "use-graph-renderer.ts",
        "graph-presentation.ts",
        "graph-light.ts",
        "graph-positions.ts",
        "graph-types.ts",
      ].map((file) =>
        readFile(new URL("../app/" + file, import.meta.url), "utf8"),
      ),
    )
  ).join("\n");
}

async function readMarkdownSource() {
  return (
    await Promise.all(
      ["records/[...path]/markdown-content.tsx", "markdown-parser.ts"].map(
        (file) => readFile(new URL("../app/" + file, import.meta.url), "utf8"),
      ),
    )
  ).join("\n");
}

async function productionServer() {
  const port = await new Promise((resolve, reject) => {
    const server = net.createServer();
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      server.close((error) => (error ? reject(error) : resolve(address.port)));
    });
  });
  const cwd = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
  const child = spawn(process.execPath, ["scripts/preview.mjs"], {
    cwd,
    stdio: "ignore",
    env: { ...process.env, PORT: String(port) },
  });
  const origin = `http://127.0.0.1:${port}${process.env.NEXT_PUBLIC_BASE_PATH || ""}`;
  for (let attempt = 0; attempt < 100; attempt += 1) {
    if (child.exitCode !== null)
      throw new Error(`Next.js server exited with code ${child.exitCode}`);
    try {
      const response = await fetch(origin + "/");
      if (response.ok) return { child, origin };
    } catch {}
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  child.kill();
  throw new Error("Timed out waiting for the Next.js server");
}
test("start and demo launch the same explorer mode", async () => {
  const packageJson = JSON.parse(
    await readFile(new URL("../package.json", import.meta.url), "utf8"),
  );
  assert.equal(packageJson.scripts.start, "node scripts/demo.mjs");
  assert.equal(packageJson.scripts.demo, "node scripts/demo.mjs");
  assert.equal(packageJson.scripts.preview, "node scripts/preview.mjs");
});
test("production build renders the graph-focused explorer shell", async () => {
  const html = await readFile(
    new URL("../.next/server/app/index.html", import.meta.url),
    "utf8",
  );
  assert.match(html, /<title>Second Brain Explorer<\/title>/);
  assert.doesNotMatch(html, /Private knowledge workspace|Collapse menu/);
  assert.match(html, /<h1>Second Brain <span>Explorer<\/span><\/h1>/);
  assert.match(html, /Knowledge graph/);
  assert.doesNotMatch(html, /Switch to (?:dark|light) mode/);
  assert.doesNotMatch(html, /Read-only Core records|class="brand-mark"/);
  assert.doesNotMatch(html, /Skill Studio/);
});
test("Cytoscape owns graph rendering for the lifetime of the component", async () => {
  const source = await readGraphSource();
  assert.match(source, /cytoscape\(\{/);
  assert.match(source, /container: containerRef\.current/);
  assert.match(source, /cyRef\.current = cy/);
  assert.match(source, /cy\.destroy\(\)/);
  assert.doesNotMatch(
    source.slice(source.indexOf("return <section")),
    /<svg|<line|<circle|<path/,
  );
});
test("Cytoscape tracks its responsive canvas before rendering graph data", async () => {
  const source = await readGraphSource();
  const css = await readFile(
    new URL("../app/globals.css", import.meta.url),
    "utf8",
  );
  assert.match(source, /new ResizeObserver\(\(\) => cy\.resize\(\)\)/);
  assert.match(source, /resizeObserver\.observe\(containerRef\.current\)/);
  assert.match(source, /resizeObserver\.disconnect\(\)/);
  assert.match(source, /cy\.resize\(\);\s*cy\.elements\(\)\.remove\(\)/);
  assert.match(css, /\.cytoscape-graph \{ position: absolute; inset: 0;/);
});
test("graph data becomes Cytoscape nodes and both kinds of edges", async () => {
  const source = await readGraphSource();
  assert.match(source, /graph\.nodes\.map/);
  assert.match(source, /group: "nodes"/);
  assert.match(source, /graph\.edges\.map/);
  assert.match(source, /group: "edges"/);
  assert.match(source, /classes: edge\.kind/);
  assert.match(source, /"collection" \| "reference"/);
});
test("saved positions support drag and keyboard movement without an automatic overwrite", async () => {
  const source = await readGraphSource();
  assert.match(source, /layout: \{ name: "preset" \}/);
  assert.match(source, /cy\.on\("free", "node"/);
  assert.match(source, /localStorage\.setItem\(storageKey/);
  assert.match(
    source,
    /const hasSavedPositions = Object\.keys\(saved\)\.length > 0/,
  );
  assert.match(source, /position: existing\[node\.id\] \|\| saved\[node\.id\]/);
  assert.match(
    source,
    /if \(hasSavedPositions\) fitNodes\(cy, cy\.nodes\(":visible"\)\);\s*else arrangeGraph\(\)/,
  );
  assert.match(source, /ArrowLeft/);
  assert.match(source, /event\.shiftKey/);
});
test("Arrange graph uses a spacious animated cose layout over visible elements", async () => {
  const source = await readGraphSource();
  assert.match(source, /function|const arrangeGraph/);
  assert.match(source, /cy\.nodes\(":visible"\)/);
  assert.match(source, /visibleNodes\.union\(cy\.edges\(":visible"\)\)/);
  assert.match(source, /name: "cose"/);
  assert.match(source, /nodeRepulsion: 24000/);
  assert.match(source, /idealEdgeLength: 240/);
  assert.match(source, /nodeOverlap: 80/);
  assert.match(source, /gravity: 0?\.08/);
  assert.match(source, /padding: fitPadding/);
  assert.match(
    source,
    /animate: !window\.matchMedia\("\(prefers-reduced-motion: reduce\)"\)\.matches/,
  );
  assert.match(source, /fit: true/);
  assert.match(source, /aria-label="Arrange graph"\s+title="Arrange graph"/);
  assert.match(source, /fitNodes\(cy, visibleNodes\)/);
});
test("Arrange graph is the only automatic layout control and persists stable results", async () => {
  const source = await readGraphSource();
  assert.match(source, /layout\.one\("layoutstop"/);
  assert.match(
    source,
    /visibleNodes\.forEach[\s\S]*saved\[node\.id\(\)\] = node\.position\(\)/,
  );
  assert.doesNotMatch(source, /resetLayout|Reset layout|fa-rotate-left/);
});
test("search and collection filters are overlaid inside the graph canvas", async () => {
  const source = await readGraphSource();
  const css = await readFile(
    new URL("../app/globals.css", import.meta.url),
    "utf8",
  );
  assert.match(
    source,
    /className="graph-stage">\s*<div className="graph-controls"/,
  );
  assert.match(css, /\.graph-controls, \.graph-actions \{ position: absolute/);
  assert.doesNotMatch(source, /graph-toolbar/);
});
test("collection filter precedes search and controls use Font Awesome icons", async () => {
  const graph = await readGraphSource();
  const page = await readFile(
    new URL("../app/application-shell.tsx", import.meta.url),
    "utf8",
  );
  const layout = await readFile(
    new URL("../app/layout.tsx", import.meta.url),
    "utf8",
  );
  assert.match(graph, /className="graph-controls">\s*<select[\s\S]*?<label>/);
  assert.match(page, /className="navigation-chevron"/);
  assert.match(graph, /fa-solid fa-plus/);
  assert.match(layout, /@fortawesome\/fontawesome-free\/css\/fontawesome.min.css/);
});
test("collection filter preserves collection node title casing", async () => {
  const source = await readGraphSource();
  assert.match(source, /label: node\.title/);
  assert.match(
    source,
    /<option key=\{value\} value=\{value\}>\s*\{label\}\s*<\/option>/,
  );
});
test("search exposes an accessible, theme-styled clear button without covering its text", async () => {
  const graph = await readGraphSource();
  const css = await readFile(
    new URL("../app/globals.css", import.meta.url),
    "utf8",
  );
  assert.match(
    graph,
    /query && \(\s*<button\s+type="button"\s+className="search-clear"/,
  );
  assert.match(graph, /onClick=\{\(\) => setQuery\(""\)\}/);
  assert.match(graph, /aria-label="Clear search"/);
  assert.match(graph, /className="search-clear-icon" aria-hidden="true"/);
  assert.match(css, /\.graph-controls input \{[^}]*padding: 0 40px 0 14px/);
  assert.match(
    css,
    /\.graph-controls \.search-clear \{[^}]*position: absolute[^}]*background: var\(--primary-container\)[^}]*color: var\(--on-primary-container\)/,
  );
  assert.match(
    css,
    /\.search-clear-icon \{[^}]*display: block[^}]*width: 11px[^}]*height: 11px/,
  );
  assert.match(
    css,
    /\.search-clear-icon::before \{ transform: rotate\(45deg\)/,
  );
  assert.match(
    css,
    /\.search-clear-icon::after \{ transform: rotate\(-45deg\)/,
  );
});
test("graph filters use a quiet focus state and give the collection arrow room", async () => {
  const css = await readFile(
    new URL("../app/globals.css", import.meta.url),
    "utf8",
  );
  assert.match(css, /\.graph-controls select \{[^}]*appearance: none/);
  assert.match(css, /\.graph-controls select \{[^}]*padding: 0 50px 0 12px/);
  assert.match(
    css,
    /\.graph-controls select \{[^}]*background-position: right 20px center/,
  );
  assert.match(
    css,
    /\.graph-controls input:focus-visible, \.graph-controls select:focus-visible \{ outline: none; \}/,
  );
  assert.match(
    css,
    /\.graph-controls input:focus, \.graph-controls select:focus \{ background-color: rgba\(255, 255, 255, \.05\); \}/,
  );
});
test("Cytoscape configures native panning and bounded pointer zoom", async () => {
  const source = await readGraphSource();
  assert.match(source, /panningEnabled: true/);
  assert.match(source, /userPanningEnabled: true/);
  assert.match(source, /userZoomingEnabled: true/);
  assert.match(source, /minZoom/);
  assert.match(source, /maxZoom/);
  assert.match(source, /renderedPosition/);
  assert.match(source, /zoomBy\(0?\.15\)/);
  assert.match(source, /zoomBy\(-0?\.15\)/);
});
test("the initial viewport fits visible nodes with room for labels", async () => {
  const source = await readGraphSource();
  assert.match(source, /const fitPadding = 72/);
  assert.match(source, /hasInitialFitRef/);
  assert.match(source, /fitNodes\(cy, cy\.nodes\(":visible"\)\)/);
});
test("selection opens details while filters and neighbour focus update Cytoscape visibility", async () => {
  const source = await readGraphSource();
  assert.match(
    source,
    /cy\.on\("tap", "node", \(event\) => selectNode\(event\.target\.id\(\)\)\)/,
  );
  assert.match(source, /Filter by collection/);
  assert.match(source, /Search all records/);
  assert.match(source, /node\.style\("display"/);
  assert.match(source, /toggleClass\("focus-hidden"/);
  assert.match(source, /Focus on neighbours/);
  assert.match(source, /Show full graph/);
});
test("selected nodes use a pulsing circular halo without a pointer-down box", async () => {
  const source = await readGraphSource();
  assert.match(source, /"underlay-shape": "ellipse"/);
  assert.match(source, /"underlay-color": light \? "#ffffff" : accent/);
  assert.match(source, /"overlay-opacity": 0/);
  assert.match(source, /requestAnimationFrame\(pulse\)/);
  assert.match(source, /prefers-reduced-motion: reduce/);
  assert.match(
    source,
    /className="detail-content">\s*\{selected \? \(\s*<>\s*<button[\s\S]*?Focus on neighbours/,
  );
});
test("keyboard node controls expose names, counts, selection, and visible focus", async () => {
  const source = await readGraphSource();
  assert.match(source, /role="img"/);
  assert.match(source, /visible nodes/);
  assert.match(source, /graph-keyboard-nodes/);
  assert.match(source, /aria-label=.*Use arrow keys to move/);
  assert.match(source, /aria-pressed/);
  assert.match(source, /keyboard-focus/);
  assert.match(source, /Enter/);
  assert.match(source, /event\.key === " "/);
});
test("Cytoscape styling preserves theme fills, node kinds, edge kinds, and theme pies", async () => {
  const source = await readGraphSource();
  assert.match(source, /"background-image-containment": "over"/);
  assert.match(source, /pie-1-background-color/);
  assert.match(source, /pie-7-background-size/);
  assert.match(source, /node\.collection/);
  assert.match(source, /node\.theme/);
  assert.match(source, /shape: "diamond"/);
  assert.match(source, /edge\.reference/);
  assert.match(source, /"line-style": "dashed"/);
  assert.match(source, /#2f7fc1/);
  assert.match(source, /#35b8b4/);
  assert.match(source, /#c4c966/);
});
test("appearance defaults to dark and supports a light background before rendering", async () => {
  const source = await readFile(
    new URL("../app/page.tsx", import.meta.url),
    "utf8",
  );
  const layout = await readFile(
    new URL("../app/layout.tsx", import.meta.url),
    "utf8",
  );
  const css = await readFile(
    new URL("../app/globals.css", import.meta.url),
    "utf8",
  );
  assert.doesNotMatch(source, /second-brain-theme|toggleTheme|theme-toggle/);
  assert.doesNotMatch(layout, /second-brain-theme|prefers-color-scheme/);
  assert.match(css, /:root \{\s*color-scheme: dark/);
  assert.match(css, /data-background="Light"\] \{\s*color-scheme: light/);
  assert.match(layout, /__html: paletteScript/);
});

test("desktop layout uses a viewport-height graph between collapsible side panels", async () => {
  const page = await readFile(
    new URL("../app/application-shell.tsx", import.meta.url),
    "utf8",
  );
  const graph = await readGraphSource();
  const css = await readFile(
    new URL("../app/globals.css", import.meta.url),
    "utf8",
  );
  assert.match(page, /Collapse navigation panel/);
  assert.match(page, /navigation-collapsed/);
  assert.match(graph, /Collapse node information panel/);
  assert.match(graph, /detail-collapsed/);
  assert.match(css, /height: 100dvh/);
  assert.match(css, /body:has\(\.brain-shell\) \{ overflow: hidden/);
});

test("desktop navigation overlays the graph while its collapsed rail reserves canvas space", async () => {
  const css = await readFile(
    new URL("../app/globals.css", import.meta.url),
    "utf8",
  );
  assert.match(css, /\.brain-shell \{ position: relative;/);
  assert.match(
    css,
    /\.navigation-panel \{ position: absolute;[^}]*width: 300px;/,
  );
  assert.match(
    css,
    /\.navigation-collapsed \.navigation-panel \{ width: 72px;/,
  );
  assert.match(css, /\.workspace-pane \{[^}]*padding: 16px 16px 16px 316px;/);
  assert.match(
    css,
    /\.graph-stage-wrap \{ position: relative; display: grid; grid-template-columns: minmax\(0, 1fr\) 315px;/,
  );
  assert.match(
    css,
    /\.graph-workspace\.detail-collapsed \.graph-stage-wrap \{ grid-template-columns: minmax\(0, 1fr\) 64px;/,
  );
  assert.match(css, /\.graph-detail \{ position: relative;[^}]*width: 315px;/);
  assert.match(css, /\.detail-collapsed \.graph-detail \{ width: 64px;/);
});

test("navigation starts collapsed and development indicators are disabled", async () => {
  const page = await readFile(
    new URL("../app/application-shell.tsx", import.meta.url),
    "utf8",
  );
  const config = await readFile(
    new URL("../next.config.ts", import.meta.url),
    "utf8",
  );
  assert.match(page, /useState\(false\)/);
  assert.match(config, /devIndicators: false/);
});

test("detail panel prevents horizontal scrolling and graph legend mirrors node fills", async () => {
  const css = await readFile(
    new URL("../app/globals.css", import.meta.url),
    "utf8",
  );
  assert.match(css, /\.graph-detail \{[^}]*overflow-x: hidden/);
  assert.match(
    css,
    /\.detail-content \{ min-width: 0; overflow-wrap: anywhere/,
  );
  assert.match(css, /\.legend-theme \{[^}]*background: #35b8b4/);
  assert.match(css, /--graph-neutral: #f4f1ef/);
  assert.match(css, /\.legend-record \{[^}]*background: var\(--graph-neutral\)/);
  assert.match(css, /\.legend-collection \{[^}]*background: var\(--primary\)[^}]*box-shadow:/);
});

test("panel controls occupy dedicated headers instead of overlapping content", async () => {
  const page = await readFile(
    new URL("../app/application-shell.tsx", import.meta.url),
    "utf8",
  );
  const graph = await readGraphSource();
  const css = await readFile(
    new URL("../app/globals.css", import.meta.url),
    "utf8",
  );
  assert.match(page, /className="navigation-header"/);
  assert.match(graph, /className="detail-panel-header"/);
  assert.match(css, /\.navigation-header \{ display: flex/);
  assert.match(css, /\.detail-panel-header \{ display: flex/);
  assert.doesNotMatch(css, /\.detail-toggle \{ position: absolute/);
});

test("desktop navigation toggle stays fixed while its panel expands", async () => {
  const page = await readFile(
    new URL("../app/application-shell.tsx", import.meta.url),
    "utf8",
  );
  const css = await readFile(
    new URL("../app/globals.css", import.meta.url),
    "utf8",
  );
  assert.match(
    page,
    /navigationOpen \? "navigation-expanded" : "navigation-collapsed"/,
  );
  assert.match(
    css,
    /@media \(min-width: 901px\) \{\s*\.navigation-expanded \.navigation-header \.navigation-toggle \{ margin-left: 4px; \}/,
  );
});

test("desktop installation panel can use the full connection workspace width", async () => {
  const css = await readFile(
    new URL("../app/globals.css", import.meta.url),
    "utf8",
  );
  assert.match(
    css,
    /@media \(min-width: 901px\) \{[\s\S]*?\.install-section \{ width: 100%; max-width: none; \}/,
  );
});

test("dark appearance uses soft shadows on cards and the outer graph and the Second Brain gradient logo", async () => {
  const css = await readFile(
    new URL("../app/globals.css", import.meta.url),
    "utf8",
  );
  const layout = await readFile(
    new URL("../app/layout.tsx", import.meta.url),
    "utf8",
  );
  const favicon = await readFile(
    new URL("../public/favicon.svg", import.meta.url),
    "utf8",
  );
  assert.match(css, /--canvas: #0b0b21/);
  assert.match(css, /--shadow: rgb\(0 0 0 \/ 42%\)/);
  assert.match(css, /backdrop-filter: none/);
  assert.match(css, /--text: #faf9ff/);
  assert.match(layout, /favicon\.svg/);
  assert.match(favicon, /<title id="title">Second Brain logo<\/title>/);
  assert.match(favicon, /id="brandGradient"/);
});

test("selected nodes expose links to associated Markdown files", async () => {
  const source = await readGraphSource();
  assert.match(source, /Associated Markdown files/);
  assert.match(source, /<Link key=\{file.path\} href=\{recordHref\(file.path\)\.slice\(basePath.length\)\}/);
});

test("selected records present dates and sources separately from their summary", async () => {
  const source = await readGraphSource();
  assert.match(source, /className="detail-metadata"/);
  assert.match(source, /Last confirmed/);
  assert.match(source, /month: "long"/);
});

test("record pages render styled Markdown with graph navigation", async () => {
  const page = await readFile(
    new URL("../app/record/page.tsx", import.meta.url),
    "utf8",
  );
  const renderer = await readMarkdownSource();
  const css = await readFile(
    new URL("../app/globals.css", import.meta.url),
    "utf8",
  );
  assert.doesNotMatch(page, /Back to knowledge graph/);
  assert.match(page, /ApplicationShell/);
  assert.match(page, /RecordSearch/);
  const search = await readFile(new URL("../app/record/record-search.tsx", import.meta.url), "utf8");
  assert.match(search, /MarkdownContent/);
  assert.match(renderer, /type: "heading"/);
  assert.match(renderer, /case "table"/);
  assert.match(css, /\.markdown-content h1/);
});

test("event cards share the current-state card and metadata-table styles", async () => {
  const css = await readFile(
    new URL("../app/globals.css", import.meta.url),
    "utf8",
  );
  assert.match(css, /\.state-list, \.event-list/);
  assert.match(css, /\.state-item, \.event-item/);
  assert.match(css, /\.state-metadata-wrap, \.event-metadata-wrap/);
});

test("static record shell does not expose local files or filesystem paths", async (t) => {
  const { child, origin } = await productionServer();
  t.after(() => child.kill());
  assert.equal(
    (await fetch(origin + "/record?file=2.core/memory/core.md")).status,
    200,
  );
  for (const file of [
    "/brain-data.json",
    "/demo-brain-data.json",
    "/2.core/memory/core.md",
    "/records/package.json",
    "/record/..%2F..%2Fpackage.json",
  ])
    assert.equal((await fetch(origin + file)).status, 404);
});

test("knowledge graph uses a circular glow in both background modes", async () => {
  const css = await readFile(
    new URL("../app/globals.css", import.meta.url),
    "utf8",
  );
  const stage = css.match(/\.graph-stage \{[^}]+\}/)?.[0] || "";
  assert.match(stage, /--graph-canvas: var\(--canvas\)/);
  const light = css.match(/\[data-background="Light"\] \.graph-stage \{[^}]+\}/)?.[0] || "";
  for (const rule of [stage, light]) {
    assert.match(rule, /radial-gradient\(circle closest-side at center,/);
  }
  assert.match(css, /\.cytoscape-graph/);
});

test("knowledge graph labels use the legend font stack", async () => {
  const graph = await readGraphSource();
  const css = await readFile(
    new URL("../app/globals.css", import.meta.url),
    "utf8",
  );
  assert.match(
    css,
    /body \{[^}]*font-family: system-ui, sans-serif/,
  );
  assert.match(graph, /"font-family": fontFamily/);
  assert.match(graph, /palette\.fontFamily/);
});
