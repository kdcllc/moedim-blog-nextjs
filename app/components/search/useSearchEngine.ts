'use client';

import { useEffect, useState } from 'react';
import type { SearchEngine, SearchIndexFile } from '../../lib/search/core.mjs';

export type SearchEngineStatus = 'idle' | 'loading' | 'ready' | 'error';

export const SEARCH_UNAVAILABLE =
  'Search is unavailable. If you are offline, open the site once while online so search can work offline.';

// One shared load per page load; cleared on failure so a later mount can retry.
let enginePromise: Promise<SearchEngine> | null = null;

function loadEngine(): Promise<SearchEngine> {
  if (!enginePromise) {
    const p: Promise<SearchEngine> = (async () => {
      const [res, core] = await Promise.all([
        fetch('/search-index.json'),
        import('../../lib/search/core.mjs'),
      ]);
      if (!res.ok) throw new Error(`search index ${res.status}`);
      const file = (await res.json()) as SearchIndexFile;
      return core.createSearchEngine(file);
    })();
    enginePromise = p;
    p.catch(() => {
      if (enginePromise === p) enginePromise = null;
    });
  }
  return enginePromise;
}

export function useSearchEngine(enabled = true): {
  status: SearchEngineStatus;
  engine: SearchEngine | null;
  error: string | null;
} {
  const [state, setState] = useState<{ status: SearchEngineStatus; engine: SearchEngine | null; error: string | null }>({
    status: 'idle',
    engine: null,
    error: null,
  });

  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    setState((s) => (s.status === 'ready' ? s : { status: 'loading', engine: null, error: null }));
    loadEngine().then(
      (engine) => {
        if (!cancelled) setState({ status: 'ready', engine, error: null });
      },
      () => {
        if (!cancelled) setState({ status: 'error', engine: null, error: SEARCH_UNAVAILABLE });
      },
    );
    return () => {
      cancelled = true;
    };
  }, [enabled]);

  return enabled ? state : { status: 'idle', engine: null, error: null };
}
