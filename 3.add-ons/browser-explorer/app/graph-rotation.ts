import type { Core } from "cytoscape";
import { loadPositions, savePositions } from "./graph-positions";

// Cytoscape handles pan and zoom. Rotate model coordinates around the same
// pinch origin so labels stay upright and hit testing follows the nodes.
export function bindGraphRotation(container: HTMLElement, cy: Core, stopDrag: () => void) {
  const listeners = new AbortController();
  const options = { passive: true, signal: listeners.signal };
  let gesture: AbortController | undefined;

  container.addEventListener("touchstart", (event) => {
    if (event.touches.length !== 2) return;
    const [first, second] = Array.from(event.touches);
    if (![first, second].every(touch => container.contains(touch.target as Node))) return;
    gesture?.abort();
    stopDrag();
    const bounds = container.getBoundingClientRect();
    const pan = cy.pan();
    const x = ((first.clientX + second.clientX) / 2 - bounds.left - pan.x) / cy.zoom();
    const y = ((first.clientY + second.clientY) / 2 - bounds.top - pan.y) / cy.zoom();
    const nodes = cy.nodes(":visible").filter(node => !node.hasClass("focus-hidden") && !node.locked()).nodes();
    const offsets = nodes.map(node => ({ x: node.position("x") - x, y: node.position("y") - y }));
    const start = Math.atan2(second.clientY - first.clientY, second.clientX - first.clientX);
    let rotated = false;

    const controller = new AbortController();
    gesture = controller;
    const active = { passive: true, signal: controller.signal };
    controller.signal.addEventListener("abort", () => {
      gesture = undefined;
      if (!rotated) return;
      const saved = loadPositions();
      nodes.forEach(node => { saved[node.id()] = node.position(); });
      savePositions(saved);
    });
    const finish = () => controller.abort();
    window.addEventListener("touchend", finish, active);
    window.addEventListener("touchcancel", finish, active);
    window.addEventListener("touchstart", e => {
      if (e.touches.length !== 2) finish();
    }, active);
    document.addEventListener("visibilitychange", finish, active);
    window.addEventListener("touchmove", e => {
      if (e.touches.length !== 2) return finish();
      const touches = Array.from(e.touches);
      const a = touches.find(t => t.identifier === first.identifier);
      const b = touches.find(t => t.identifier === second.identifier);
      if (!a || !b) return finish();
      const angle = Math.atan2(b.clientY - a.clientY, b.clientX - a.clientX) - start;
      const cos = Math.cos(angle), sin = Math.sin(angle);
      // Ignore small twists during a pinch, including across the ±π boundary.
      if (!rotated && cos > Math.cos(Math.PI / 36)) return;
      rotated = true;
      nodes.positions((_, i) => ({
        x: x + offsets[i].x * cos - offsets[i].y * sin,
        y: y + offsets[i].x * sin + offsets[i].y * cos,
      }));
    }, active);
  }, options);

  return {
    finish: () => gesture?.abort(),
    dispose() {
      gesture?.abort();
      listeners.abort();
    },
  };
}
