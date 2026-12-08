# Offline Support

This blog is configured as a Progressive Web App (PWA) that works offline.

## Features

- **Service Worker**: Automatically caches pages, images, fonts, and other assets
- **Offline Viewing**: Once visited, pages can be viewed without an internet connection; after a visit, every post is also saved in the background
- **Installable**: Can be installed on mobile devices and desktop as a standalone app
- **Caching Strategy**:
  - Network-only for same-origin `/api/` requests (the contact and subscribe forms and the contact spam-check question, `GET /api/challenge`; never cached)
  - Network-first for HTML pages (ensures fresh content when online)
  - Stale-while-revalidate for images, fonts, CSS, and JS
  - Cache-first for Google Fonts

## How It Works

1. When you first visit the site, the service worker is registered
2. As you browse, pages and assets are cached automatically, and every post is saved in the background after a page load
3. When offline, the service worker serves cached content
4. When back online, the service worker updates the cache with fresh content

## Installation

Users can install the blog as an app:

- **Mobile (Chrome/Edge)**: Tap the "Add to Home Screen" prompt or menu option
- **Desktop (Chrome/Edge)**: Look for the install icon in the address bar
- **iOS Safari**: Tap Share → "Add to Home Screen"

## Configuration

PWA configuration is in:

- `next.config.js` - Serwist plugin options (service worker source/destination, registration, dev disable)
- `app/sw.ts` - Service worker and runtime caching rules
- `app/lib/offline/core.mjs` - Shared offline constants and helpers used by the service worker and the page components
- `app/offline/page.tsx` - The `/offline` fallback page (with `app/components/offline/SavedPosts.tsx` and `TryAgainButton.tsx`)
- `app/components/offline/OfflineSaver.tsx` - Asks the service worker to save all posts in the background
- `public/manifest.json` - App metadata and icons

## Icons

The PWA requires icons at:

- `/public/images/icon-192.png` - 192x192px
- `/public/images/icon-512.png` - 512x512px

These icons are used for:

- App icon when installed
- Splash screen
- Browser UI elements

## Development

During development (`npm run dev`), the service worker is disabled to avoid caching issues.

The service worker is only active in production builds (`npm run build`).

## Cache Management

The service worker will automatically:

- Cache up to 64 images
- Cache up to 32 JS/CSS/data files
- Keep cached images, JS, CSS and data files for 24 hours (fonts 7 days)
- Google Fonts are cached for 1 year
- Keep up to 128 pages for 30 days from their last use (network-first, 10 s timeout); posts saved in the background are written directly and are not tracked for expiry until visited
- Same-origin `/api/` requests are network-only and come first in the rule list in `app/sw.ts`, so they are never cached or answered from cache; this covers the `/api/confirm` and `/api/unsubscribe` link navigations and the contact form's `GET /api/challenge` question request. The contact and subscribe form calls (`POST /api/contact`, `/api/subscribe`) are not handled by the service worker at all (its rules match GET only), so they also always go to the network. See [Contact and newsletter](contact-and-newsletter.md) for the API
- Other same-origin requests, prefetch (`_rsc`) requests and cross-origin requests are network-first and cached for 24 hours

Page behavior:

- Pages reached through in-app links are cached as you navigate
- Every same-origin page navigation uses the same rule, so `/glossary`, `/scripture` and `/series/*` pages are cached when visited (`/feasts.ics` is not precached)
- The home page (`/`), the search page (`/search`) and the offline page (`/offline`) are cached when the service worker installs (best-effort: a slow or failed fetch is skipped, 10 s limit)
- All posts are saved in the background: after a page load (idle) the page asks the service worker to save every post listed in the search index into the `pages` cache (missing ones only, at most 4 downloads at a time, 15 s timeout each)
- Nothing is saved while the device is offline or Data Saver is on; saving is retried when the connection comes back
- Saved posts that are no longer on the site are removed when saving runs and when the service worker activates after a deploy
- Images are not pre-saved; only images already viewed are cached
- The post licence badge is a text badge ("CC BY-NC-ND 4.0"), not an external image, so it renders offline
- Any `/search?q=...&tag=...` URL, `/search/` and `/search.html` are read and written under one `/search` cache key, so one cached shell serves every query
- The search index (`/search-index.json`) is precached with the build, so searching works offline once the service worker is installed
- After a deploy, the new service worker re-downloads the cached pages in the background (at most 4 at a time) so they stay styled offline; under Data Saver it refreshes only non-post pages (saved posts may keep the old styling until revisited online) and does not download the search index from the network
- The page does not reload when the connection returns
- After a deploy, a page that was already open under the old service worker shows a notice, "A new version of this site is available.", with Reload and Dismiss buttons (bottom-left; not shown on a first visit)
- Caches left by the old next-pwa/Workbox service worker are deleted when the new one activates
- Offline fallback: when `/offline` has been cached (warmed at install, best-effort), a same-origin page that is neither online nor cached shows `/offline` ("You're offline"), keeping the requested URL; if `/offline` is not cached, the browser's own error is shown. It has a "Try again" button (reloads the requested URL), Home and Search links (search works offline), and a list of posts saved on this device. `/offline` is noindex and excluded from the sitemap
- Contact and subscribe forms need the network: the `/contact` page and its status pages are cached like any visited page, but offline the contact form cannot load its spam-check question (it shows "Could not load the spam check — use New question to try again" and Send message stays disabled), and a submission fails and the form shows "You are offline — connect to the internet and try again." (when the browser reports offline) or "Could not send — check your connection or try again later" (contact) / "Could not subscribe — check your connection or try again later" (subscribe) otherwise
- On hosts that redirect `/search` to `/search/`, pages cached on navigation (`cacheOnNavigation` in `next.config.js`) may be stored under the redirected URL rather than the single `/search` key set in `app/sw.ts`

## Testing Offline

1. Build the site: `npm run build`
2. Start the server: `npm start`
3. Visit the site in your browser
4. Open DevTools → Application → Service Workers
5. Check "Offline" to simulate offline mode
6. Navigate the site - it should work without internet
7. Open a page you never visited (and that is not a saved post) - it should show the "You're offline" page listing the posts saved on this device

