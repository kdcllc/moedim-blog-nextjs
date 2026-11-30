/// <reference lib="esnext" />
/// <reference lib="webworker" />
import { CacheFirst, ExpirationPlugin, NetworkFirst, Serwist, StaleWhileRevalidate } from "serwist";
import type { PrecacheEntry, SerwistGlobalConfig } from "serwist";

declare global {
    interface WorkerGlobalScope extends SerwistGlobalConfig {
        __SW_MANIFEST: (PrecacheEntry | string)[] | undefined;
    }
}

declare const self: ServiceWorkerGlobalScope;

const DAY = 24 * 60 * 60;

const expiration = (maxEntries: number, maxAgeSeconds: number) =>
    new ExpirationPlugin({ maxEntries, maxAgeSeconds });

const serwist = new Serwist({
    precacheEntries: self.__SW_MANIFEST,
    skipWaiting: true,
    clientsClaim: true,
    navigationPreload: false,
    runtimeCaching: [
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
                    new ExpirationPlugin({ maxEntries: 64, maxAgeSeconds: 30 * DAY, maxAgeFrom: "last-used" }),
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
    const refresh = caches.open("pages").then(async (cache) => {
        const requests = await cache.keys();
        await Promise.all(
            requests.map(async (req) => {
                try {
                    const res = await fetch(req.url, { cache: "no-store", signal: typeof AbortSignal.timeout === "function" ? AbortSignal.timeout(15000) : undefined });
                    if (res.ok) await cache.put(req, res);
                } catch {
                    // keep the old entry
                }
            })
        );
    });
    void refresh.catch(() => {});
});

// Warm the "pages" cache with "/" and "/search" so the home page and the search shell work offline even if never visited under SW control.
self.addEventListener("install", (event) => {
    event.waitUntil(
        Promise.race([
            caches.open("pages").then((c) => Promise.allSettled([c.add("/"), c.add("/search")])),
            new Promise<void>((r) => setTimeout(r, 10000)),
        ]).catch(() => {})
    );
});

serwist.addEventListeners();
