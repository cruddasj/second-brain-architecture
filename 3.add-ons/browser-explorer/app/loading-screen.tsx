"use client";

import { createContext, useEffect, useRef, useState, type ReactNode } from "react";
import { starTile } from "./graph-light";

export const NavigationPending = createContext<(pending: boolean) => void>(() => {});

// Keep the overlay outside the route so it can fade out over the new page.
export default function LoadingScreen({ loading, children }: { loading: boolean; children: ReactNode }) {
  const [navigating, setNavigating] = useState(false);
  const pending = loading || navigating;
  const overlay = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const screen = overlay.current!;
    if (!pending) {
      screen.hidePopover?.();
      screen.removeAttribute("data-visible");
      return;
    }
    const timer = window.setTimeout(() => {
      const [far, near] = screen.querySelectorAll<HTMLElement>(".graph-stars");
      far.style.maskImage ||= starTile(false);
      near.style.maskImage ||= starTile(true);
      // The top layer also covers a modal node information dialog.
      if (screen.showPopover) screen.showPopover();
      else screen.setAttribute("data-visible", "");
    }, 2000);
    return () => window.clearTimeout(timer);
  }, [pending]);

  return <NavigationPending.Provider value={setNavigating}>
    {children}
    <div ref={overlay} popover="manual" className="loading-screen graph-stage" role="status">
      <span className="sr-only">Loading…</span>
      <div className="graph-stars" aria-hidden="true" />
      <div className="graph-stars" aria-hidden="true" />
    </div>
  </NavigationPending.Provider>;
}
