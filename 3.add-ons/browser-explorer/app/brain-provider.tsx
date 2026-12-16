"use client";

import LoadingScreen from "./loading-screen";
import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { storageScope } from "../offline/paths.mjs";
import { downloadSnapshot } from "repository-adapter";
import { collectImages } from "../offline/reader-markdown.mjs";
import { buildBrainData } from "../offline/snapshot.mjs";
import { readState, saveState, updateConnection } from "../offline/storage.mjs";
import type { Snapshot, Connection } from "../offline/types";
import type { BrainData } from "./brain-data";
import { brainDataPath } from "./data-source";
import { useContentSearchIndex, type ContentSearch } from "./content-search";

const emptyBrainData: BrainData = {
  schemaVersion: 5,
  source: "device",
  graph: { nodes: [], edges: [], themes: [] },
  markdown: { files: [] },
};
export const localMode = process.env.NODE_ENV === "development";

type SavedBrainState = {
  snapshot: Snapshot | null;
  connection: Connection | null;
};

type BrainContextValue = SavedBrainState & {
  data: BrainData;
  loading: boolean;
  busy: boolean;
  message: string;
  contentSearch: ContentSearch;
  sync: (repository: string, token: string, remember: boolean) => Promise<void>;
  manageToken: (action: "clear" | "remind", reminder?: string) => Promise<void>;
  disconnect: () => Promise<void>;
};

const BrainContext = createContext<BrainContextValue | null>(null);

export function useBrain() {
  const value = useContext(BrainContext);
  if (!value) throw new Error("Missing reader provider");
  return value;
}

export default function BrainProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<SavedBrainState>({ snapshot: null, connection: null });
  const [data, setData] = useState<BrainData>(emptyBrainData);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const lock = useRef(false);
  const contentSearch = useContentSearchIndex(state.snapshot, !localMode);

  useEffect(() => {
    let active = true;
    async function restore() {
      try {
        if (localMode) {
          const response = await fetch(brainDataPath, { cache: "no-store" });
          if (!response.ok) throw new Error("Local content unavailable. Restart npm run dev.");
          const local = await response.json();
          if (active) {
            setData(local);
            setState({ snapshot: local.snapshot, connection: null });
          }
        } else {
          const saved = await readState() as SavedBrainState;
          const indexed = saved.snapshot ? buildBrainData(saved.snapshot.files) as BrainData : emptyBrainData;
          if (active) {
            setState(saved);
            setData(indexed);
          }
        }
      } catch (error) {
        if (active) setMessage((error as Error).message);
      } finally {
        if (active) setLoading(false);
      }
    }
    void restore();
    return () => {
      active = false;
    };
  }, []);

  async function sync(repository: string, token: string, remember: boolean) {
    if (lock.current || localMode || loading) return;
    lock.current = true;
    setBusy(true);
    try {
      let expiresAt: string | undefined;
      const snapshot = await downloadSnapshot({
        onTokenExpiry: value => { expiresAt = value; },
        repository,
        token,
        collectImages,
        previous: state.snapshot,
        onProgress: setMessage,
        signal: AbortSignal.timeout(5 * 60 * 1000),
      });
      const indexed = buildBrainData(snapshot.files) as BrainData;
      const previous = state.connection?.token === token.trim() ? state.connection : null;
      const expiry = expiresAt || previous?.expiresAt;
      const next = {
        snapshot,
        connection: {
          repository: snapshot.repository,
          ...(remember ? {
            token: token.trim(),
            ...(expiry ? { expiresAt: expiry } : { reminder: previous?.reminder }),
          } : {}),
        },
      };
      await saveState(next);
      setState(next);
      setData(indexed);
      setMessage(`Synced ${snapshot.files.length} Markdown files. Last checked ${new Date(snapshot.checkedAt).toLocaleString()}.`);
    } catch (error) {
      const saved = state.connection;
      if (saved?.token === token.trim() && (error as { code?: string })?.code === "TOKEN_REJECTED") {
        const rejected = { repository: saved.repository, rejected: true };
        try {
          await updateConnection(saved, rejected);
          setState({ ...state, connection: rejected });
        } catch (storageError) {
          setMessage((storageError as Error).message);
          return;
        }
      }
      setMessage(error instanceof TypeError ? "Could not reach the repository. Your saved content is unchanged." : (error as Error).message);
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }

  async function manageToken(action: "clear" | "remind", reminder?: string) {
    const saved = state.connection;
    if (lock.current || localMode || !saved?.token) return;
    lock.current = true;
    setBusy(true);
    try {
      const connection = action === "clear" ? { repository: saved.repository } : { ...saved, reminder };
      await updateConnection(saved, connection);
      setState({ ...state, connection });
      setMessage(action === "clear" ? "Token cleared from this browser. Your notes are still available." : "Reminder updated.");
    } catch (error) {
      setMessage((error as Error).message);
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }

  async function disconnect() {
    if (lock.current || localMode) return;
    lock.current = true;
    setBusy(true);
    try {
      await saveState({ snapshot: null, connection: null });
      try {
        localStorage.removeItem(`second-brain-graph-positions-v1:${storageScope}`);
      } catch {
        /* Layout storage may be independently disabled. */
      }
      setState({ snapshot: null, connection: null });
      setData(emptyBrainData);
      setMessage("Connection and downloaded content removed from this browser.");
    } catch (error) {
      setMessage((error as Error).message);
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }

  return (
    <BrainContext.Provider value={{ ...state, data, loading, busy, message, contentSearch, sync, manageToken, disconnect }}>
      <LoadingScreen loading={loading}>{children}</LoadingScreen>
    </BrainContext.Provider>
  );
}
