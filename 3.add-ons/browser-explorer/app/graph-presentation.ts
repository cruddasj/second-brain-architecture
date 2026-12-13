import type { ElementDefinition, StylesheetJson } from "cytoscape";
import type { GraphData, Point } from "./graph-types";

export const themePalette = [
  "#2f7fc1",
  "#20a7c9",
  "#35b8b4",
  "#66b99a",
  "#91bd78",
  "#c4c966",
  "#e1c84f",
];
export const labelSize = { collection: 15, record: 13 };
const lightNodeOutline = "#404040";
const unthemedColour = "#f4f1ef";

// The texture spans three node diameters. Keep the glow outside
// the fill so only a faint, centred highlight falls on the theme segments.
function nodeLight(colour: string) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="192" height="192" viewBox="-150 -150 300 300">
    <radialGradient id="highlight" cx="50%" cy="50%">
      <stop stop-color="white" stop-opacity=".1"/>
      <stop offset="1" stop-color="white" stop-opacity="0"/>
    </radialGradient>
    <radialGradient id="glow" cx="50%" cy="50%">
      <stop offset=".333" stop-color="${colour}" stop-opacity="0"/>
      <stop offset=".34" stop-color="${colour}" stop-opacity=".42"/>
      <stop offset=".39" stop-color="${colour}" stop-opacity=".37"/>
      <stop offset=".55" stop-color="${colour}" stop-opacity=".18"/>
      <stop offset=".8" stop-color="${colour}" stop-opacity=".04"/>
      <stop offset="1" stop-color="${colour}" stop-opacity="0"/>
    </radialGradient>
    <circle r="150" fill="url(#glow)"/>
    <circle r="50" fill="url(#highlight)"/>
  </svg>`;
  return "data:image/svg+xml;base64," + btoa(svg);
}

// Blur the diamond itself so the light starts at its four edges.
const diamondLight = (colour: string) => "data:image/svg+xml;base64," + btoa(`
  <svg xmlns="http://www.w3.org/2000/svg" width="192" height="192" viewBox="-150 -150 300 300">
    <filter id="blur" x="-100%" y="-100%" width="300%" height="300%">
      <feGaussianBlur stdDeviation="20"/>
    </filter>
    <path d="M0 -50 50 0 0 50 -50 0Z" fill="${colour}" filter="url(#blur)"/>
  </svg>`);

// The texture is drawn over the fill. Cut out the node so the shadow
// cannot darken labels, theme segments or the selected node's interior.
function nodeShadow(shape: "circle" | "diamond") {
  const outline = shape === "circle" ? '<circle r="50"/>' : '<path d="M0 -50 50 0 0 50 -50 0Z"/>';
  return "data:image/svg+xml;base64," + btoa(`
    <svg xmlns="http://www.w3.org/2000/svg" width="192" height="192" viewBox="-150 -150 300 300">
      <filter id="shadow" x="-50%" y="-50%" width="200%" height="200%">
        <feGaussianBlur stdDeviation="9"/>
        <feOffset dy="9"/>
        <feComposite in2="SourceAlpha" operator="out"/>
      </filter>
      <g fill="#172038" opacity=".32" filter="url(#shadow)">${outline}</g>
    </svg>`);
}

// Return fresh styles for each renderer, preserving the selector cascade.
export function graphStyles(accent = "#d0bcff", light = false, fontFamily = "sans-serif"): StylesheetJson {
  const shadow = light ? nodeShadow("circle") : null;
  const texture = (colour: string) => shadow ?? nodeLight(colour);
  const neutral = light ? "#586984" : unthemedColour;
  return [
    {
      selector: "node",
      style: {
        width: 28,
        height: 28,
        shape: "ellipse",
        "background-color": neutral,
        "background-image": texture(neutral),
        "background-image-containment": "over",
        "background-clip": "none",
        "background-width": "300%",
        "background-height": "300%",
        "border-color": light ? lightNodeOutline : "#ffffff",
        "bounds-expansion": 28,
        "background-opacity": 0.76,
        "border-opacity": 0.75,
        "border-width": 1,
        label: "data(shortLabel)",
        color: light ? "#202336" : "#ffffff",
        "font-family": fontFamily,
        "font-size": labelSize.record,
        "font-weight": 400,
        "text-valign": "bottom",
        "text-margin-y": 10,
        "text-outline-width": 0,
        "text-background-color": light ? "#fafbfe" : "#11111e",
        "text-background-padding": 2,
        "text-background-shape": "roundrectangle",
        "text-wrap": "none",
        "overlay-opacity": 0,
      },
    },
    {
      selector: "node.collection",
      style: {
        width: 44,
        height: 44,
        "background-color": accent,
        "background-image": texture(accent),
        "bounds-expansion": 44,
        "font-size": labelSize.collection,
        "font-weight": 500,
        "text-margin-y": 14,
      },
    },
    {
      selector: "node.theme",
      style: {
        width: 36,
        height: 36,
        shape: "diamond",
        "background-color": "#35b8b4",
        "background-image": light ? nodeShadow("diamond") : diamondLight("#35b8b4"),
        "bounds-expansion": 36,
        "font-weight": 500,
      },
    },
    {
      selector: "node.themed",
      style: { "background-color": "data(themeColour)" },
    },
    ...themePalette.map((colour) => ({
      selector: `node.themed[themeColour = "${colour}"]`,
      style: { "background-image": texture(colour) },
    })),
    {
      selector: "node.multi-theme",
      style: {
        "pie-size": "100%",
        "pie-1-background-color": "data(pie1)",
        "pie-1-background-size": "data(pieSize1)",
        "pie-2-background-color": "data(pie2)",
        "pie-2-background-size": "data(pieSize2)",
        "pie-3-background-color": "data(pie3)",
        "pie-3-background-size": "data(pieSize3)",
        "pie-4-background-color": "data(pie4)",
        "pie-4-background-size": "data(pieSize4)",
        "pie-5-background-color": "data(pie5)",
        "pie-5-background-size": "data(pieSize5)",
        "pie-6-background-color": "data(pie6)",
        "pie-6-background-size": "data(pieSize6)",
        "pie-7-background-color": "data(pie7)",
        "pie-7-background-size": "data(pieSize7)",
      },
    },
    {
      selector: "edge",
      style: {
        width: 1.4,
        "curve-style": "straight",
        "line-color": "data(edgeColour)",
        opacity: light ? 0.36 : 0.52,
      },
    },
    {
      selector: "edge.reference",
      style: { width: 1.3, opacity: light ? 0.44 : 0.64, "line-style": "dashed" },
    },
    { selector: "edge.dimmed", style: { opacity: light ? 0.1 : 0.14 } },
    { selector: "node.dimmed", style: { opacity: 0.75 } },
    {
      selector: "edge.connected",
      style: { "line-color": accent, opacity: light ? 0.55 : 0.9, width: 2.2 },
    },
    {
      selector: ".selected, .keyboard-focus",
      style: {
        "border-color": accent,
        "border-opacity": 0.9,
        "border-width": 2,
        "underlay-color": light ? "#ffffff" : accent,
        "underlay-opacity": 0.18,
        "underlay-padding": 7,
        "underlay-shape": "ellipse",
        "font-weight": 500,
        "z-index": 2,
        opacity: 1,
      },
    },
    {
      selector: "node.theme.selected, node.theme.keyboard-focus",
      style: { "underlay-opacity": 0 },
    },
    { selector: ".focus-hidden", style: { opacity: 0, events: "no" } },
  ] as unknown as StylesheetJson;
}

export function graphElements(
  graph: GraphData,
  themeColours: Map<string, string>,
  existing: Record<string, Point>,
  saved: Record<string, Point>,
): ElementDefinition[] {
  const firstThemeByNode = new Map<string, string>();
  const elements: ElementDefinition[] = graph.nodes.map((node) => {
    // Preserve the first matching node even if an input repeats an ID.
    if (!firstThemeByNode.has(node.id)) {
      firstThemeByNode.set(node.id, node.themeIds[0] || "");
    }
    const colours = node.themeIds.map(
      (id) => themeColours.get(id) || themePalette[0],
    );
    const title = Array.from(node.title);
    const pieSize = colours.length ? 100 / colours.length : 0;
    return {
      group: "nodes",
      data: {
        ...node,
        shortLabel: title.length > 50 ? title.slice(0, 50).join("") + "…" : node.title,
        themeColour: colours[0] || unthemedColour,
        ...Object.fromEntries(
          themePalette.map((_, index) => [
            `pie${index + 1}`,
            colours[index] || "transparent",
          ]),
        ),
        ...Object.fromEntries(
          themePalette.map((_, index) => [
            `pieSize${index + 1}`,
            colours[index] ? pieSize : 0,
          ]),
        ),
      },
      classes: `${node.kind} ${colours.length ? "themed" : ""} ${colours.length > 1 ? "multi-theme" : ""}`,
      position: existing[node.id] || saved[node.id] || { x: 500, y: 360 },
    };
  });
  const edges = graph.edges.map((edge, index): ElementDefinition => {
    const endpoint = edge.kind === "reference" ? edge.target : edge.source;
    const themeId = firstThemeByNode.get(endpoint) || "";
    return {
      group: "edges",
      data: {
        id: `${edge.kind}:${edge.source}:${edge.target}:${index}`,
        ...edge,
        edgeColour: themeColours.get(themeId) || "#9da4a7",
      },
      classes: edge.kind,
    };
  });

  return elements.concat(edges);
}
