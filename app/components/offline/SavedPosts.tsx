"use client";

import { useEffect, useState } from "react";
import { PAGES_CACHE, SEARCH_INDEX_URL, savedPostsFromCache } from "../../lib/offline/core.mjs";
import type { SavedPost } from "../../lib/offline/core.mjs";

type State = { status: "loading" } | { status: "unsupported" } | { status: "done"; posts: SavedPost[] };

export default function SavedPosts() {
    const [state, setState] = useState<State>({ status: "loading" });

    useEffect(() => {
        let cancelled = false;
        const finish = (next: State) => {
            if (!cancelled) setState(next);
        };
        (async () => {
            try {
                if (typeof caches === "undefined") {
                    finish({ status: "unsupported" });
                    return;
                }
                const cache = await caches.open(PAGES_CACHE);
                const urls = (await cache.keys()).map((request) => request.url);
                let index: unknown = null;
                try {
                    const response = await fetch(SEARCH_INDEX_URL);
                    if (response.ok) index = await response.json();
                } catch {
                    index = null;
                }
                finish({ status: "done", posts: savedPostsFromCache(urls, index, location.origin) });
            } catch {
                finish({ status: "done", posts: [] });
            }
        })();
        return () => {
            cancelled = true;
        };
    }, []);

    if (state.status === "loading") {
        return <p className="text-ink-muted">Checking saved posts…</p>;
    }
    if (state.status === "unsupported") {
        return <p className="text-ink-muted">This browser cannot save posts for offline reading.</p>;
    }
    if (state.posts.length === 0) {
        return <p className="text-ink-muted">No posts are saved on this device yet.</p>;
    }
    return (
        <section aria-labelledby="saved-posts-heading">
            <h2 id="saved-posts-heading" className="font-serif text-2xl font-bold text-ink">
                Saved on this device ({state.posts.length})
            </h2>
            <ul className="mt-4 list-none space-y-2 p-0">
                {state.posts.map((post) => (
                    <li key={post.path}>
                        <a href={post.path} className="inline-block py-1 text-accent underline hover:text-accent-strong">
                            {post.title}
                        </a>
                    </li>
                ))}
            </ul>
        </section>
    );
}
