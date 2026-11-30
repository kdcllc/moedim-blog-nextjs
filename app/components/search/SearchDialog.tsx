'use client';

import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useSearchEngine } from './useSearchEngine';
import HighlightedText from './HighlightedText';
import { formatDate } from '../formatDate';

const FOCUS =
  'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-canvas';

const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), [tabindex]:not([tabindex="-1"])';

export default function SearchDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const router = useRouter();
  const { status, engine, error } = useSearchEngine(open);
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const dialogRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const uid = useId();
  const listId = `${uid}-listbox`;
  const optionId = (i: number) => `${uid}-opt-${i}`;

  const hits = useMemo(() => {
    if (!engine || !query.trim()) return [];
    return engine.search(query, { limit: 8 });
  }, [engine, query]);

  // Focus the input on open; lock body scroll while open and restore it on close.
  useEffect(() => {
    if (!open) return;
    inputRef.current?.focus();
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prev;
    };
  }, [open]);

  if (!open) return null;

  const trimmed = query.trim();
  const seeAllHref = trimmed ? `/search?q=${encodeURIComponent(trimmed)}` : '/search';

  const go = (url: string) => {
    router.push(url);
    onClose();
  };

  const onKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      onClose();
      return;
    }
    if (e.key === 'Tab') {
      const items = Array.from(dialogRef.current?.querySelectorAll<HTMLElement>(FOCUSABLE) ?? []);
      if (items.length === 0) return;
      const first = items[0];
      const last = items[items.length - 1];
      const current = document.activeElement as HTMLElement | null;
      if (!current || !items.includes(current)) {
        e.preventDefault();
        (e.shiftKey ? last : first).focus();
      } else if (e.shiftKey && current === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && current === last) {
        e.preventDefault();
        first.focus();
      }
    }
  };

  const onInputKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (hits.length === 0) return;
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActiveIndex((i) => (i + 1) % hits.length);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActiveIndex((i) => (i - 1 + hits.length) % hits.length);
    } else if (e.key === 'Enter') {
      e.preventDefault();
      const hit = hits[Math.min(activeIndex, hits.length - 1)];
      if (hit) go(hit.doc.url);
    }
  };

  const expanded = hits.length > 0;

  return createPortal(
    <div className="fixed inset-0 z-50 flex items-start justify-center p-4 sm:pt-[10vh]" onKeyDown={onKeyDown}>
      <div aria-hidden="true" className="absolute inset-0 bg-ink/50" onClick={onClose} />
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-label="Search"
        tabIndex={-1}
        className="relative flex outline-none max-h-[85vh] w-full max-w-xl flex-col overflow-hidden rounded-xl border border-line bg-surface shadow-lg"
      >
        <div className="border-b border-line p-3">
          <input
            ref={inputRef}
            type="search"
            role="combobox"
            aria-label="Search posts"
            aria-expanded={expanded}
            aria-controls={listId}
            aria-autocomplete="list"
            aria-activedescendant={expanded ? optionId(Math.min(activeIndex, hits.length - 1)) : undefined}
            enterKeyHint="search"
            autoComplete="off"
            placeholder="Search posts, tags and pages"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setActiveIndex(0);
            }}
            onKeyDown={onInputKeyDown}
            className={`min-h-11 w-full rounded-lg border border-line bg-canvas px-4 text-base text-ink placeholder:text-ink-subtle ${FOCUS}`}
          />
        </div>

        <div className="overflow-y-auto p-2">
          {status === 'loading' && <p className="p-3 text-ink-muted">Loading search…</p>}
          {status === 'error' && (
            <div role="alert" className="rounded-lg bg-surface-muted p-3 text-ink">
              {error}
            </div>
          )}
          {status === 'ready' && !trimmed && (
            <p className="p-3 text-ink-muted">Type to search posts, tags and pages</p>
          )}
          {status === 'ready' && trimmed && hits.length === 0 && <p className="p-3 text-ink-muted">No results</p>}
          <ul id={listId} role="listbox" aria-label="Search results" hidden={!expanded} className="flex flex-col">
            {hits.map((hit, i) => (
              <li
                key={hit.doc.id}
                id={optionId(i)}
                role="option"
                aria-selected={i === activeIndex}
                onClick={() => go(hit.doc.url)}
                onMouseMove={() => setActiveIndex(i)}
                className={`flex min-h-11 cursor-pointer flex-col justify-center rounded-lg px-3 py-2 ${
                  i === activeIndex ? 'bg-surface-muted' : ''
                }`}
              >
                <span className="font-medium text-ink">
                  <HighlightedText segments={hit.titleSegments} />
                </span>
                <span className="text-xs text-ink-subtle">{hit.doc.kind === 'post' && hit.doc.date ? formatDate(hit.doc.date.replace(/-/g, '/')) : 'Page'}</span>
              </li>
            ))}
          </ul>
        </div>

        <div className="border-t border-line p-2">
          <Link
            href={seeAllHref}
            onClick={onClose}
            className={`inline-flex min-h-11 items-center rounded-md px-3 text-sm font-medium text-accent hover:text-accent-strong ${FOCUS}`}
          >
            See all results
          </Link>
        </div>
      </div>
    </div>,
    document.body,
  );
}
