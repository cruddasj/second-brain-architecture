"use client";

import { appPath } from "../offline/paths.mjs";
import Link from "next/link";
import Image from "next/image";
import { usePathname } from "next/navigation";
import { type ReactNode, useState } from "react";

const version = process.env.NEXT_PUBLIC_EXPLORER_VERSION;
const sourceUrl = process.env.NEXT_PUBLIC_EXPLORER_SOURCE;

function ExplorerVersion() {
  const label = version ? `Version: ${version}` : "Local build";
  return <div className="navigation-version" title={label}>
    {version ? <>
      <span>Version: </span>
      {sourceUrl ? <a href={sourceUrl} target="_blank" rel="noopener noreferrer" aria-label={`${label}. View source (opens in a new tab)`}>
        <code>{version}</code><i className="fa-solid fa-arrow-up-right-from-square" aria-hidden="true" />
      </a> : <code>{version}</code>}
    </> : "Local"}
  </div>;
}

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
          <Image src={appPath("/favicon.svg")} alt="" width={36} height={36} unoptimized />
          <span className="navigation-handle" aria-hidden="true">
            <svg className="navigation-chevron" width="12" height="12" viewBox="0 0 12 12" fill="none">
              <path d="m4.5 2.5 3.5 3.5-3.5 3.5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </span>
        </button>
        <h1>Second Brain <span>Explorer</span></h1>
      </div>
      <div className="navigation-content">
        <nav className="application-menu" aria-label="Explorer destinations">
          {destinations.map((item) => {
            // Keep the loaded snapshot and search worker alive when opening the reader.
            const reader = item.href === "/markdown";
            const Destination = reader ? Link : "a";
            const route = item.href === "/" ? "/" : item.href + "/";
            return <Destination key={item.href} href={reader ? route : appPath(route)} aria-current={item.active ? "page" : undefined} aria-label={item.label} title={item.label}>
              <span className="navigation-icon" aria-hidden="true"><i className={`fa-solid ${item.icon}`} /></span><span className="navigation-label">{item.label}</span>
              <span className="navigation-short">{item.short}</span>
            </Destination>;
          })}
        </nav>
        <ExplorerVersion />
      </div>
    </aside>
    <div className="workspace-pane">{children}</div>
  </main>;
}
