"use client";

import { appPath } from "../offline/paths.mjs";
import { usePathname } from "next/navigation";
import { type ReactNode, useState } from "react";

export default function ApplicationShell({ children }: { children: ReactNode }) {
  const pathname = usePathname().replace(/\/$/, "") || "/";
  const [navigationOpen, setNavigationOpen] = useState(false);
  const destinations = [
    { href: "/", label: "Knowledge graph", icon: "fa-diagram-project", short: "Graph", active: pathname === "/" },
    { href: "/markdown", label: "Markdown reader", icon: "fa-book-open", short: "Reader", active: pathname === "/markdown" || pathname === "/record" },
    { href: "/settings", label: "Settings", icon: "fa-gear", short: "Settings", active: pathname === "/settings" },
  ];
  return <main className={`brain-shell ${navigationOpen ? "navigation-expanded" : "navigation-collapsed"}`}>
    <aside className="navigation-panel" aria-label="Application navigation">
      <div className="navigation-header">
        <button className="panel-toggle navigation-toggle" type="button" onClick={() => setNavigationOpen((open) => !open)} aria-label={navigationOpen ? "Collapse navigation panel" : "Expand navigation panel"} aria-expanded={navigationOpen}>
          <svg width="25" height="25" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round" aria-hidden="true">
            <rect x="2" y="3.5" width="20" height="17" rx="3.5" />
            <path d="M8.5 4v16" />
            <path d="M5.5 4.5h2.2v15H5.5A2.5 2.5 0 0 1 3 17V7a2.5 2.5 0 0 1 2.5-2.5Z" fill="currentColor" fillOpacity=".45" stroke="none" />
            <path className="navigation-chevron" d="m14 9 3 3-3 3" strokeLinecap="round" strokeWidth="2" />
          </svg>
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
