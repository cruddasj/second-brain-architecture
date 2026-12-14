"use client";

import cytoscape, { type Core, type Layouts, type NodeCollection, type NodeSingular, type SingularElementArgument } from "cytoscape";
import { useCallback, useEffect, useRef } from "react";
import { createDragPhysics } from "./drag-physics";
import { bindLabelSpacing } from "./graph-labels";
import { lightConnections, mountStarField } from "./graph-light";
import { bindGraphRotation } from "./graph-rotation";
import type { GraphData, Point } from "./graph-types";
import { graphElements, graphStyles } from "./graph-presentation";
import { loadPositions, savePositions } from "./graph-positions";

const minZoom = 0.025;
const maxZoom = 1.6;
const fitPadding = 72;

// Cytoscape emits style events even when a class or display value is unchanged.
function setClass(element: SingularElementArgument, name: string, enabled: boolean) {
  if (element.hasClass(name) !== enabled) element.toggleClass(name, enabled);
}

function setVisibility(node: SingularElementArgument, visible: boolean, interactive: boolean) {
  const display = visible ? "element" : "none";
  if (node.style("display") !== display) node.style("display", display);
  const hidden = !interactive;
  if (node.hasClass("focus-hidden") !== hidden) node.toggleClass("focus-hidden", hidden);
}

function fitNodes(cy: Core, nodes: NodeCollection) {
  const width = cy.width();
  const height = cy.height();
  const stage = cy.container()?.parentElement;
  const tools = stage?.querySelector<HTMLElement>(".graph-actions");
  const legend = stage?.querySelector<HTMLElement>(".graph-legend");
  if (!tools || !legend || !width || !height) return cy.fit(nodes, fitPadding);

  // Reserve the actual toolbar and legend heights, including wrapped themes.
  // Cap the insets so a short landscape screen still has room for the graph.
  const top = Math.min(height * 0.36, tools.offsetTop + tools.offsetHeight + 12);
  const bottom = Math.min(height * 0.3, height - legend.offsetTop + 12);
  const side = width < height ? 20 : fitPadding;
  const box = nodes.boundingBox();
  const zoom = Math.max(
    minZoom,
    Math.min(maxZoom, (width - side * 2) / box.w, (height - top - bottom) / box.h),
  );
  cy.viewport({
    zoom,
    pan: {
      x: (width - (box.x1 + box.x2) * zoom) / 2,
      y: (height + top - bottom - (box.y1 + box.y2) * zoom) / 2,
    },
  });
}

type GraphRendererOptions = {
  graph: GraphData;
  themeColours: Map<string, string>;
  visibleIds: Set<string>;
  interactiveIds: Set<string>;
  selectedId: string | null;
  selectionVersion: number;
  neighbours: Set<string>;
  keyboardFocusId: string | null;
  selectNode: (id: string | null) => void;
};

// Own the Cytoscape instance, its effects, and saved layout for one graph mount.
export function useGraphRenderer({
  graph,
  themeColours,
  visibleIds,
  interactiveIds,
  selectedId,
  selectionVersion,
  neighbours,
  keyboardFocusId,
  selectNode,
}: GraphRendererOptions) {
  const containerRef = useRef<HTMLDivElement>(null);
  const lightRef = useRef<HTMLCanvasElement>(null);
  const hoveredIdRef = useRef<string | null>(null);
  const cyRef = useRef<Core | null>(null);
  const stopDragRef = useRef<() => void>(() => {});
  const layoutsRef = useRef(new Set<Layouts>());
  const hasInitialFitRef = useRef(false);

  const arrangeGraph = useCallback(() => {
    const cy = cyRef.current;
    if (!cy) return;
    stopDragRef.current();
    const visibleNodes = cy.nodes(":visible");
    if (!visibleNodes.length) return;
    const visibleElements = visibleNodes.union(cy.edges(":visible"));
    const layout = visibleElements.layout({
      name: "cose",
      nodeDimensionsIncludeLabels: true,
      nodeRepulsion: 24000,
      idealEdgeLength: 240,
      nodeOverlap: 80,
      componentSpacing: 100,
      gravity: 0.08,
      padding: fitPadding,
      animate: !window.matchMedia("(prefers-reduced-motion: reduce)").matches,
      animationDuration: 650,
      fit: true,
      randomize: true,
    });
    const layouts = layoutsRef.current;
    layouts.add(layout);
    layout.one("layoutstop", () => {
      layouts.delete(layout);
      if (cyRef.current !== cy) return;
      const saved = loadPositions();
      visibleNodes.forEach((node) => {
        saved[node.id()] = node.position();
      });
      savePositions(saved);
      fitNodes(cy, visibleNodes);
    });
    layout.run();
  }, []);

  useEffect(() => {
    if (!containerRef.current) return;
    const stage = containerRef.current.parentElement;
    const palette = getComputedStyle(containerRef.current);
    const cy = cytoscape({
      container: containerRef.current,
      elements: [],
      layout: { name: "preset" },
      minZoom,
      maxZoom,
      panningEnabled: true,
      userPanningEnabled: true,
      zoomingEnabled: true,
      userZoomingEnabled: true,
      boxSelectionEnabled: false,
      style: graphStyles(
        palette.getPropertyValue("--primary").trim(),
        document.documentElement.dataset.background === "Light",
        palette.fontFamily,
      ),
    });
    const disposeStars = stage && mountStarField(cy, stage);
    cy.on("tap", "node", (event) => selectNode(event.target.id()));
    cy.on("tap", (event) => {
      if (event.target === cy) selectNode(null);
    });
    cy.on("mouseover", "node", (event) => {
      hoveredIdRef.current = event.target.id();
      containerRef.current?.classList.add("node-hover");
    });
    cy.on("mouseout", "node", () => {
      hoveredIdRef.current = null;
      containerRef.current?.classList.remove("node-hover");
    });
    let simulation: ReturnType<typeof createDragPhysics> | null = null;
    let draggedId: string | null = null;
    let frame = 0,
      previousTime = 0,
      accumulator = 0,
      releasedSteps = 0;
    let released = false;
    const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
    const saveSimulation = () => {
      if (!simulation) return;
      const positions = loadPositions();
      simulation.bodies.forEach((body) => {
        positions[body.id] = { x: body.x, y: body.y };
      });
      savePositions(positions);
    };
    const stopDrag = () => {
      cancelAnimationFrame(frame);
      saveSimulation();
      simulation = null;
      draggedId = null;
      frame = 0;
    };
    const rotation = bindGraphRotation(containerRef.current, cy, stopDrag);
    stopDragRef.current = () => { rotation.finish(); stopDrag(); };
    const tick = (now: number) => {
      if (!simulation || !draggedId) return;
      const pinned = cy.getElementById(draggedId);
      if (!pinned.length) {
        stopDrag();
        return;
      }
      simulation.pin(pinned.position("x"), pinned.position("y"));
      accumulator += Math.min(50, now - previousTime);
      previousTime = now;
      let speed = Infinity;
      while (accumulator >= 1000 / 60) {
        speed = simulation.step();
        accumulator -= 1000 / 60;
        if (released) releasedSteps++;
      }
      cy.batch(() =>
        simulation?.bodies.forEach((body) => {
          if (body.id === draggedId || body.fixed) return;
          const node = cy.getElementById(body.id);
          const current = node.position();
          if (current.x !== body.x || current.y !== body.y)
            node.position({ x: body.x, y: body.y });
        }),
      );
      if (
        released &&
        ((releasedSteps >= 12 && speed < 0.08) || releasedSteps >= 90)
      ) {
        stopDrag();
        return;
      }
      frame = requestAnimationFrame(tick);
    };
    cy.on("grab", "node", (event) => {
      stopDrag();
      if (motion.matches) return;
      const nodes = cy
        .nodes(":visible")
        .filter((node) => !node.hasClass("focus-hidden"))
        .nodes();
      simulation = createDragPhysics(
        nodes.map((node) => ({
          id: node.id(),
          x: node.position("x"),
          y: node.position("y"),
          radius: Math.max(node.width(), node.height()) / 2,
          fixed: node.locked(),
        })),
        cy
          .edges(":visible")
          .map((edge) => ({
            source: edge.source().id(),
            target: edge.target().id(),
          })),
        event.target.id(),
      );
      draggedId = event.target.id();
      released = false;
      releasedSteps = 0;
      accumulator = 0;
    });
    cy.on("drag", "node", () => {
      if (!simulation || frame) return;
      previousTime = performance.now();
      frame = requestAnimationFrame(tick);
    });
    cy.on("free", "node", (event) => {
      const positions = loadPositions();
      positions[event.target.id()] = event.target.position();
      savePositions(positions);
      if (simulation) {
        simulation.pin(event.target.position("x"), event.target.position("y"));
        released = true;
        saveSimulation();
        if (!frame) stopDrag();
      }
    });
    // Mobile browsers can discard canvas textures while backgrounded. Recreate
    // the renderer, rather than redrawing from potentially empty texture caches.
    const container = containerRef.current;
    let restoreFrame = 0;
    let needsRestore = document.hidden;
    const restoreRenderer = () => {
      if (document.hidden || !needsRestore || restoreFrame) return;
      restoreFrame = requestAnimationFrame(() => {
        restoreFrame = 0;
        if (document.hidden || cy.destroyed()) return;
        needsRestore = false;
        stopDrag();
        const zoom = cy.zoom(),
          pan = { ...cy.pan() };
        cy.mount(container);
        cy.viewport({ zoom, pan });
        cy.resize();
        cy.forceRender();
      });
    };
    const background = () => {
      rotation.finish();
      needsRestore = true;
      cancelAnimationFrame(restoreFrame);
      restoreFrame = 0;
      stopDrag();
    };
    const visibilityChanged = () => {
      if (document.hidden) background();
      else restoreRenderer();
    };
    const pageShown = (event: PageTransitionEvent) => {
      if (event.persisted) needsRestore = true;
      restoreRenderer();
    };
    const contextRestored = () => {
      needsRestore = true;
      restoreRenderer();
    };
    // Canvas labels can cache fallback glyphs while a bundled font is loading.
    const labelFont = `400 13px ${palette.fontFamily}`;
    if (!document.fonts.check(labelFont)) {
      document.fonts.load(labelFont).then(() => {
        if (!cy.destroyed()) contextRestored();
      }).catch(() => { /* Keep the system fallback. */ });
    }
    document.addEventListener("visibilitychange", visibilityChanged);
    window.addEventListener("pagehide", background);
    window.addEventListener("pageshow", pageShown);
    container.addEventListener("contextrestored", contextRestored, true);
    const suspend = () => {
      if (document.hidden || motion.matches) stopDrag();
    };
    document.addEventListener("visibilitychange", suspend);
    motion.addEventListener("change", suspend);
    const resizeObserver = new ResizeObserver(() => cy.resize());
    resizeObserver.observe(containerRef.current);
    const layouts = layoutsRef.current;
    cyRef.current = cy;
    return () => {
      cancelAnimationFrame(restoreFrame);
      document.removeEventListener("visibilitychange", visibilityChanged);
      window.removeEventListener("pagehide", background);
      window.removeEventListener("pageshow", pageShown);
      container.removeEventListener("contextrestored", contextRestored, true);
      stopDrag();
      rotation.dispose();
      stopDragRef.current = () => {};
      document.removeEventListener("visibilitychange", suspend);
      motion.removeEventListener("change", suspend);
      resizeObserver.disconnect();
      cyRef.current = null;
      disposeStars?.();
      if (layouts.size) {
        // CoSE writes final positions on its queued frame even after stop().
        for (const layout of layouts) layout.stop();
        requestAnimationFrame(() => cy.destroy());
      } else {
        cy.destroy();
      }
    };
  }, [selectNode]);

  useEffect(() => {
    const cy = cyRef.current;
    if (!cy) return;
    stopDragRef.current();
    const existing = Object.fromEntries(
      cy.nodes().map((node) => [node.id(), node.position()]),
    );
    const saved = loadPositions();
    const hasSavedPositions = Object.keys(saved).length > 0;
    const elements = graphElements(graph, themeColours, existing, saved);
    cy.resize();
    cy.elements().remove();
    cy.add(elements);
    cy.layout({ name: "preset", fit: false }).run();
    if (!hasInitialFitRef.current && cy.nodes().length) {
      hasInitialFitRef.current = true;
      if (hasSavedPositions) fitNodes(cy, cy.nodes(":visible"));
      else arrangeGraph();
    }
  }, [arrangeGraph, graph, themeColours]);

  useEffect(() => {
    const cy = cyRef.current;
    if (!cy) return;
    stopDragRef.current();
    const highlight = !!selectedId && interactiveIds.has(selectedId);
    cy.batch(() => {
      if (!interactiveIds.has(hoveredIdRef.current ?? "")) {
        hoveredIdRef.current = null;
        containerRef.current?.classList.remove("node-hover");
      }
      cy.nodes().forEach((node) => {
        const id = node.id();
        setVisibility(node, visibleIds.has(id), interactiveIds.has(id));
        setClass(node, "dimmed", highlight && !neighbours.has(id) && id !== selectedId);
        setClass(node, "selected", id === selectedId);
        setClass(node, "keyboard-focus", id === keyboardFocusId);
      });
      cy.edges().forEach((edge) => {
        const source = edge.source().id(), target = edge.target().id();
        setVisibility(edge,
          visibleIds.has(source) && visibleIds.has(target),
          interactiveIds.has(source) && interactiveIds.has(target),
        );
        setClass(edge, "dimmed", highlight);
        setClass(edge, "connected",
          source === selectedId || target === selectedId ||
          source === keyboardFocusId || target === keyboardFocusId,
        );
      });
    });
  }, [graph, themeColours, interactiveIds, keyboardFocusId, neighbours, selectedId, visibleIds]);

  useEffect(() => {
    const cy = cyRef.current;
    if (cy) return bindLabelSpacing(cy, selectedId);
  }, [graph, themeColours, selectedId]);

  useEffect(() => {
    const cy = cyRef.current;
    if (cy && lightRef.current && selectedId)
      return lightConnections(cy, lightRef.current, selectedId);
  }, [graph, selectedId, selectionVersion]);

  const persistPosition = useCallback((id: string, point: Point) => {
    stopDragRef.current();
    const node = cyRef.current?.getElementById(id);
    if (!node?.length) return;
    const bounded = {
      x: Math.max(35, Math.min(965, point.x)),
      y: Math.max(35, Math.min(685, point.y)),
    };
    node.position(bounded);
    const saved = loadPositions();
    saved[id] = bounded;
    savePositions(saved);
  }, []);

  function zoomBy(delta: number) {
    const cy = cyRef.current;
    if (!cy) return;
    cy.zoom({
      level: Math.max(minZoom, Math.min(maxZoom, cy.zoom() * Math.exp(delta))),
      renderedPosition: { x: cy.width() / 2, y: cy.height() / 2 },
    });
  }
  function fitGraph() {
    const cy = cyRef.current;
    if (cy?.nodes(":visible").length) fitNodes(cy, cy.nodes(":visible"));
  }
  function keyboardMove(node: NodeSingular, key: string, large: boolean) {
    const delta = large ? 20 : 5;
    const point = node.position();
    persistPosition(node.id(), {
      x:
        point.x +
        (key === "ArrowLeft" ? -delta : key === "ArrowRight" ? delta : 0),
      y:
        point.y +
        (key === "ArrowUp" ? -delta : key === "ArrowDown" ? delta : 0),
    });
  }

  return { containerRef, lightRef, cyRef, arrangeGraph, zoomBy, fitGraph, keyboardMove };
}
