/// <reference lib="esnext" />
/// <reference lib="webworker" />
import { CacheFirst, ExpirationPlugin, NetworkFirst, NetworkOnly, Serwist, StaleWhileRevalidate } from "serwist";
import type { PrecacheEntry, SerwistGlobalConfig } from "serwist";
import {
    OFFLINE_URL,
    PAGES_CACHE,
    SAVE_CONCURRENCY,
    SEARCH_INDEX_URL,
    isSavePostsMessage,
    missingPostUrls,
    postsFromIndex,
    postPathFromCacheKey,
    shouldSavePosts,
    stalePostKeys,
} from "./lib/offline/core.mjs";

declare global {
    interface WorkerGlobalScope extends SerwistGlobalConfig {
        __SW_MANIFEST: (PrecacheEntry | string)[] | undefined;
    }
}

declare const self: ServiceWorkerGlobalScope;

const DAY = 24 * 60 * 60;

// navigator.connection is not in the TS libs; read it through a narrow type (absent in some browsers).
const saveDataRequested = (): boolean | undefined =>
    (self.navigator as WorkerNavigator & { connection?: { saveData?: boolean } } | undefined)?.connection?.saveData;

// onLine is read through a narrow type: absent in some workers.
const reportsOffline = (): boolean =>
    (self.navigator as (WorkerNavigator & { onLine?: boolean }) | undefined)?.onLine === false;

const expiration = (maxEntries: number, maxAgeSeconds: number) =>
    new ExpirationPlugin({ maxEntries, maxAgeSeconds });

const serwist = new Serwist({
    precacheEntries: self.__SW_MANIFEST,
    skipWaiting: true,
    clientsClaim: true,
    navigationPreload: false,
    runtimeCaching: [
        {
            // API calls and the /api/confirm and /api/unsubscribe link navigations are never cached or answered from cache.
            matcher: ({ url, sameOrigin }) => sameOrigin && url.pathname.startsWith("/api/"),
            handler: new NetworkOnly(),
        },
        {
            matcher: /^https:\/\/fonts\.(?:googleapis|gstatic)\.com\/.*/i,
            handler: new CacheFirst({ cacheName: "google-fonts", plugins: [expiration(4, 365 * DAY)] }),
        },
        {
            matcher: /\.(?:eot|otf|ttc|ttf|woff|woff2|font.css)$/i,
            handler: new StaleWhileRevalidate({ cacheName: "static-font-assets", plugins: [expiration(4, 7 * DAY)] }),
        },
        {
            matcher: /\.(?:jpg|jpeg|gif|png|svg|ico|webp)$/i,
            handler: new StaleWhileRevalidate({ cacheName: "static-image-assets", plugins: [expiration(64, DAY)] }),
        },
        {
            matcher: /\.(?:js)$/i,
            handler: new StaleWhileRevalidate({ cacheName: "static-js-assets", plugins: [expiration(32, DAY)] }),
        },
        {
            matcher: /\.(?:css|less)$/i,
            handler: new StaleWhileRevalidate({ cacheName: "static-style-assets", plugins: [expiration(32, DAY)] }),
        },
        {
            matcher: /\.(?:json|xml)$/i,
            handler: new StaleWhileRevalidate({ cacheName: "static-data-assets", plugins: [expiration(32, DAY)] }),
        },
        {
            matcher: /\/_next\/data\/.+\/.+\.json$/i,
            handler: new StaleWhileRevalidate({ cacheName: "next-data", plugins: [expiration(32, DAY)] }),
        },
        {
            matcher: ({ request, sameOrigin }) => sameOrigin && request.mode === "navigate",
            handler: new NetworkFirst({
                cacheName: "pages",
                plugins: [
                    new ExpirationPlugin({ maxEntries: 128, maxAgeSeconds: 30 * DAY, maxAgeFrom: "last-used" }),
                    {
                        // /search?q=...&tag=... is one client-rendered shell: read and write it under the bare "/search" key.
                        cacheKeyWillBeUsed: async ({ request }) => {
                            const u = new URL(request.url);
                            if (u.origin === self.location.origin && (u.pathname === "/search" || u.pathname === "/search/" || u.pathname === "/search.html")) {
                                return new Request(u.origin + "/search");
                            }
                            return request;
                        },
                    },
                    {
                        // A redirected response cannot be used for a navigation; rebuild it without the flag.
                        cachedResponseWillBeUsed: async ({ cachedResponse }) =>
                            cachedResponse?.redirected
                                ? new Response(await cachedResponse.blob(), {
                                      status: cachedResponse.status,
                                      statusText: cachedResponse.statusText,
                                      headers: cachedResponse.headers,
                                  })
                                : cachedResponse,
                    },
                    {
                        // No network and no cached copy: answer a navigation with the cached /offline page (cache only, so it cannot loop).
                        handlerDidError: async ({ request }) => {
                            if (request.mode !== "navigate") return undefined;
                            const cache = await caches.open(PAGES_CACHE);
                            const cached = await cache.match(OFFLINE_URL);
                            if (!cached) return undefined;
                            return cached.redirected
                                ? new Response(await cached.blob(), {
                                      status: cached.status,
                                      statusText: cached.statusText,
                                      headers: cached.headers,
                                  })
                                : cached;
                        },
                    },
                ],
                networkTimeoutSeconds: 10,
            }),
        },
        {
            // Next 16 RSC prefetches get their own cache so they cannot evict pages.
            matcher: ({ url, sameOrigin }) => sameOrigin && url.searchParams.has("_rsc"),
            handler: new NetworkFirst({ cacheName: "pages-rsc", plugins: [expiration(128, DAY)] }),
        },
        {
            matcher: ({ sameOrigin }) => !sameOrigin,
            handler: new NetworkFirst({ cacheName: "cross-origin", plugins: [expiration(32, DAY)] }),
        },
        {
            matcher: ({ sameOrigin }) => sameOrigin,
            handler: new NetworkFirst({
                cacheName: "others",
                plugins: [expiration(32, DAY)],
                networkTimeoutSeconds: 10,
            }),
        },
    ],
});

// Remove caches left behind by the previous next-pwa/Workbox service worker.
self.addEventListener("activate", (event) => {
    // next-pwa's Workbox expiration plugin left an IndexedDB behind; never let cleanup break activation.
    try {
        self.indexedDB?.deleteDatabase("workbox-expiration");
    } catch {
        // ignore
    }
    event.waitUntil(
        caches.keys().then((names) =>
            Promise.all(
                names
                    .filter((n) => n.startsWith("workbox-precache") || n.startsWith("next-pwa") || n === "start-url")
                    .map((n) => caches.delete(n))
            )
        )
    );
});

// A new deploy renames hashed CSS/JS; refresh cached pages on activation so they link the new assets offline.
// Fire-and-forget (no waitUntil): holding activation would stall navigations.
self.addEventListener("activate", () => { // pages-refresh
    const skipPosts = !shouldSavePosts({ saveData: saveDataRequested() });
    const refresh = caches.open("pages").then(async (cache) => {
        let all = await cache.keys();
        const index = await readIndex(!skipPosts);
        if (index !== null) {
            const stale = new Set(stalePostKeys(all.map((r) => r.url), index, self.location.origin));
            await Promise.all(all.filter((r) => stale.has(r.url)).map((r) => cache.delete(r).catch(() => false)));
            all = all.filter((r) => !stale.has(r.url));
        }
        const queue = skipPosts ? all.filter((req) => postPathFromCacheKey(req.url, self.location.origin) === null) : all;
        let next = 0;
        const worker = async () => {
            while (next < queue.length) {
                const req = queue[next++];
                try {
                    const res = await fetch(req.url, { cache: "no-store", signal: typeof AbortSignal.timeout === "function" ? AbortSignal.timeout(15000) : undefined });
                    if (res.ok) await cache.put(req, res);
                } catch {
                    // keep the old entry
                }
            }
        };
        await Promise.all(Array.from({ length: Math.min(SAVE_CONCURRENCY, queue.length) }, worker));
    });
    void refresh.catch(() => {});
});

// Warm the "pages" cache with "/", "/search" and "/offline" so the home page, the search shell and the offline fallback work offline even if never visited under SW control.
self.addEventListener("install", (event) => {
    event.waitUntil(
        Promise.race([
            caches.open("pages").then((c) => Promise.allSettled([c.add("/"), c.add("/search"), c.add(OFFLINE_URL)])),
            new Promise<void>((r) => setTimeout(r, 10000)),
        ]).catch(() => {})
    );
});

let saving: Promise<void> | null = null;

// Reads the search index: precache first, then the network (only when allowNetwork); null when unreadable.
async function readIndex(allowNetwork = true): Promise<unknown | null> {
    try {
        const res = await serwist.matchPrecache(SEARCH_INDEX_URL);
        if (res && res.ok) return await res.json();
    } catch {
        // fall back to the network
    }
    if (!allowNetwork) return null;
    try {
        const res = await fetch(SEARCH_INDEX_URL, { signal: typeof AbortSignal.timeout === "function" ? AbortSignal.timeout(15000) : undefined });
        if (res.ok) return await res.json();
    } catch {
        // unreadable
    }
    return null;
}

// Save every post into the "pages" cache (missing ones only) and drop saved posts that left the site. Never throws.
async function savePosts(): Promise<void> {
    try {
        if (reportsOffline()) return;
        if (!shouldSavePosts({ saveData: saveDataRequested() })) return;
        const origin = self.location.origin;
        const index = await readIndex();
        if (index === null) return;
        const cache = await caches.open(PAGES_CACHE);
        const keys = (await cache.keys()).map((r) => r.url);
        for (const stale of stalePostKeys(keys, index, origin)) {
            await cache.delete(stale).catch(() => false);
        }
        const missing = missingPostUrls(postsFromIndex(index).map((p) => p.url), (await cache.keys()).map((r) => r.url), origin);
        let next = 0;
        const worker = async () => {
            while (next < missing.length) {
                const path = missing[next++];
                try {
                    const res = await fetch(origin + path, {
                        signal: typeof AbortSignal.timeout === "function" ? AbortSignal.timeout(15000) : undefined,
                    });
                    if (!res.ok) continue;
                    const body = res.redirected
                        ? new Response(await res.blob(), { status: res.status, statusText: res.statusText, headers: res.headers })
                        : res;
                    await cache.put(new Request(origin + path), body);
                } catch {
                    // skip this post
                }
            }
        };
        await Promise.all(Array.from({ length: Math.min(SAVE_CONCURRENCY, missing.length) }, worker));
    } catch {
        // never throw
    }
}

self.addEventListener("message", (event) => {
    if (!isSavePostsMessage(event.data)) return;
    event.waitUntil((saving ??= savePosts().finally(() => { saving = null; })));
});

serwist.addEventListeners();
