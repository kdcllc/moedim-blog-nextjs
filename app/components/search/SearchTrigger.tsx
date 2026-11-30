'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import SearchDialog from './SearchDialog';

const FOCUS =
  'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-canvas';

function isTypingTarget(t: EventTarget | null): boolean {
  if (!(t instanceof HTMLElement)) return false;
  return t.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(t.tagName);
}

export default function SearchTrigger({ shortcuts = true, className }: { shortcuts?: boolean; className?: string }) {
  const [open, setOpen] = useState(false);
  const [isMac, setIsMac] = useState(false);
  const returnTo = useRef<HTMLElement | null>(null);
  const openRef = useRef(false);

  useEffect(() => {
    const nav = navigator as Navigator & { userAgentData?: { platform?: string } };
    setIsMac(/mac|iphone|ipad/i.test(nav.userAgentData?.platform ?? nav.userAgent));
  }, []);

  const openDialog = useCallback(() => {
    if (openRef.current) return;
    openRef.current = true;
    returnTo.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    setOpen(true);
  }, []);

  const close = useCallback(() => {
    openRef.current = false;
    setOpen(false);
    const prev = returnTo.current;
    returnTo.current = null;
    const target =
      prev && prev.isConnected && prev.offsetParent !== null
        ? prev
        : Array.from(document.querySelectorAll<HTMLButtonElement>('button[data-search-trigger]')).find(
            (b) => b.offsetParent !== null,
          );
    // Defer so focus lands after the dialog unmounts.
    setTimeout(() => (target ?? document.body).focus(), 0);
  }, []);

  useEffect(() => {
    if (!shortcuts) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.isComposing || e.repeat || e.defaultPrevented) return;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        openDialog();
      } else if (e.key === '/' && !e.ctrlKey && !e.metaKey && !e.altKey && !isTypingTarget(e.target)) {
        e.preventDefault();
        openDialog();
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [shortcuts, openDialog]);

  return (
    <>
      <button
        type="button"
        data-search-trigger=""
        aria-label="Search"
        onClick={openDialog}
        className={`inline-flex h-11 min-w-11 items-center justify-center gap-2 rounded-md px-2 text-ink transition-colors hover:text-accent motion-reduce:transition-none ${FOCUS}${className ? ` ${className}` : ''}`}
      >
        <svg
          width="20"
          height="20"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <circle cx="11" cy="11" r="7" />
          <path d="M20 20l-3.5-3.5" />
        </svg>
        <kbd aria-hidden="true" className="hidden rounded border border-line px-1.5 text-xs text-ink-subtle md:inline">
          {isMac ? '⌘K' : 'Ctrl K'}
        </kbd>
      </button>
      <SearchDialog open={open} onClose={close} />
    </>
  );
}
