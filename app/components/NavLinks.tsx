'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import ThemeToggle from './ThemeToggle';

const LINKS = [
  { href: '/about', label: 'About' },
  { href: '/tags', label: 'Tags' },
  { href: '/photos', label: 'Photos' },
];

const FOCUS =
  'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-canvas';

function isActive(pathname: string | null, href: string) {
  if (!pathname) return false;
  return pathname === href || pathname.startsWith(href + '/');
}

export default function NavLinks() {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const close = useCallback(() => setOpen(false), []);

  // Close on route change.
  useEffect(() => {
    setOpen(false);
  }, [pathname]);

  // Close on Escape and return focus to the menu button.
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false);
        buttonRef.current?.focus();
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open]);

  return (
    <>
      {/* Desktop */}
      <div className="hidden items-center gap-6 md:flex">
        <nav aria-label="Main">
          <ul className="flex items-center gap-6">
            {LINKS.map(({ href, label }) => {
              const active = isActive(pathname, href);
              return (
                <li key={href}>
                  <Link
                    href={href}
                    aria-current={active ? 'page' : undefined}
                    className={`relative inline-flex h-11 items-center rounded-md text-base transition-colors ${FOCUS} ${
                      active ? 'font-semibold text-ink' : 'font-medium text-ink-muted hover:text-accent'
                    }`}
                  >
                    {label}
                    {active && (
                      <span aria-hidden="true" className="absolute inset-x-0 bottom-1 h-0.5 rounded-full bg-accent-solid" />
                    )}
                  </Link>
                </li>
              );
            })}
          </ul>
        </nav>
        <ThemeToggle />
      </div>

      {/* Mobile */}
      <div className="md:hidden">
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
