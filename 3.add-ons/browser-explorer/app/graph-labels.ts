import type { Core } from "cytoscape";
import { labelSize } from "./graph-presentation";
import { ringGap } from "./graph-light";

export function bindLabelSpacing(cy: Core, selectedId: string | null) {
  const selected = selectedId ? cy.getElementById(selectedId) : null;
  let zoomedOut: boolean | undefined;
  let lastSize = 0, lastMargin = 0;

  function update() {
    const zoom = cy.zoom();
    // Only restyle the whole graph when crossing the zoom threshold.
    if (zoomedOut !== (zoom < 0.75)) {
      zoomedOut = zoom < 0.75;
      cy.nodes().filter(node => node.hasClass("zoomed-out") !== zoomedOut)
        .toggleClass("zoomed-out", zoomedOut);
    }
    if (!selected?.length) return;
    const collection = selected.hasClass("collection");
    const size = Math.max(collection ? labelSize.collection : labelSize.record, 10 / zoom);
    const margin = Math.max((collection ? 14 : 10) + (zoomedOut ? 4 : 0), (ringGap + 3) / zoom);
    if (size === lastSize && margin === lastMargin) return;
    selected.style({ "font-size": size, "text-margin-y": margin });
    lastSize = size;
    lastMargin = margin;
  }

  update();
  cy.on("zoom", update);
  return () => {
    cy.off("zoom", update);
    if (!cy.destroyed()) selected?.removeStyle("font-size text-margin-y");
  };
}
