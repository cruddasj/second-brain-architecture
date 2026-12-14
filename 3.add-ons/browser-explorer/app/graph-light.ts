import type { Core } from "cytoscape";
import type { Point } from "./graph-types";

const waveDuration = 2000;
export const ringGap = 5;

// Bake a stable, high-resolution star field once per mount, outside the animation loop.
const tileSize = 640;

function starTile(near: boolean) {
  const tile = document.createElement("canvas");
  tile.width = tile.height = tileSize * 2;
  const ctx = tile.getContext("2d")!;
  ctx.scale(2, 2);
  let seed = 42;
  const random = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  for (let i = 0; i < 760; i++) {
    const x = random() * tileSize, y = random() * tileSize;
    const strength = random() ** 3;
    if ((strength > 0.4) !== near) continue;
    ctx.globalAlpha = 0.15 + strength * 0.55;
    ctx.shadowBlur = strength > 0.85 ? 5 : 0;
    ctx.shadowColor = "black";
    ctx.beginPath();
    ctx.arc(x, y, 0.48 + strength * 0.7, 0, 2 * Math.PI);
    ctx.fill();
  }
  return `url(${tile.toDataURL()})`;
}

function starLayer(element: HTMLElement, depth: number, near: boolean) {
  const style = element.style;
  style.maskImage = starTile(near);
  let size = tileSize, x = 0, y = 0;
  let paintedSize = size, paintedX = x, paintedY = y;

  function move(dx: number, dy: number, ratio: number) {
    // Preserve the pinch or wheel anchor, even across several events in one frame.
    const scale = ratio ** depth;
    const travel = ratio === 1 ? depth : (scale - 1) / (ratio - 1);
    x = x * scale + dx * travel;
    y = y * scale + dy * travel;
    size *= scale;
  }

  function paint() {
    const scale = size / paintedSize;
    const tx = x - paintedX * scale, ty = y - paintedY * scale;
    // Transform the cached layer while its extra border still covers the stage.
    // Beyond that, centre it again with the same part of the tile in view.
    if (Math.abs(tx) > 48 || Math.abs(ty) > 48 || scale < 0.9 || scale > 1.2) {
      x %= size;
      y %= size;
      paintedX = x;
      paintedY = y;
      paintedSize = size;
      style.maskPosition = `calc(50% + ${x}px) calc(50% + ${y}px)`;
      style.maskSize = `${size}px`;
      style.transform = "";
    } else {
      style.transform = `translate3d(${tx}px, ${ty}px, 0) scale(${scale})`;
    }
  }

  return { move, paint };
}

export function bindStarField(cy: Core, stage: HTMLElement) {
  const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
  const [far, near] = stage.querySelectorAll<HTMLElement>(".graph-stars");
  const layers = [starLayer(far, 0.18, false), starLayer(near, 0.46, true)];
  let pan = { ...cy.pan() };
  let zoom = cy.zoom();
  let dirty = false;

  function update() {
    const next = cy.pan();
    const nextZoom = cy.zoom();
    const ratio = nextZoom / zoom;
    if (!motion.matches) {
      const dx = next.x - pan.x + (cy.width() / 2 - pan.x) * (ratio - 1);
      const dy = next.y - pan.y + (cy.height() / 2 - pan.y) * (ratio - 1);
      for (const layer of layers) layer.move(dx, dy, ratio);
      dirty = true;
    }
    pan = { ...next };
    zoom = nextZoom;
  }

  function paint() {
    if (!dirty) return;
    dirty = false;
    for (const layer of layers) layer.paint();
  }

  cy.on("viewport", update);
  cy.on("render", paint);
  return () => {
    cy.off("viewport", update);
    cy.off("render", paint);
    far.removeAttribute("style");
    near.removeAttribute("style");
  };
}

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
  const pulseColour = light ? "#909090" : accent;
  const pulseFade = light ? "#90909000" : fade;
  const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
  const neighbours = source.neighborhood("node").not(source).nodes();
  const isDiamond = source.hasClass("theme");
  const edges = source.connectedEdges().filter(edge => !edge.isLoop()).edges();
  const outgoing = edges.filter(edge => edge.source().id() === id);
  const incoming = edges.not(outgoing);
  const endpoints = isDiamond ? edges.map(edge => {
    const fromSource = edge.source().id() === id;
    return {
      edge,
      other: fromSource ? edge.target() : edge.source(),
      property: fromSource ? "source-distance-from-node" : "target-distance-from-node",
    };
  }) : [];

  // The ring gap is in screen pixels. Cytoscape measures from the node's
  // outer edge in graph units, including half the border width.
  let alignedZoom = cy.zoom();
  let settleTimer = 0;
  function alignEdges() {
    alignedZoom = cy.zoom();
    window.clearTimeout(settleTimer);
    const gap = ringGap / cy.zoom() - (source.outerWidth() - source.width()) / 2;
    cy.batch(() => {
      if (!isDiamond) {
        outgoing.style("source-distance-from-node", gap);
        incoming.style("target-distance-from-node", gap);
        return;
      }
      const origin = source.position();
      for (const { edge, other, property } of endpoints) {
        const dx = other.position("x") - origin.x;
        const dy = other.position("y") - origin.y;
        const scale = boundaryScale(dx, dy, true);
        edge.style(property, scale ? gap * Math.hypot(dx, dy) / scale : 0);
      }
    });
  }
  // A rotation moves many neighbours together. Align once after the batch.
  let pending = false;
  function scheduleAlignment() {
    if (pending) return;
    pending = true;
    queueMicrotask(() => {
      if (pending && !cy.destroyed()) alignEdges();
      pending = false;
    });
  }
  // A small zoom changes the five-pixel gap by a fraction of a pixel.
  // Keep it within half the ring stroke, then restore exact spacing at rest.
  function zoomEdges() {
    window.clearTimeout(settleTimer);
    if (Math.abs(cy.zoom() / alignedZoom - 1) * ringGap >= 0.5) {
      scheduleAlignment();
    } else if (cy.zoom() !== alignedZoom) {
      settleTimer = window.setTimeout(alignEdges, 80);
    }
  }
  const movingNodes = neighbours.union(source);
  alignEdges();
  cy.on("zoom", zoomEdges);
  if (isDiamond) movingNodes.on("position", scheduleAlignment);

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
    ctx.strokeStyle = light ? pulseColour : accent;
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
      glow(origin, radius * 2 + 80, 0.36);
      ring(origin, radius + ringGap, 0.95, light ? pulseColour : accent);
      if (progress < 1) ring(origin, radius + ringGap + 1 + progress * 36, (light ? 0.48 : 0.45) * (1 - progress) ** 2);
    }

    const right = cy.width(), bottom = cy.height();
    const travel = progress / 0.76;
    neighbours.forEach((node) => {
      if (!node.visible() || node.hasClass("focus-hidden")) return;
      const end = node.renderedPosition();
      const size = node.renderedWidth() / 2;
      const margin = size + 32;
      if (end.x >= -margin && end.x <= right + margin && end.y >= -margin && end.y <= bottom + margin) {
        if (node.hasClass("theme")) diamond(end, size, false);
        else glow(end, size + 20, 0.32);
      }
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
      // A pulse can cross the viewport even when both nodes are off screen.
      const tx = x - dx * tail, ty = y - dy * tail;
      if (Math.max(tx, x) < -9 || Math.min(tx, x) > right + 9 ||
          Math.max(ty, y) < -9 || Math.min(ty, y) > bottom + 9) return;
      const trail = ctx.createLinearGradient(tx, ty, x, y);
      trail.addColorStop(0, pulseFade);
      trail.addColorStop(1, pulseColour);
      ctx.globalAlpha = light ? 1 : 0.55;
      ctx.strokeStyle = trail;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(tx, ty);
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
    pending = false;
    window.clearTimeout(settleTimer);
    cy.off("zoom", zoomEdges);
    if (isDiamond) movingNodes.off("position", undefined, scheduleAlignment);
    if (!cy.destroyed()) {
      cy.batch(() => {
        outgoing.removeStyle("source-distance-from-node");
        incoming.removeStyle("target-distance-from-node");
      });
    }
    canvas.removeEventListener("contextrestored", redraw);
    motion.removeEventListener("change", syncMotion);
    document.removeEventListener("visibilitychange", syncMotion);
  };
}
