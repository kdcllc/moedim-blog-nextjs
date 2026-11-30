'use client';

import { useCallback, useEffect, useRef, useState } from 'react';

type Mode = 'light' | 'dark' | 'system';

const STORAGE_KEY = 'theme';
const MODES: Mode[] = ['light', 'dark', 'system'];
const LABELS: Record<Mode, string> = { light: 'Light', dark: 'Dark', system: 'System' };
const THEME_COLOR_LIGHT = '#faf7f0';
const THEME_COLOR_DARK = '#1c1917';
const DARK_QUERY = '(prefers-color-scheme: dark)';

function isMode(value: unknown): value is Mode {
  return value === 'light' || value === 'dark' || value === 'system';
}

function readMode(): Mode {
  try {
    const stored = window.localStorage.getItem(STORAGE_KEY);
    if (isMode(stored)) return stored;
  } catch {
    // storage unavailable
  }
  return 'system';
}

function systemPrefersDark(): boolean {
  try {
    return typeof window.matchMedia === 'function' && window.matchMedia(DARK_QUERY).matches;
  } catch {
    return false;
  }
}

function applyMode(mode: Mode) {
  const resolved = mode === 'system' ? (systemPrefersDark() ? 'dark' : 'light') : mode;
  const root = document.documentElement;
  root.classList.toggle('dark', resolved === 'dark');
  root.setAttribute('data-theme', resolved);
  root.setAttribute('data-theme-mode', mode);
  root.style.colorScheme = resolved;
  document.querySelectorAll('meta[name="theme-color"]').forEach((meta) => {
    const media = meta.getAttribute('media') ?? '';
    const color =
      mode === 'system'
        ? media.includes('dark')
          ? THEME_COLOR_DARK
          : THEME_COLOR_LIGHT
        : resolved === 'dark'
          ? THEME_COLOR_DARK
          : THEME_COLOR_LIGHT;
    meta.setAttribute('content', color);
  });
}

function Icon({ mode }: { mode: Mode }) {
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
  if (mode === 'light') {
    return (
      <svg {...common}>
        <circle cx="12" cy="12" r="4" />
        <path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M4.93 19.07l1.41-1.41M17.66 6.34l1.41-1.41" />
      </svg>
    );
  }
  if (mode === 'dark') {
    return (
      <svg {...common}>
        <path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z" />
      </svg>
    );
  }
  return (
    <svg {...common}>
      <rect x="2" y="3" width="20" height="14" rx="2" />
      <path d="M8 21h8M12 17v4" />
    </svg>
  );
}

const BUTTON_BASE =
  'inline-flex h-10 w-10 items-center justify-center rounded-md transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-ring';

export default function ThemeToggle({ className = '' }: { className?: string }) {
  const [mode, setMode] = useState<Mode | null>(null);
  const groupRef = useRef<HTMLDivElement>(null);

  const wrapper = `inline-flex items-center gap-1 rounded-lg bg-surface-muted p-1 ${className}`.trim();

  // Initial read after mount + cross-instance / cross-tab sync.
  useEffect(() => {
    setMode(readMode());

    const onThemeChange = (e: Event) => {
      const detail = (e as CustomEvent).detail;
      if (isMode(detail)) setMode(detail);
    };
    const onStorage = (e: StorageEvent) => {
      if (e.key === STORAGE_KEY || e.key === null) {
        const next = readMode();
        setMode(next);
        applyMode(next);
      }
    };
    window.addEventListener('themechange', onThemeChange);
    window.addEventListener('storage', onStorage);
    return () => {
      window.removeEventListener('themechange', onThemeChange);
      window.removeEventListener('storage', onStorage);
    };
  }, []);

  // In System mode, follow the OS live.
  useEffect(() => {
    if (mode !== 'system' || typeof window.matchMedia !== 'function') return;
    const mql = window.matchMedia(DARK_QUERY);
    const onChange = () => applyMode('system');
    mql.addEventListener('change', onChange);
    return () => mql.removeEventListener('change', onChange);
  }, [mode]);

  const select = useCallback((next: Mode) => {
    try {
      window.localStorage.setItem(STORAGE_KEY, next);
    } catch {
      // storage unavailable
    }
    applyMode(next);
    setMode(next);
    window.dispatchEvent(new CustomEvent('themechange', { detail: next }));
  }, []);

  const onKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>, index: number) => {
    let target = -1;
    if (e.key === 'ArrowRight' || e.key === 'ArrowDown') target = (index + 1) % MODES.length;
    else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') target = (index - 1 + MODES.length) % MODES.length;
    else if (e.key === 'Home') target = 0;
    else if (e.key === 'End') target = MODES.length - 1;
    if (target < 0) return;
    e.preventDefault();
    select(MODES[target]);
    const buttons = groupRef.current?.querySelectorAll<HTMLButtonElement>('button[role="radio"]');
    buttons?.[target]?.focus();
  };

  if (mode === null) {
    return (
      <div role="radiogroup" aria-label="Color theme" className={wrapper}>
        {MODES.map((m) => (
          <button
            key={m}
            type="button"
            role="radio"
            aria-checked="false"
            disabled
            className={`${BUTTON_BASE} text-ink-muted`}
          >
            <Icon mode={m} />
            <span className="sr-only">{LABELS[m]}</span>
          </button>
        ))}
      </div>
    );
  }

  return (
    <div ref={groupRef} role="radiogroup" aria-label="Color theme" className={wrapper}>
      {MODES.map((m, i) => {
        const checked = mode === m;
        return (
          <button
            key={m}
            type="button"
            role="radio"
            aria-checked={checked}
            tabIndex={checked ? 0 : -1}
            onClick={() => select(m)}
            onKeyDown={(e) => onKeyDown(e, i)}
            className={`${BUTTON_BASE} ${
              checked ? 'bg-surface text-accent shadow-sm' : 'text-ink-muted hover:text-ink'
            }`}
          >
            <Icon mode={m} />
            <span className="sr-only">{LABELS[m]}</span>
          </button>
        );
      })}
    </div>
  );
}
