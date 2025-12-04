"use client";

import Link from "next/link";
import Image from "next/image";
import { useState, useEffect } from "react";
import Logo from "./Logo";

export default function Header() {
  return (
    <header className="py-6">
      <div className="site-container flex items-center justify-between">
        <Logo size={64} />
        <div className="flex items-center gap-6">
          <nav className="nav">
            <Link href="/about" className="text-base font-medium text-stone-300 hover:text-amber-400 transition-colors">About</Link>
            <Link href="/tags" className="text-base font-medium text-stone-300 hover:text-amber-400 transition-colors">Tags</Link>
            <Link href="/photos" className="text-base font-medium text-stone-300 hover:text-amber-400 transition-colors">Photos</Link>
          </nav>
          <ThemeToggle />
        </div>
      </div>
    </header>
  );
}

function ThemeToggle() {
  const [mounted, setMounted] = useState(false);
  const [theme, setTheme] = useState<'light' | 'dark'>('light');

  useEffect(() => {
    setMounted(true);
    // Initialize from localStorage or system preference
    const saved = localStorage.getItem('theme');
    if (saved) {
      setTheme(saved as 'light' | 'dark');
      if (saved === 'dark') {
        document.documentElement.classList.add('dark');
      } else {
        document.documentElement.classList.remove('dark');
      }
      document.documentElement.setAttribute('data-theme', saved);
    } else {
      const prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
      const initial = prefersDark ? 'dark' : 'light';
      setTheme(initial);
      if (initial === 'dark') {
        document.documentElement.classList.add('dark');
      }
      document.documentElement.setAttribute('data-theme', initial);
    }
  }, []);

  const toggleTheme = () => {
    const next = theme === 'dark' ? 'light' : 'dark';
    setTheme(next);
    
    if (next === 'dark') {
      document.documentElement.classList.add('dark');
    } else {
      document.documentElement.classList.remove('dark');
    }
    
    document.documentElement.setAttribute('data-theme', next);
    try { localStorage.setItem('theme', next); } catch {}
  };

  if (!mounted) {
    return (
      <button aria-label="Toggle theme" className="btn" disabled>
        <span className="hidden sm:inline">Theme</span>
        <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="currentColor" className="sm:ml-2 h-5 w-5">
          <path d="M12 3a9 9 0 100 18 9 9 0 000-18z" />
        </svg>
      </button>
    );
  }

  return (
    <button aria-label="Toggle theme" className="btn" onClick={toggleTheme}>
      <span className="hidden sm:inline">Theme</span>
      {theme === 'dark' ? (
        <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="currentColor" className="sm:ml-2 h-5 w-5">
          <path d="M12 3v1m0 16v1m9-9h-1M4 12H3m15.364 6.364l-.707-.707M6.343 6.343l-.707-.707m12.728 0l-.707.707M6.343 17.657l-.707.707M16 12a4 4 0 11-8 0 4 4 0 018 0z" />
        </svg>
      ) : (
        <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="currentColor" className="sm:ml-2 h-5 w-5">
          <path d="M21.752 15.002A9.718 9.718 0 0118 15.75c-5.385 0-9.75-4.365-9.75-9.75 0-1.33.266-2.597.748-3.752A9.753 9.753 0 003 11.25C3 16.635 7.365 21 12.75 21a9.753 9.753 0 009.002-5.998z" />
        </svg>
      )}
    </button>
  );
}