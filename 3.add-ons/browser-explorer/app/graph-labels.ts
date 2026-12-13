import type { Core, NodeSingular } from "cytoscape";
import { labelSize } from "./graph-presentation";
import { ringGap } from "./graph-light";

// Index obstacles by horizontal strip so a label only checks nearby geometry.
type Obstacle = { x: number; y: number; right: number; bottom: number; slope?: number };

export function placeLabels(cy: Core) {
  const rows = new Map<number, Obstacle[]>();
  const row = (y: number) => Math.max(-1024, Math.min(1024, Math.floor(y / 64)));
  function reserve(box: Obstacle) {
    for (let i = row(box.y); i <= row(box.bottom); i++) {
      if (!rows.has(i)) rows.set(i, []);
      rows.get(i)!.push(box);
    }
  }

  const nodes = cy.nodes(":visible").not(".focus-hidden").nodes();
  const zoom = cy.zoom();
  const viewport = cy.extent();
  const selected = (node: NodeSingular) => node.hasClass("selected");
  nodes.forEach(node => {
    const { x, y } = node.position();
    const radius = node.outerWidth() / 2 + (selected(node) ? ringGap / zoom : 0);
    reserve({ x: x - radius, y: y - radius, right: x + radius, bottom: y + radius });
  });
  cy.edges(":visible").not(".focus-hidden").forEach(edge => {
    let a = edge.source().position(), b = edge.target().position();
    if (a.y > b.y || (a.y === b.y && a.x > b.x)) [a, b] = [b, a];
    reserve({ x: a.x, y: a.y, right: b.x, bottom: b.y,
      slope: a.y === b.y ? 0 : (b.x - a.x) / (b.y - a.y) });
  });

  function score(box: Obstacle) {
    let cost = 0;
    for (let i = row(box.y); i <= row(box.bottom); i++) {
      for (const item of rows.get(i) ?? []) {
        if (item.bottom < box.y || item.y > box.bottom || i !== row(Math.max(item.y, box.y))) continue;
        // Clip each straight edge to the label's vertical extent before comparing x.
        const slope = item.slope ?? 0;
        const a = item.x + slope * Math.max(0, box.y - item.y);
        const b = item.right - slope * Math.max(0, item.bottom - box.bottom);
        if (Math.min(a, b) <= box.right && Math.max(a, b) >= box.x)
          cost += item.slope === undefined ? 100 : 1;
      }
    }
    return cost;
  }

  const ctx = document.createElement("canvas").getContext("2d")!;
  cy.batch(() => {
    nodes.sort((a, b) => Number(selected(b)) - Number(selected(a))).forEach(node => {
      const { x, y } = node.position();
      const base = node.hasClass("collection") ? labelSize.collection : labelSize.record;
      const size = selected(node) ? Math.max(base, 10 / zoom) : base;
      ctx.font = `${node.style("font-weight")} ${size}px ${node.style("font-family")}`;
      const w = ctx.measureText(node.data("shortLabel")).width / 2 + 2;
      const h = size / 2 + 2;
      const radius = node.height() / 2;
      const gap = Math.max(node.hasClass("collection") ? 14 : 10, selected(node) ? (ringGap + 3) / zoom : 0);
      const side = radius + gap + w, vertical = radius + gap + h;
      let best = Infinity;
      let chosen: Obstacle | undefined;
      for (const [dx, dy] of [[0, vertical], [0, -vertical], [side, 0], [-side, 0],
        [w, vertical], [-w, vertical], [w, -vertical], [-w, -vertical]]) {
        const box = { x: x + dx - w, y: y + dy - h, right: x + dx + w, bottom: y + dy + h };
        const clipped = box.x < viewport.x1 || box.right > viewport.x2 ||
          box.y < viewport.y1 || box.bottom > viewport.y2;
        const cost = score(box) + (clipped ? 500 : 0);
        if (cost < best) { best = cost; chosen = box; }
        if (!cost) break;
      }
      if (!chosen) return;
      reserve(chosen);
      // Cytoscape's bottom alignment starts at the node's lower edge.
      node.style({
        "font-size": size,
        "text-margin-x": chosen.x + w - x,
        "text-margin-y": chosen.y + 2 - y - radius,
        "text-background-opacity": best || selected(node) ? 0.82 : 0,
      });
    });
  });
}
