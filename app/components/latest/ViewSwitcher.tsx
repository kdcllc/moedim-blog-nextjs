'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import {
  DEFAULT_POST_VIEW,
  POST_VIEWS,
  POST_VIEW_ATTRIBUTE,
  POST_VIEW_LABELS,
  POST_VIEW_STORAGE_KEY,
  isPostView,
  type PostView,
} from '../../lib/post-views/post-views.mjs';

function Icon({ view }: { view: PostView }) {
  const common = {
    width: 18,
    height: 18,
    viewBox: '0 0 24 24',
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth: 2,
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
    'aria-hidden': true,
  };
  if (view === 'magazine') {
    // One large feature block above two smaller blocks.
    return (
      <svg {...common}>
        <rect x="3" y="3" width="18" height="9" rx="1.5" />
        <rect x="3" y="15" width="8" height="6" rx="1.5" />
        <rect x="13" y="15" width="8" height="6" rx="1.5" />
      </svg>
    );
  }
  if (view === 'grid') {
    // Two-by-two tiles.
    return (
      <svg {...common}>
        <rect x="3" y="3" width="7.5" height="7.5" rx="1.5" />
        <rect x="13.5" y="3" width="7.5" height="7.5" rx="1.5" />
        <rect x="3" y="13.5" width="7.5" height="7.5" rx="1.5" />
        <rect x="13.5" y="13.5" width="7.5" height="7.5" rx="1.5" />
      </svg>
    );
  }
  if (view === 'list') {
    // Thumbnail squares beside text lines.
    return (
      <svg {...common}>
        <rect x="3" y="4" width="4" height="4" rx="1" />
        <path d="M11 6h10" />
        <rect x="3" y="10" width="4" height="4" rx="1" />
        <path d="M11 12h10" />
        <rect x="3" y="16" width="4" height="4" rx="1" />
        <path d="M11 18h10" />
      </svg>
    );
  }
  // compact: bare title lines.
  return (
    <svg {...common}>
      <path d="M3 6h18M3 10h18M3 14h18M3 18h12" />
    </svg>
  );
}

function readStoredView(): PostView | null {
  try {
    const stored = window.localStorage.getItem(POST_VIEW_STORAGE_KEY);
    if (isPostView(stored)) return stored;
  } catch {
    // storage unavailable
  }
  return null;
}

const BUTTON_BASE =
  'inline-flex min-h-[2.75rem] min-w-[2.75rem] items-center justify-center gap-2 rounded-md px-3 text-sm font-medium transition-colors motion-reduce:transition-none focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring';

export default function ViewSwitcher() {
  // Server and first client render both use the default; the saved choice is applied after mount.
  const [view, setView] = useState<PostView>(DEFAULT_POST_VIEW);
  const groupRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const root = document.documentElement;
    const fromAttribute = root.getAttribute(POST_VIEW_ATTRIBUTE);
    if (isPostView(fromAttribute)) {
      setView(fromAttribute);
    } else {
      const stored = readStoredView();
      if (stored) {
        // The inline init script does not re-run after client-side navigation, so re-apply here.
        root.setAttribute(POST_VIEW_ATTRIBUTE, stored);
        setView(stored);
      }
    }

    const onStorage = (e: StorageEvent) => {
      if (e.key === null) {
        document.documentElement.setAttribute(POST_VIEW_ATTRIBUTE, DEFAULT_POST_VIEW);
        setView(DEFAULT_POST_VIEW);
        return;
      }
      if (e.key !== POST_VIEW_STORAGE_KEY) return;
      if (isPostView(e.newValue)) {
        document.documentElement.setAttribute(POST_VIEW_ATTRIBUTE, e.newValue);
        setView(e.newValue);
      }
    };
    window.addEventListener('storage', onStorage);
    return () => {
      window.removeEventListener('storage', onStorage);
    };
  }, []);

  const select = useCallback((next: PostView) => {
    document.documentElement.setAttribute(POST_VIEW_ATTRIBUTE, next);
    setView(next);
    try {
      window.localStorage.setItem(POST_VIEW_STORAGE_KEY, next);
    } catch {
      // storage unavailable: the view still switches for this page
    }
  }, []);

  const onKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>, index: number) => {
    const count = POST_VIEWS.length;
    let target = -1;
    if (e.key === 'ArrowRight' || e.key === 'ArrowDown') target = (index + 1) % count;
    else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') target = (index - 1 + count) % count;
    else if (e.key === 'Home') target = 0;
    else if (e.key === 'End') target = count - 1;
    if (target < 0) return;
    e.preventDefault();
    select(POST_VIEWS[target]);
    const buttons = groupRef.current?.querySelectorAll<HTMLButtonElement>('button[role="radio"]');
    buttons?.[target]?.focus();
  };

  return (
    <div
      ref={groupRef}
      role="radiogroup"
      aria-label="Post layout"
      className="inline-flex items-center gap-1 rounded-lg bg-surface-muted p-1"
    >
      {POST_VIEWS.map((id, i) => {
        const checked = view === id;
        return (
          <button
            key={id}
            type="button"
            role="radio"
            aria-checked={checked}
            tabIndex={checked ? 0 : -1}
            onClick={() => select(id)}
            onKeyDown={(e) => onKeyDown(e, i)}
            className={`${BUTTON_BASE} ${
              checked ? 'bg-surface text-ink shadow-sm' : 'text-ink-muted hover:text-ink'
            }`}
          >
            <Icon view={id} />
            <span className="sr-only sm:not-sr-only">{POST_VIEW_LABELS[id]}</span>
          </button>
        );
      })}
    </div>
  );
}
