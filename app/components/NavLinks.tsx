'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import ThemeToggle from './ThemeToggle';
import SearchTrigger from './search/SearchTrigger';

const LINKS = [
  { href: '/about', label: 'About' },
  { href: '/feasts', label: 'Feasts' },
  { href: '/apps', label: 'Apps' },
  { href: '/search', label: 'Search' },
  { href: '/photos', label: 'Photos' },
  { href: '/contact', label: 'Contact' },
];

const FOCUS =
  'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-canvas';

export function isActive(pathname: string | null, href: string) {
  if (!pathname) return false;
  const p = pathname.replace(/(\/index)?\.html$/, '').replace(/(.)\/$/, '$1') || '/';
  return p === href || p.startsWith(href + '/');
}

export default function NavLinks() {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const [lastPathname, setLastPathname] = useState(pathname);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const close = useCallback(() => {
    if (panelRef.current?.contains(document.activeElement)) buttonRef.current?.focus();
    setOpen(false);
  }, []);

  // Close on route change (adjust state while rendering, no effect).
  if (pathname !== lastPathname) {
    setLastPathname(pathname);
    setOpen(false);
  }

  // While open: move focus to the first panel link, close on Escape (returning
  // focus to the button) and close on a pointer press outside panel and button.
  useEffect(() => {
    if (!open) return;
    panelRef.current?.querySelector<HTMLElement>('a')?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false);
        buttonRef.current?.focus();
      }
    };
    const onPointerDown = (e: PointerEvent) => {
      const target = e.target as Node | null;
      if (target && (panelRef.current?.contains(target) || buttonRef.current?.contains(target))) return;
      setOpen(false);
    };
    document.addEventListener('keydown', onKey);
    document.addEventListener('pointerdown', onPointerDown);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('pointerdown', onPointerDown);
    };
  }, [open]);

  return (
    <>
      {/* Desktop */}
      <div className="hidden items-center gap-3 lg:flex lg:gap-4">
        <nav aria-label="Main">
          <ul className="flex items-center gap-2">
            {LINKS.filter((l) => l.href !== '/search').map(({ href, label }) => {
              const active = isActive(pathname, href);
              return (
                <li key={href}>
                  <Link
                    href={href}
                    aria-current={active ? 'page' : undefined}
                    className={`relative inline-flex h-11 items-center rounded-md px-2 text-base transition-colors ${FOCUS} ${
                      active ? 'font-semibold text-ink' : 'font-medium text-ink-muted hover:text-accent'
                    }`}
                  >
                    {label}
                    <span
                      aria-hidden="true"
                      className={`absolute inset-x-2 bottom-1 h-0.5 rounded-full ${active ? 'bg-accent-solid' : 'bg-transparent'}`}
                    />
                  </Link>
                </li>
              );
            })}
          </ul>
        </nav>
        <SearchTrigger />
        <ThemeToggle />
      </div>

      {/* Mobile */}
      <div id="mobile-nav" className="flex items-center lg:hidden">
        {/* No-JS fallback: show the links statically, hide the inert controls. */}
        <noscript>
          <style
            dangerouslySetInnerHTML={{
              __html:
                '#site-header button[data-search-trigger]{display:none!important}@media (max-width:1023px){#mobile-menu[hidden]{display:block!important}button[aria-controls="mobile-menu"],#mobile-nav button[data-search-trigger],#mobile-menu [role="radiogroup"]{display:none!important}#site-header{position:static}#site-header-row{flex-wrap:wrap;height:auto;padding-block:.5rem}#mobile-nav{width:100%;display:block}#mobile-menu{position:static;box-shadow:none;border-bottom:0}#mobile-menu .site-container{padding-inline:0}}',
            }}
          />
        </noscript>
        <SearchTrigger shortcuts={false} />
        <button
          ref={buttonRef}
          type="button"
          aria-expanded={open}
          aria-controls="mobile-menu"
          aria-label={open ? 'Close menu' : 'Open menu'}
          onClick={() => setOpen((o) => !o)}
          className={`inline-flex h-11 w-11 items-center justify-center rounded-md text-ink transition-colors hover:text-accent ${FOCUS}`}
        >
          <svg
            width="24"
            height="24"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            {open ? <path d="M6 6l12 12M18 6L6 18" /> : <path d="M4 6h16M4 12h16M4 18h16" />}
          </svg>
        </button>
        <div
          id="mobile-menu"
          ref={panelRef}
          hidden={!open}
          className="absolute inset-x-0 top-full border-b border-line bg-surface shadow-lg"
        >
          <div className="site-container flex flex-col gap-2 py-3">
            <nav aria-label="Main mobile">
              <ul className="flex flex-col">
                {LINKS.map(({ href, label }) => {
                  const active = isActive(pathname, href);
                  return (
                    <li key={href}>
                      <Link
                        href={href}
                        onClick={close}
                        aria-current={active ? 'page' : undefined}
                        className={`flex min-h-12 items-center gap-3 rounded-md px-2 text-base transition-colors ${FOCUS} ${
                          active ? 'font-semibold text-ink' : 'font-medium text-ink-muted hover:text-accent'
                        }`}
                      >
                        <span
                          aria-hidden="true"
                          className={`h-5 w-1 rounded-full ${active ? 'bg-accent-solid' : 'bg-transparent'}`}
                        />
                        {label}
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </nav>
            <ThemeToggle className="self-start" />
          </div>
        </div>
      </div>
    </>
  );
}
