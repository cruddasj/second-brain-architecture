"use client";

import { appPath } from "../offline/paths.mjs";
import { usePathname } from "next/navigation";
import { type ReactNode, useLayoutEffect, useState } from "react";

import { savedPalette } from "./palette";

export default function ApplicationShell({ children }: { children: ReactNode }) {
  useLayoutEffect(() => {
    document.documentElement.dataset.palette = savedPalette();
  }, []);
  const pathname = usePathname().replace(/\/$/, "") || "/";
  const [navigationOpen, setNavigationOpen] = useState(false);
  const destinations = [
    { href: "/", label: "Knowledge graph", icon: "fa-diagram-project", short: "Graph", active: pathname === "/" },
    { href: "/markdown", label: "Markdown reader", icon: "fa-book-open", short: "Reader", active: pathname === "/markdown" || pathname === "/record" },
    { href: "/connection", label: "Repository sync", icon: "fa-cloud-arrow-down", short: "Connection", active: pathname === "/connection" },
  ];
  return <main className={`brain-shell ${navigationOpen ? "navigation-expanded" : "navigation-collapsed"}`}>
    <aside className="navigation-panel" aria-label="Application navigation">
      <div className="navigation-header">
        <button className="panel-toggle navigation-toggle" type="button" onClick={() => setNavigationOpen((open) => !open)} aria-label={navigationOpen ? "Collapse navigation panel" : "Expand navigation panel"} aria-expanded={navigationOpen}>
          <i className="fa-solid fa-bars" aria-hidden="true" />
        </button><h1>Second Brain Explorer</h1>
      </div>
      <div className="navigation-content">
        <nav className="application-menu" aria-label="Explorer destinations">
          {destinations.map((item) => <a key={item.href} href={appPath(item.href === "/" ? "/" : item.href + "/")} aria-current={item.active ? "page" : undefined} aria-label={item.label} title={item.label}>
            <span className="navigation-icon" aria-hidden="true"><i className={`fa-solid ${item.icon}`} /></span><span className="navigation-label">{item.label}</span>
            <span className="navigation-short">{item.short}</span>
          </a>)}
        </nav>
      </div>
    </aside>
    <div className="workspace-pane">{children}</div>
  </main>;
}
