"use client";

import Link from "next/link";
import { basePath } from "../../offline/paths.mjs";
import { useMemo, useRef, useState } from "react";
import ApplicationShell from "../application-shell";
import type { MarkdownFile } from "../brain-data";
import { useBrain } from "../brain-provider";
import { recordHref } from "../../offline/links.mjs";
import { useContentMatches } from "../content-search";
import { matchesMarkdownFile } from "../search-filters";

export { matchesMarkdownFile } from "../search-filters";

type Folder = { count: number; name: string; path: string; folders: Folder[]; files: MarkdownFile[] };

export function buildFolderTree(files: MarkdownFile[]): Folder {
  const root: Folder = { count: files.length, name: "", path: "", folders: [], files: [] };
  for (const file of [...files].sort((a, b) => a.path.localeCompare(b.path))) {
    let folder = root;
    for (const segment of file.folders) {
      let child = folder.folders.find((item) => item.name === segment);
      if (!child) { child = { count: 0, name: segment, path: [...(folder.path ? folder.path.split("/") : []), segment].join("/"), folders: [], files: [] }; folder.folders.push(child); }
      child.count++;
      folder = child;
    }
    folder.files.push(file);
  }
  return root;
}


function FileNode({ file }: { file: MarkdownFile }) {
  return <li>
    <Link className="markdown-file-link" href={recordHref(file.path).slice(basePath.length)} prefetch={false}>
      <i className="fa-regular fa-file-lines" aria-hidden="true" />
      <span><strong>{file.title}</strong><small>{file.path}</small></span>
    </Link>
  </li>;
}

function FolderNode({ folder, searching }: { folder: Folder; searching: boolean }) {
  return <li className="folder-node"><details open={searching || folder.path.split("/").length < 2}>
    <summary className="folder-control">
      <i className="fa-solid fa-folder" aria-hidden="true" /> {folder.name}
      <span className="folder-count">{folder.count}<span className="sr-only">{folder.count === 1 ? " file" : " files"}</span></span>
    </summary>
    <ul>{folder.folders.map((child) => <FolderNode key={child.path} folder={child} searching={searching} />)}
      {folder.files.map((file) => <FileNode key={file.path} file={file} />)}</ul>
  </details></li>;
}

export default function MarkdownPage() {
  const { data, loading, message, contentSearch } = useBrain();
  const library = useRef<HTMLElement>(null);
  const files = data.markdown.files;
  const [query, setQuery] = useState("");
  const status = loading ? "loading" : message && !files.length ? "error" : "ready";
  const contentMatches = useContentMatches(query, contentSearch);
  const matches = useMemo(() => files.filter((file) => matchesMarkdownFile(file, query, contentMatches.paths)), [files, query, contentMatches.paths]);
  const tree = useMemo(() => buildFolderTree(matches), [matches]);
  function toggleFolders(open: boolean) {
    library.current?.querySelectorAll<HTMLDetailsElement>(".folder-node > details").forEach(folder => {
      folder.open = open;
    });
  }

  return <ApplicationShell><section ref={library} className="reader-workspace markdown-library" aria-labelledby="reader-title">
    <header className="reader-header"><p className="eyebrow">Repository library</p><h2 id="reader-title">Markdown reader</h2><p>Browse committed Markdown files without changing repository content.</p>
      <label className="reader-search">
        <span>Search Markdown files</span>
        <i className="fa-solid fa-magnifying-glass" aria-hidden="true" />
        <input
          aria-label="Search Markdown files"
          type="search"
          enterKeyHint="search"
          value={query}
          onChange={event => {
            setQuery(event.target.value);
            // A new search from the sticky field should start at the first result.
            if (library.current && window.matchMedia("(max-width: 680px)").matches) {
              library.current.scrollTop = 0;
            }
          }}
          placeholder="Filename, title, path, or content"
        />
      </label>
      {contentMatches.pending && <p role="status">{contentSearch.status === "indexing" ? "Indexing file content…" : "Searching file content…"}</p>}
    </header>
    {status === "loading" && <div className="reader-state" role="status">Loading Markdown files…</div>}
    {status === "error" && <div className="reader-state error-state" role="alert"><h3>Markdown index unavailable</h3><p>Rebuild the browser data, then refresh this page.</p></div>}
    {status === "ready" && !contentMatches.pending && matches.length === 0 && <div className="reader-state"><h3>No Markdown files found</h3><p>Try a different filename, title, path, or content.</p></div>}
    {status === "ready" && matches.length > 0 && <nav className="folder-tree" aria-label="Markdown files">
      <div className="folder-toolbar">
        <span>{matches.length} {matches.length === 1 ? "file" : "files"}</span>
        {tree.folders.length > 0 && !query.trim() && <>
          <button type="button" onClick={() => toggleFolders(true)}>Expand all</button>
          <button type="button" onClick={() => toggleFolders(false)}>Collapse all</button>
        </>}
      </div>
      <ul key={query.trim() ? "results" : "browse"}>
        {tree.folders.map((folder) => <FolderNode key={folder.path} folder={folder} searching={Boolean(query.trim())} />)}
        {tree.files.map((file) => <FileNode key={file.path} file={file} />)}
      </ul>
    </nav>}
  </section></ApplicationShell>;
}
