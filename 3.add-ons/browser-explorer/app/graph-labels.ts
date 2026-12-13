import type { Core } from "cytoscape";
import { labelSize } from "./graph-presentation";
import { ringGap } from "./graph-light";

export function bindLabelSpacing(cy: Core, selectedId: string | null) {
  const selected = selectedId ? cy.getElementById(selectedId) : null;
  let zoomedOut: boolean | undefined;

  function update() {
    const zoom = cy.zoom();
    // Only restyle the whole graph when crossing the zoom threshold.
    if (zoomedOut !== (zoom < 0.75)) {
      zoomedOut = zoom < 0.75;
      cy.nodes().toggleClass("zoomed-out", zoomedOut);
    }
    if (!selected?.length) return;
    const collection = selected.hasClass("collection");
    selected.style({
      "font-size": Math.max(collection ? labelSize.collection : labelSize.record, 10 / zoom),
      "text-margin-y": Math.max((collection ? 14 : 10) + (zoomedOut ? 4 : 0), (ringGap + 3) / zoom),
    });
  }

  update();
  cy.on("zoom", update);
  return () => {
    cy.off("zoom", update);
    if (!cy.destroyed()) selected?.removeStyle("font-size text-margin-y");
  };
}
