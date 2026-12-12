import type { Core } from "cytoscape";
import type { Point } from "./graph-types";

const waveDuration = 1500;
const waveCount = 2;

// Draw behind Cytoscape so labels, hit targets and saved positions stay intact.
export function lightConnections(cy: Core, canvas: HTMLCanvasElement, id: string) {
  const context = canvas.getContext("2d");
  const source = cy.getElementById(id);
  if (!context || !source.length) return;
  const ctx = context;
  const accent = getComputedStyle(canvas).getPropertyValue("--primary").trim();
  const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
  const neighbours = source.neighborhood("node").not(source).nodes();
  const start = performance.now();
  let frame = 0;

  function glow({ x, y }: Point, radius: number, opacity: number) {
    const gradient = ctx.createRadialGradient(x, y, 0, x, y, radius);
    gradient.addColorStop(0, accent);
    gradient.addColorStop(1, "transparent");
    ctx.globalAlpha = opacity;
    ctx.fillStyle = gradient;
    ctx.fillRect(x - radius, y - radius, radius * 2, radius * 2);
  }

  function ring({ x, y }: Point, radius: number, opacity: number) {
    ctx.beginPath();
    ctx.arc(x, y, radius, 0, Math.PI * 2);
    ctx.strokeStyle = accent;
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
    ctx.strokeStyle = accent;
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
    if (source.hasClass("theme")) {
      diamond(origin, radius + 5, true);
    } else {
      glow(origin, radius * 2 + 42, 0.56);
      ring(origin, radius + 5, 0.95);
      if (progress < 1) ring(origin, radius + 6 + progress * 36, 0.45 * (1 - progress) ** 2);
    }

    const travel = progress / 0.76;
    neighbours.forEach((node) => {
      if (!node.visible() || node.hasClass("focus-hidden")) return;
      const end = node.renderedPosition();
      const size = node.renderedWidth() / 2;
      if (node.hasClass("theme")) diamond(end, size, false);
      else glow(end, size + 20, 0.32);
      if (travel >= 1) return;

      const dx = end.x - origin.x;
      const dy = end.y - origin.y;
      const x = origin.x + dx * travel;
      const y = origin.y + dy * travel;
      const tail = Math.min(0.2, travel);
      const trail = ctx.createLinearGradient(x - dx * tail, y - dy * tail, x, y);
      trail.addColorStop(0, "transparent");
      trail.addColorStop(1, accent);
      ctx.globalAlpha = 0.55;
      ctx.strokeStyle = trail;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(x - dx * tail, y - dy * tail);
      ctx.lineTo(x, y);
      ctx.stroke();
      glow({ x, y }, 9, 0.5);
      ctx.globalAlpha = 0.8;
      ctx.fillStyle = "white";
      ctx.beginPath();
      ctx.arc(x, y, 1.8, 0, Math.PI * 2);
      ctx.fill();
    });
  }

  function pulse(now: number) {
    const wave = Math.max(0, now - start) / waveDuration;
    if (wave >= waveCount || motion.matches || document.hidden) {
      frame = 0;
      draw();
      return;
    }
    draw(wave % 1);
    frame = requestAnimationFrame(pulse);
  }
  const redraw = () => { if (!frame) draw(); };
  const settle = () => {
    cancelAnimationFrame(frame);
    frame = 0;
    draw();
  };
  cy.on("render", redraw);
  canvas.addEventListener("contextrestored", redraw);
  motion.addEventListener("change", settle);
  document.addEventListener("visibilitychange", settle);
  pulse(start);
  return () => {
    cancelAnimationFrame(frame);
    cy.off("render", redraw);
    canvas.removeEventListener("contextrestored", redraw);
    motion.removeEventListener("change", settle);
    document.removeEventListener("visibilitychange", settle);
  };
}
