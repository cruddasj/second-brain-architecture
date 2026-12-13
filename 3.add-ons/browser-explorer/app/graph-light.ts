import type { Core } from "cytoscape";
import { lightNodeOutline } from "./graph-presentation";
import type { Point } from "./graph-types";

const waveDuration = 2000;
const ringGap = 5;

// A diamond's boundary is |x| + |y| = radius.
function boundaryScale(dx: number, dy: number, diamond: boolean) {
  return diamond ? Math.abs(dx) + Math.abs(dy) : Math.hypot(dx, dy);
}

// Draw behind Cytoscape so labels, hit targets and saved positions stay intact.
export function lightConnections(cy: Core, canvas: HTMLCanvasElement, id: string) {
  const context = canvas.getContext("2d");
  const source = cy.getElementById(id);
  if (!context || !source.length) return;
  const ctx = context;
  const light = document.documentElement.dataset.background === "Light";
  const accent = light ? "#ffffff" : getComputedStyle(canvas).getPropertyValue("--primary").trim();
  const fade = light ? "rgba(255, 255, 255, 0)" : "transparent";
  const pulseColour = light ? "#404040" : accent;
  const pulseFade = light ? "#40404000" : fade;
  const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
  const neighbours = source.neighborhood("node").not(source).nodes();
  const isDiamond = source.hasClass("theme");
  const edges = source.connectedEdges().filter(edge => !edge.isLoop()).edges();
  const endpoints = edges.map(edge => {
    const outgoing = edge.source().id() === id;
    return {
      edge,
      other: outgoing ? edge.target() : edge.source(),
      property: outgoing ? "source-distance-from-node" : "target-distance-from-node",
    };
  });

  // The ring gap is in screen pixels. Cytoscape measures from the node's
  // outer edge in graph units, including half the border width.
  function alignEdges() {
    const gap = ringGap / cy.zoom() - (source.outerWidth() - source.width()) / 2;
    const origin = source.position();
    cy.batch(() => {
      for (const { edge, other, property } of endpoints) {
        if (!isDiamond) {
          edge.style(property, gap);
          continue;
        }
        const dx = other.position("x") - origin.x;
        const dy = other.position("y") - origin.y;
        const scale = boundaryScale(dx, dy, isDiamond);
        edge.style(property, scale ? gap * Math.hypot(dx, dy) / scale : 0);
      }
    });
  }
  const movingNodes = neighbours.union(source);
  alignEdges();
  cy.on("zoom", alignEdges);
  if (isDiamond) movingNodes.on("position", alignEdges);

  const start = performance.now();
  let frame = 0;

  function glow({ x, y }: Point, radius: number, opacity: number, colour = accent, end = fade) {
    const gradient = ctx.createRadialGradient(x, y, 0, x, y, radius);
    gradient.addColorStop(0, colour);
    gradient.addColorStop(1, end);
    ctx.globalAlpha = opacity;
    ctx.fillStyle = gradient;
    ctx.fillRect(x - radius, y - radius, radius * 2, radius * 2);
  }

  function ring({ x, y }: Point, radius: number, opacity: number, colour = accent) {
    ctx.beginPath();
    ctx.arc(x, y, radius, 0, Math.PI * 2);
    ctx.strokeStyle = colour;
    ctx.lineWidth = 1.35;
    ctx.globalAlpha = opacity;
    ctx.stroke();
  }

  function diamond({ x, y }: Point, radius: number, selected: boolean) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(Math.PI / 4);
    const half = radius / Math.SQRT2;
    ctx.globalAlpha = selected ? 0.95 : 0.5;
    ctx.strokeStyle = light ? lightNodeOutline : accent;
    ctx.shadowColor = accent;
    ctx.shadowBlur = 10 * Math.min(window.devicePixelRatio, 2);
    ctx.lineWidth = selected ? 2 : 1;
    ctx.strokeRect(-half, -half, half * 2, half * 2);
    ctx.restore();
  }

  function draw(progress = 1) {
    const scale = Math.min(window.devicePixelRatio, 2);
    const width = Math.round(cy.width() * scale);
    const height = Math.round(cy.height() * scale);
    if (canvas.width !== width) canvas.width = width;
    if (canvas.height !== height) canvas.height = height;
    ctx.setTransform(scale, 0, 0, scale, 0, 0);
    ctx.clearRect(0, 0, cy.width(), cy.height());
    if (!source.visible() || source.hasClass("focus-hidden")) return;

    const origin = source.renderedPosition();
    const radius = source.renderedWidth() / 2;
    if (isDiamond) {
      diamond(origin, radius + ringGap, true);
    } else {
      glow(origin, radius * 2 + 42, 0.56);
      ring(origin, radius + ringGap, 0.95, light ? lightNodeOutline : accent);
      if (progress < 1) ring(origin, radius + ringGap + 1 + progress * 36, (light ? 0.95 : 0.45) * (1 - progress) ** 2);
    }

    const travel = progress / 0.76;
    neighbours.forEach((node) => {
      if (!node.visible() || node.hasClass("focus-hidden")) return;
      const end = node.renderedPosition();
      const size = node.renderedWidth() / 2;
      if (node.hasClass("theme")) diamond(end, size, false);
      else glow(end, size + 20, 0.32);
      if (travel >= 1) return;

      const vx = end.x - origin.x;
      const vy = end.y - origin.y;
      const scale = boundaryScale(vx, vy, isDiamond);
      if (scale <= radius + ringGap) return;
      const remaining = 1 - (radius + ringGap) / scale;
      const dx = vx * remaining;
      const dy = vy * remaining;
      const x = end.x - dx * (1 - travel);
      const y = end.y - dy * (1 - travel);
      const tail = Math.min(0.2, travel);
      const trail = ctx.createLinearGradient(x - dx * tail, y - dy * tail, x, y);
      trail.addColorStop(0, pulseFade);
      trail.addColorStop(1, pulseColour);
      ctx.globalAlpha = light ? 1 : 0.55;
      ctx.strokeStyle = trail;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(x - dx * tail, y - dy * tail);
      ctx.lineTo(x, y);
      ctx.stroke();
      glow({ x, y }, 9, light ? 0.35 : 0.5, pulseColour, pulseFade);
      ctx.globalAlpha = light ? 1 : 0.8;
      ctx.fillStyle = light ? pulseColour : "white";
      ctx.beginPath();
      ctx.arc(x, y, 1.8, 0, Math.PI * 2);
      ctx.fill();
    });
  }

  function pulse(now: number) {
    const wave = Math.max(0, now - start) / waveDuration;
    if (motion.matches || document.hidden) {
      frame = 0;
      draw();
      return;
    }
    draw(wave % 1);
    frame = requestAnimationFrame(pulse);
  }
  const redraw = () => { if (!frame) draw(); };
  const syncMotion = () => {
    cancelAnimationFrame(frame);
    pulse(performance.now());
  };
  cy.on("render", redraw);
  canvas.addEventListener("contextrestored", redraw);
  motion.addEventListener("change", syncMotion);
  document.addEventListener("visibilitychange", syncMotion);
  pulse(start);
  return () => {
    cancelAnimationFrame(frame);
    cy.off("render", redraw);
    cy.off("zoom", alignEdges);
    if (isDiamond) movingNodes.off("position", undefined, alignEdges);
    if (!cy.destroyed()) {
      cy.batch(() => {
        for (const { edge, property } of endpoints) edge.removeStyle(property);
      });
    }
    canvas.removeEventListener("contextrestored", redraw);
    motion.removeEventListener("change", syncMotion);
    document.removeEventListener("visibilitychange", syncMotion);
  };
}
