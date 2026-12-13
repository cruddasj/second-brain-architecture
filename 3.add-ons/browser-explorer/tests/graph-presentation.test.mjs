import assert from "node:assert/strict";
import test from "node:test";
import {
  graphElements,
  graphStyles,
  themePalette,
} from "../app/graph-presentation.ts";
import { loadPositions, savePositions } from "../app/graph-positions.ts";
import { storageScope } from "../offline/paths.mjs";

function node(id, overrides = {}) {
  return {
    id,
    title: id,
    kind: "record",
    collection: "knowledge",
    path: `${id}.md`,
    excerpt: "",
    details: {},
    headings: [],
    stateCount: 0,
    eventCount: 0,
    themeIds: [],
    ...overrides,
  };
}

test("labels show 50 characters before clipping without splitting surrogate pairs", () => {
  const title = "x".repeat(49) + "\u{1F319}";
  const nodes = [node("a", { title }), node("b", { title: title + "more" })];
  const elements = graphElements({ nodes, edges: [] }, new Map(), {}, {});
  assert.deepEqual(elements.map(item => item.data.shortLabel), [title, title + "…"]);
  assert.equal(elements[1].data.title, title + "more");
});

test("graph elements retain labels, theme pies, edge identity and directional colours", () => {
  const graph = {
    nodes: [
      node("collection", { kind: "collection", themeIds: ["first"] }),
      node("record", {
        title: "A title longer than twenty-four characters",
        themeIds: ["first", "second"],
      }),
      node("unthemed"),
      node("unknown-theme", { themeIds: ["missing"] }),
    ],
    edges: [
      { source: "collection", target: "record", kind: "collection" },
      { source: "unthemed", target: "record", kind: "reference" },
      { source: "unthemed", target: "record", kind: "reference" },
      { source: "record", target: "unthemed", kind: "reference" },
    ],
    themes: [
      { id: "first", title: "First" },
      { id: "second", title: "Second" },
    ],
  };
  const before = structuredClone(graph);
  const elements = graphElements(
    graph,
    new Map([
      ["first", "red"],
      ["second", "blue"],
    ]),
    {},
    {},
  );
  const record = elements[1];
  assert.equal(record.data.shortLabel, "A title longer than twenty-four characters");
  assert.equal(record.classes, "record themed multi-theme");
  assert.equal(record.data.themeColour, "red");
  assert.deepEqual(
    [
      record.data.pie1,
      record.data.pieSize1,
      record.data.pie2,
      record.data.pieSize2,
    ],
    ["red", 50, "blue", 50],
  );
  assert.deepEqual(
    [record.data.pie7, record.data.pieSize7],
    ["transparent", 0],
  );
  assert.equal(elements[2].data.themeColour, "#f4f1ef");
  assert.equal(elements[3].data.themeColour, themePalette[0]);
  assert.deepEqual(
    elements.slice(4).map((edge) => [edge.data.id, edge.data.edgeColour]),
    [
      ["collection:collection:record:0", "red"],
      ["reference:unthemed:record:1", "red"],
      ["reference:unthemed:record:2", "red"],
      ["reference:record:unthemed:3", "#9da4a7"],
    ],
  );
  assert.deepEqual(graph, before);
});

test("current graph positions take precedence over saved positions and new-node defaults", () => {
  const graph = {
    nodes: [node("current"), node("saved"), node("new")],
    edges: [],
    themes: [],
  };
  const existing = { current: { x: 0, y: 0 } };
  const saved = { current: { x: 10, y: 20 }, saved: { x: 30, y: 40 } };
  assert.deepEqual(
    graphElements(graph, new Map(), existing, saved).map(
      (item) => item.position,
    ),
    [
      { x: 0, y: 0 },
      { x: 30, y: 40 },
      { x: 500, y: 360 },
    ],
  );
  assert.deepEqual(saved, {
    current: { x: 10, y: 20 },
    saved: { x: 30, y: 40 },
  });
});

test("graph styles preserve the cascade and provide independent renderer configuration", () => {
  const styles = graphStyles("#ffca86");
  const style = (selector) => styles.find(rule => rule.selector === selector).style;
  const textures = ["node", "node.collection", "node.theme"].map(
    selector => style(selector)["background-image"],
  );
  assert.equal(new Set(textures).size, 3);
  for (const texture of textures) assert.ok(texture.startsWith("data:image/svg+xml;base64,"));
  assert.equal(style("node").color, "#ffffff");
  const lightStyles = graphStyles("#6037bc", true, "Arial, sans-serif");
  const edgeOpacity = rules => rules.filter(rule => rule.selector.startsWith("edge")).map(rule => rule.style.opacity);
  assert.deepEqual(edgeOpacity(styles), [0.52, 0.64, 0.14, 0.9]);
  assert.deepEqual(edgeOpacity(lightStyles), [0.36, 0.44, 0.1, 0.55]);
  const lightNode = lightStyles[0].style;
  for (const rule of lightStyles) {
    const image = rule.style["background-image"];
    if (!image) continue;
    const svg = atob(image.split(",")[1]);
    assert.match(svg, /<feOffset dy="9"/);
    assert.match(svg, /operator="out"/);
    assert.match(svg, rule.selector === "node.theme" ? /<path/ : /<circle/);
    assert.doesNotMatch(atob(style(rule.selector)["background-image"].split(",")[1]), /feOffset/);
  }
  assert.equal(lightStyles.find(rule => rule.selector === ".selected, .keyboard-focus").style["underlay-color"], "#ffffff");
  assert.equal(lightNode["font-family"], "Arial, sans-serif");
  assert.equal(lightNode["border-color"], "#404040");
  assert.equal(lightNode["border-opacity"], 0.75);
  assert.equal(lightNode.color, "#202336");
  assert.equal(lightNode["background-color"], "#586984");
  const diamond = atob(style("node.theme")["background-image"].split(",")[1]);
  assert.match(diamond, /<feGaussianBlur/);
  assert.doesNotMatch(diamond, /<circle/);
  assert.equal(style("node.theme.selected, node.theme.keyboard-focus")["underlay-opacity"], 0);
  assert.equal(style("node.collection")["background-color"], "#ffca86");
  for (const colour of themePalette) {
    const image = style(`node.themed[themeColour = "${colour}"]`)["background-image"];
    const svg = atob(image.split(",")[1]);
    assert.ok(svg.includes(`stop-color="${colour}"`));
    // SVG focal points default to the gradient centre.
    assert.doesNotMatch(svg, /\bf[xy]=/);
    assert.equal(svg.match(/cx="50%" cy="50%"/g)?.length, 2);
  }
  assert.equal(style("node")["background-image-containment"], "over");
  assert.equal(style("node")["text-outline-width"], 0);
  assert.equal(style("node")["border-color"], "#ffffff");
  assert.equal(style("node")["border-opacity"], 0.75);
  assert.equal(style(".selected, .keyboard-focus")["border-color"], "#ffca86");
  assert.equal(style("node.multi-theme")["pie-7-background-size"], "data(pieSize7)");
  assert.equal(style("edge.connected")["line-color"], "#ffca86");
  assert.equal(style(".selected, .keyboard-focus")["underlay-color"], "#ffca86");
  const selectors = styles.map(rule => rule.selector);
  assert.ok(selectors.indexOf("edge.dimmed") < selectors.indexOf("edge.connected"));
  assert.equal(selectors.at(-1), ".focus-hidden");
  assert.deepEqual(style(".focus-hidden"), { opacity: 0, events: "no" });
  styles[0].style.width = 999;
  assert.equal(graphStyles()[0].style.width, 28);
});

test("graph position storage keeps the existing scope, fallback and round-trip format", (t) => {
  const entries = new Map();
  const original = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
  t.after(() => {
    if (original) Object.defineProperty(globalThis, "localStorage", original);
    else delete globalThis.localStorage;
  });
  Object.defineProperty(globalThis, "localStorage", {
    configurable: true,
    value: {
      getItem: (key) => entries.get(key) ?? null,
      setItem: (key, value) => entries.set(key, value),
    },
  });
  const key = `second-brain-graph-positions-v1:${storageScope}`;
  assert.deepEqual(loadPositions(), {});
  entries.set(key, "invalid JSON");
  assert.deepEqual(loadPositions(), {});
  const positions = { record: { x: 12.5, y: -20 } };
  savePositions(positions);
  assert.equal(entries.get(key), JSON.stringify(positions));
  assert.deepEqual(loadPositions(), positions);
});

test("edge colours keep the first matching node and fall back for missing endpoints", () => {
  const graph = {
    nodes: [node("same", { themeIds: ["first"] }), node("same", { themeIds: ["second"] })],
    edges: [
      { source: "missing", target: "same", kind: "reference" },
      { source: "missing", target: "same", kind: "collection" },
      { source: "same", target: "missing", kind: "reference" },
    ],
    themes: [],
  };
  const colours = new Map([["first", "red"], ["second", "blue"]]);
  const edges = graphElements(graph, colours, {}, {}).slice(graph.nodes.length);
  assert.deepEqual(edges.map(edge => edge.data.edgeColour), ["red", "#9da4a7", "#9da4a7"]);
});
