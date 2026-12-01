"use client";

import { useEffect, useRef, useState } from "react";
import { TOC_MIN } from "../lib/toc/constants.mjs";

type Entry = { depth: 2 | 3; text: string; id: string };

const FOCUS =
    "rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-canvas";
const LINK = `block break-words py-0.5 underline-offset-2 hover:text-ink hover:underline ${FOCUS}`;
// Share of the viewport height above which a heading counts as "passed".
const ACTIVE_LINE = 0.3;
const WIDE_QUERY = "(min-width: 1280px)";

function TocList({ entries, activeId }: { entries: Entry[]; activeId: string | null }) {
    return (
        <ol className="space-y-1 text-sm">
            {entries.map((entry) => {
                const active = entry.id === activeId;
                return (
                    <li key={entry.id} className={entry.depth === 3 ? "pl-4" : undefined}>
                        <a
                            href={`#${entry.id}`}
                            aria-current={active ? "location" : undefined}
                            className={`${LINK} ${active ? "font-semibold text-accent" : "text-ink-muted"}`}
                        >
                            {entry.text}
                        </a>
                    </li>
                );
            })}
        </ol>
    );
}

function useActiveId(entries: Entry[], enabled: boolean, navRef: React.RefObject<HTMLElement | null>): string | null {
    const [activeId, setActiveId] = useState<string | null>(null);
    // Unknown until mounted, so the server and first client render match.
    const [wide, setWide] = useState(false);

    useEffect(() => {
        if (!enabled || typeof window.matchMedia !== "function") return;
        const mql = window.matchMedia(WIDE_QUERY);
        const sync = () => setWide(mql.matches);
        sync();
        mql.addEventListener("change", sync);
        return () => mql.removeEventListener("change", sync);
    }, [enabled]);

    useEffect(() => {
        if (!enabled || !wide || typeof IntersectionObserver === "undefined") return;
        if (navRef.current && navRef.current.offsetParent === null) return;
        const elements = entries
            .map((entry) => document.getElementById(entry.id))
            .filter((el): el is HTMLElement => el !== null);
        if (elements.length === 0) return;

        // The last heading above the active line is the current section.
        const update = () => {
            const line = window.innerHeight * ACTIVE_LINE;
            let current: string | null = null;
            for (const el of elements) {
                if (el.getBoundingClientRect().top <= line) current = el.id;
                else break;
            }
            setActiveId(current);
        };

        const observer = new IntersectionObserver(update, {
            rootMargin: `0px 0px -${Math.round((1 - ACTIVE_LINE) * 100)}% 0px`,
            threshold: [0, 1],
        });
        elements.forEach((el) => observer.observe(el));
        update();
        return () => observer.disconnect();
    }, [entries, enabled, wide, navRef]);

    return activeId;
}

export default function TableOfContents({
    entries,
    variant,
}: {
    entries: Entry[];
    variant: "inline" | "sidebar";
}) {
    const navRef = useRef<HTMLElement>(null);
    const activeId = useActiveId(entries, variant === "sidebar" && entries.length >= TOC_MIN, navRef);

    if (entries.length < TOC_MIN) return null;

    if (variant === "inline") {
        return (
            <details data-print="hide" className="card mx-auto mb-8 max-w-[43rem] p-4 text-sm xl:hidden">
                <summary className={`cursor-pointer font-medium text-ink-muted hover:text-ink ${FOCUS}`}>On this page</summary>
                <nav aria-label="On this page" className="mt-3">
                    <TocList entries={entries} activeId={null} />
                </nav>
            </details>
        );
    }

    return (
        <nav
            ref={navRef}
            aria-label="On this page"
            data-print="hide"
            className="hidden xl:block sticky top-24 max-h-[calc(100vh-8rem)] overflow-y-auto p-1"
        >
            <p className="mb-2 text-sm font-medium uppercase tracking-widest text-ink-subtle">On this page</p>
            <TocList entries={entries} activeId={activeId} />
        </nav>
    );
}
