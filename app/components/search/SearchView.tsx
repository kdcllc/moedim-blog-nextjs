'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import type { SortMode } from '../../lib/search/core.mjs';
import { useSearchEngine } from './useSearchEngine';
import SearchResultItem from './SearchResultItem';

const FOCUS =
  'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-canvas';

const TOGGLE =
  'inline-flex min-h-11 items-center rounded-full border px-4 text-sm font-medium transition-colors motion-reduce:transition-none';

const toggleClass = (pressed: boolean) =>
  `${TOGGLE} ${FOCUS} ${
    pressed
      ? 'border-accent-solid bg-accent-solid text-on-accent'
      : 'border-line bg-surface-muted text-accent hover:text-accent-strong'
  }`;

const defaultSortFor = (q: string): SortMode => (q.trim() ? 'relevance' : 'newest');

const visibleCountText = (hits: { doc: { kind: string } }[]): string => {
  const pages = hits.filter((h) => h.doc.kind === 'page').length;
  const posts = hits.length - pages;
  const parts: string[] = [];
  if (posts) parts.push(`${posts} ${posts === 1 ? 'post' : 'posts'}`);
  if (pages) parts.push(`${pages} ${pages === 1 ? 'page' : 'pages'}`);
  return parts.length ? parts.join(' and ') : 'No posts or pages';
};

export default function SearchView() {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const { status, engine, error } = useSearchEngine(true);

  const q = params.get('q') ?? '';
  const tag = params.get('tag') || null;
  const rawSort = params.get('sort');
  const defaultSort: SortMode = defaultSortFor(q);
  const explicitSort: SortMode | null = rawSort === 'relevance' || rawSort === 'newest' ? rawSort : null;
  const sort: SortMode = explicitSort ?? defaultSort;

  const [text, setText] = useState(q);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const detailsRef = useRef<HTMLDetailsElement>(null);
  const lastWritten = useRef(q);
  // Latest intended tag/sort: set on every URL write (before it commits) and re-synced on commit and on
  // popstate, so a debounce that fires during the round trip does not write stale values.
  const intent = useRef<{ tag: string | null; sort: SortMode | null }>({ tag, sort: explicitSort });

  useEffect(() => {
    intent.current = { tag, sort: explicitSort };
  }, [tag, explicitSort]); // explicitSort is derived from rawSort

  // History navigation: re-sync intent from the URL now in location.search, so a debounced write after
  // Back never restores a tag or sort the user navigated away from.
  useEffect(() => {
    const onPop = () => {
      const sp = new URLSearchParams(window.location.search);
      const s = sp.get('sort');
      const explicit: SortMode | null = s === 'relevance' || s === 'newest' ? s : null;
      const urlSort = explicit && explicit !== defaultSortFor(sp.get('q') ?? '') ? explicit : null;
      intent.current = { tag: sp.get('tag') || null, sort: urlSort };
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  // Follow external q changes (back/forward, links) without clobbering typing.
  useEffect(() => {
    if (q !== lastWritten.current) {
      lastWritten.current = q;
      if (timer.current) clearTimeout(timer.current);
      setText(q);
    }
  }, [q]);

  useEffect(() => {
    inputRef.current?.focus();
    return () => {
      if (timer.current) clearTimeout(timer.current);
    };
  }, []);

  const writeUrl = useCallback(
    (next: { q: string; tag: string | null; sort: SortMode | null }) => {
      const qv = next.q.trim();
      const tagv = next.tag || null;
      const sortv = next.sort && next.sort !== defaultSortFor(qv) ? next.sort : null;
      lastWritten.current = qv;
      intent.current = { tag: tagv, sort: sortv };
      const sp = new URLSearchParams();
      if (qv) sp.set('q', qv);
      if (tagv) sp.set('tag', tagv);
      if (sortv) sp.set('sort', sortv);
      const qs = sp.toString();
      router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
    },
    [router, pathname],
  );

  // Tag links point at /search#tag=<slug> so crawlers see one /search URL; turn the fragment into ?tag=.
  useEffect(() => {
    const applyHash = () => {
      const slug = new URLSearchParams(window.location.hash.slice(1)).get('tag');
      if (!slug) return;
      if (timer.current) clearTimeout(timer.current);
      timer.current = null;
      const sp = new URLSearchParams(window.location.search);
      writeUrl({ q: sp.get('q') ?? '', tag: slug, sort: null });
    };
    applyHash();
    window.addEventListener('hashchange', applyHash);
    return () => window.removeEventListener('hashchange', applyHash);
  }, [writeUrl]);

  const onInput = (value: string) => {
    setText(value);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      timer.current = null;
      writeUrl({ q: value, ...intent.current });
    }, 200);
  };

  const cancelPending = () => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
  };
  const setTag = (slug: string | null) => {
    cancelPending();
    writeUrl({ q: text, tag: slug, sort: intent.current.sort });
  };
  // Clear controls unmount themselves when the tag clears; hand focus to a stable element once the
  // cleared state has rendered: the "Filter by tag" summary if rendered, else the search input.
  const pendingClearFocus = useRef(false);
  const clearTagAndFocus = () => {
    pendingClearFocus.current = true;
    setTag(null);
  };
  useEffect(() => {
    if (!pendingClearFocus.current) return;
    pendingClearFocus.current = false;
    if (tag) return;
    (detailsRef.current?.querySelector('summary') ?? inputRef.current)?.focus();
  }, [tag]);
  const setSort = (s: SortMode) => {
    cancelPending();
    writeUrl({ q: text, tag: intent.current.tag, sort: s });
  };

  const { hits, facets } = useMemo(() => {
    if (!engine) return { hits: [], facets: [] };
    const all = engine.search(q, { sort });
    const filtered = tag ? all.filter((h) => h.doc.tags.some((t) => t.slug === tag)) : all;
    return { hits: filtered, facets: engine.facets(all) };
  }, [engine, q, sort, tag]);

  const trimmed = q.trim();
  const activeTagName = tag ? (facets.find((f) => f.slug === tag)?.name ?? tag) : null;
  const statusText = trimmed
    ? `${hits.length} ${hits.length === 1 ? 'result' : 'results'} for “${trimmed}”`
    : visibleCountText(hits);

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-2">
        <label htmlFor="search-input" className="text-base font-medium text-ink">
          Search posts
        </label>
        <input
          ref={inputRef}
          id="search-input"
          type="search"
          enterKeyHint="search"
          autoComplete="off"
          value={text}
          onChange={(e) => onInput(e.target.value)}
          className={`min-h-11 w-full rounded-lg border border-line bg-surface px-4 text-base text-ink placeholder:text-ink-subtle ${FOCUS}`}
        />
      </div>

      {status === 'loading' && <p className="text-ink-muted">Loading search…</p>}
      {status === 'error' && (
        <div role="alert" className="rounded-lg border border-line bg-surface-muted p-4 text-ink">
          {error}
        </div>
      )}

      <p aria-live="polite" className="text-sm text-ink-subtle">
        {status === 'ready' ? statusText : ''}
      </p>

      {status === 'ready' && (
        <>
          <div className="flex flex-col gap-4">
            {facets.length > 0 || tag ? (
              <div className="flex flex-wrap items-start gap-2">
                {facets.length > 0 && (
                  <details ref={detailsRef} className="group">
                    <summary
                      className={`inline-flex min-h-11 cursor-pointer list-none items-center rounded-full border border-line bg-surface-muted px-4 text-sm font-medium text-accent hover:text-accent-strong [&::-webkit-details-marker]:hidden ${FOCUS}`}
                    >
                      Filter by tag ({facets.length})
                    </summary>
                    <div role="group" aria-label="Filter by tag" className="mt-2 flex flex-wrap items-center gap-2">
                      {facets.map((f) => (
                        <button
                          key={f.slug}
                          type="button"
                          aria-pressed={tag === f.slug}
                          onClick={() => {
                            if (detailsRef.current) {
                              detailsRef.current.open = false;
                              detailsRef.current.querySelector('summary')?.focus();
                            }
                            setTag(tag === f.slug ? null : f.slug);
                          }}
                          className={`${toggleClass(tag === f.slug)} capitalize`}
                        >
                          {f.name} <span className="ml-1 opacity-70">{f.count}</span>
                        </button>
                      ))}
                    </div>
                  </details>
                )}
                {tag && (
                  <button
                    type="button"
                    aria-pressed="true"
                    onClick={clearTagAndFocus}
                    className={`${toggleClass(true)} capitalize`}
                  >
                    {activeTagName}
                  </button>
                )}
                {tag && hits.length > 0 && (
                  <button type="button" onClick={clearTagAndFocus} className="btn-outline min-h-11 px-4 py-1 text-sm">
                    Clear filter
                  </button>
                )}
              </div>
            ) : null}

            <div role="group" aria-label="Sort results" className="flex flex-wrap items-center gap-2">
              <button type="button" aria-pressed={sort === 'relevance'} onClick={() => setSort('relevance')} className={toggleClass(sort === 'relevance')}>
                Relevance
              </button>
              <button type="button" aria-pressed={sort === 'newest'} onClick={() => setSort('newest')} className={toggleClass(sort === 'newest')}>
                Newest
              </button>
            </div>
          </div>

          {hits.length > 0 ? (
            <ol className="flex flex-col gap-4">
              {hits.map((hit) => (
                <SearchResultItem key={hit.doc.id} hit={hit} onTagSelect={(slug) => setTag(slug)} />
              ))}
            </ol>
          ) : (
            <div className="rounded-xl border border-line bg-surface p-6 text-ink-muted">
              <p className="text-ink">
                No results{trimmed ? <> for “{trimmed}”</> : null}
                {activeTagName ? <> in “{activeTagName}”</> : null}.
              </p>
              {tag ? (
                <button type="button" onClick={clearTagAndFocus} className="btn-outline mt-4">
                  Clear filter
                </button>
              ) : (
                <p className="mt-2">Try fewer or different words.</p>
              )}
            </div>
          )}
        </>
      )}
    </div>
  );
}
