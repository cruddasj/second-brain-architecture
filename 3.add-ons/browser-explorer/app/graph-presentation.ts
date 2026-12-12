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
const unthemedColour = "#f4f1ef";

// Transparent lighting sits above the theme fills (including split pies).
// The outer half of each texture leaves room for spill light and the orbit.
function texture(body: string) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256" viewBox="-100 -100 200 200">${body}</svg>`;
  return "data:image/svg+xml;base64," + btoa(svg);
}

const sphere = `
  <radialGradient id="light" cx=".5" cy=".5" r=".5" fx=".28" fy=".2">
    <stop stop-color="white" stop-opacity=".96"/>
    <stop offset=".18" stop-color="white" stop-opacity=".45"/>
    <stop offset=".52" stop-color="white" stop-opacity="0"/>
    <stop offset=".85" stop-color="#071139" stop-opacity=".65"/>
    <stop offset=".96" stop-color="#6885cd" stop-opacity=".4"/>
    <stop offset="1" stop-color="white" stop-opacity=".85"/>
  </radialGradient>
  <circle r="50" fill="url(#light)"/>`;
const recordLight = texture(sphere);
const collectionLight = texture(`
  <radialGradient id="halo">
    <stop offset=".5" stop-color="#b6daff" stop-opacity=".32"/>
    <stop offset=".72" stop-color="#85aaff" stop-opacity=".09"/>
    <stop offset="1" stop-color="#85aaff" stop-opacity="0"/>
  </radialGradient>
  <circle r="100" fill="url(#halo)"/>
  <g transform="rotate(-24)" fill="none" stroke="#cde0ff">
    <path d="M-78 0 A78 18 0 0 1 78 0" stroke-width="2" opacity=".7"/>
  </g>
  ${sphere}
  <g transform="rotate(-24)">
    <path d="M-78 0 A78 18 0 0 0 78 0" fill="none" stroke="#eef6ff" stroke-width="3"/>
    <circle cx="69" cy="8" r="4" fill="white"/>
  </g>`);
const crystalLight = texture(`
  <path fill="white" opacity=".62" d="M0 -50 L-50 0 -12 -10Z"/>
  <path fill="white" opacity=".2" d="M0 -50 L50 0 -12 -10Z"/>
  <path fill="#071139" opacity=".48" d="M0 50 L50 0 -12 -10Z"/>
  <path fill="none" stroke="white" stroke-opacity=".6" stroke-width="2" d="M0 -50 L-12 -10 0 50 M-50 0 L-12 -10 50 0"/>
`);

// Return fresh styles for each renderer, preserving the selector cascade.
export function graphStyles(accent = "#d0bcff", canvas = "#0b0b21"): StylesheetJson {
  return [
    {
      selector: "node",
      style: {
        width: 28,
        height: 28,
        shape: "ellipse",
        "background-color": unthemedColour,
        "background-image": recordLight,
        "background-image-containment": "over",
        "background-clip": "none",
        "background-width": "200%",
        "background-height": "200%",
        "border-color": "#ffffff",
        "border-opacity": 0.46,
        "border-width": 1,
        label: "data(shortLabel)",
        color: "#eeeefb",
        "font-family": 'Roboto, "Segoe UI", Arial, sans-serif',
        "font-size": 13,
        "font-weight": 400,
        "text-valign": "bottom",
        "text-margin-y": 10,
        "text-outline-color": canvas,
        "text-outline-width": 2,
        "text-wrap": "none",
        "overlay-opacity": 0,
      },
    },
    {
      selector: "node.collection",
      style: {
        width: 58,
        height: 58,
        "background-image": collectionLight,
        "bounds-expansion": 30,
        "font-size": 15,
        "font-weight": 700,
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
        "background-image": crystalLight,
        "font-weight": 700,
      },
    },
    {
      selector: "node.themed",
      style: { "background-color": "data(themeColour)" },
    },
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
        opacity: 0.52,
      },
    },
    {
      selector: "edge.reference",
      style: { width: 1.3, opacity: 0.64, "line-style": "dashed" },
    },
    { selector: "edge.dimmed", style: { opacity: 0.14 } },
    { selector: "node.dimmed", style: { opacity: 0.58 } },
    {
      selector: "edge.connected",
      style: { "line-color": accent, opacity: 0.9, width: 2.2 },
    },
    {
      selector: ".selected, .keyboard-focus",
      style: {
        "border-color": accent,
        "border-opacity": 0.9,
        "border-width": 2,
        "underlay-color": accent,
        "underlay-opacity": 0.18,
        "underlay-padding": 7,
        "underlay-shape": "ellipse",
        "font-weight": 700,
        "z-index": 2,
        opacity: 1,
      },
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
    const pieSize = colours.length ? 100 / colours.length : 0;
    return {
      group: "nodes",
      data: {
        ...node,
        shortLabel:
          node.title.length > 24 ? `${node.title.slice(0, 22)}…` : node.title,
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
