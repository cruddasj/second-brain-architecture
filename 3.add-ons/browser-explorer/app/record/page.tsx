"use client";
import { appPath } from "../../offline/paths.mjs";

import { type ReactNode, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { createWikilinkIndex } from "../../offline/markdown-links.mjs";
import ApplicationShell from "../application-shell";
import { useBrain } from "../brain-provider";
import { headingOutline } from "../records/[...path]/markdown-content";
import RecordSearch from "./record-search";
import TableOfContents from "../records/[...path]/table-of-contents";
import { imagePath } from "../../offline/reader-markdown.mjs";
import "./reader.css";
import { readerLink } from "../../offline/links.mjs";

function recordPath() {
  return new URLSearchParams(window.location.search).get("file") || "";
}
function subscribeRecordPath(listener: () => void) {
  window.addEventListener("popstate", listener);
  return () => window.removeEventListener("popstate", listener);
}
const serverRecordPath = () => "";

function FilePath({ path }: { path: string }) {
  const [message, setMessage] = useState("");
  async function copyPath() {
    try {
      await navigator.clipboard.writeText(path);
      setMessage("Copied");
    } catch {
      setMessage("Select the path above to copy it manually.");
    }
  }

  return <details className="record-context" onToggle={() => setMessage("")}>
    <summary className="record-path">
      <span>{path}</span>
      <i className="fa-solid fa-chevron-down" aria-hidden="true" />
    </summary>
    <button type="button" onClick={copyPath}>
      <i className="fa-regular fa-copy" aria-hidden="true" /> Copy path
    </button>
    <span role="status">{message}</span>
  </details>;
}

export default function RecordPage() {
  const reader = useRef<HTMLElement>(null);
  const [showTop, setShowTop] = useState(false);
  const progress = useRef<HTMLSpanElement>(null);

  function backToTop() {
    reader.current?.scrollTo({ top: 0 });
    reader.current?.focus({ preventScroll: true });
    if (location.hash) history.replaceState(history.state, "", location.pathname + location.search);
  }

  const { snapshot, loading } = useBrain();
  const resolveWiki = useMemo(() => createWikilinkIndex(snapshot?.files || []), [snapshot]);
  const relativePath = useSyncExternalStore(subscribeRecordPath, recordPath, serverRecordPath);
  const markdown = snapshot?.files.find(file => file.path === relativePath)?.content;
  useEffect(() => {
    const shell = reader.current;
    const bar = progress.current;
    if (!shell || !bar) return;
    const update = () => {
      const range = shell.scrollHeight - shell.clientHeight;
      const fraction = range > 0 ? Math.min(1, Math.max(0, shell.scrollTop / range)) : 0;
      bar.style.transform = `scaleX(${fraction})`;
    };
    const observer = new ResizeObserver(update);
    observer.observe(shell);
    const content = shell.querySelector(".record-search");
    if (content) observer.observe(content);
    shell.addEventListener("scroll", update, { passive: true });
    return () => {
      shell.removeEventListener("scroll", update);
      observer.disconnect();
    };
  }, [markdown, showTop]);

  function resolveImage(href: string) {
    const path = imagePath(relativePath, href);
    return path ? snapshot?.images?.[path]?.src : undefined;
  }
  // Scrolling toggles Back to top. Keep the outline stable so the contents
  // tracker does not reapply an old URL fragment on those renders.
  const sections = useMemo(
    () => markdown === undefined ? [] : headingOutline(markdown).filter(heading => heading.level > 1),
    [markdown],
  );
  useEffect(() => {
    if (markdown === undefined) return;
    document.title = `${relativePath.split("/").pop()} · Second Brain Explorer`;
    try { document.getElementById(decodeURIComponent(window.location.hash.slice(1)))?.scrollIntoView(); } catch { /* Invalid fragment is ignored. */ }
  }, [markdown, relativePath]);
  const renderRecord = (content: ReactNode) => <div className="record-layout">
    {sections.length > 1 && <TableOfContents headings={sections} />}
    <article className="markdown-card" id="record-content">
      {relativePath && <FilePath key={relativePath} path={relativePath} />}
      {content}
    </article>
  </div>;
  return <ApplicationShell><main className="record-shell" ref={reader} tabIndex={-1}
    onScroll={({ currentTarget }) => setShowTop(currentTarget.scrollTop > currentTarget.clientHeight / 2)}>
    {markdown !== undefined && <div className="reading-progress" aria-hidden="true"><span ref={progress} /></div>}
    {loading ? renderRecord(<p role="status">Loading saved content…</p>) : markdown === undefined ? renderRecord(<><h2>File unavailable</h2><p>This file is not in the current snapshot. It may have been deleted or renamed.</p><a href={appPath("/markdown/")}>Browse Markdown files</a></>) : <RecordSearch key={relativePath} markdown={markdown} resolveImage={resolveImage} resolveLink={href => readerLink(relativePath, href, resolveWiki)}>{renderRecord}</RecordSearch>}
    {showTop && markdown !== undefined && <button className="record-back-top" type="button" aria-label="Back to top" onClick={backToTop}>
      <i className="fa-solid fa-arrow-up" aria-hidden="true" /><span>Back to top</span>
    </button>}
  </main></ApplicationShell>;
}
