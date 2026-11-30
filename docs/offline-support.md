# Offline Support

This blog is configured as a Progressive Web App (PWA) that works offline.

## Features

- **Service Worker**: Automatically caches pages, images, fonts, and other assets
- **Offline Viewing**: Once visited, pages can be viewed without an internet connection
- **Installable**: Can be installed on mobile devices and desktop as a standalone app
- **Caching Strategy**:
  - Network-first for HTML pages (ensures fresh content when online)
  - Stale-while-revalidate for images, fonts, CSS, and JS
  - Cache-first for Google Fonts

## How It Works

1. When you first visit the site, the service worker is registered
2. As you browse, pages and assets are cached automatically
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
- Keep up to 64 visited pages for 30 days from their last use (network-first, 10 s timeout)
- Other same-origin requests, prefetch (`_rsc`) requests and cross-origin requests are network-first and cached for 24 hours

Page behavior:

- Pages reached through in-app links are cached as you navigate
- The home page (`/`) and the search page (`/search`) are cached when the service worker installs (best-effort: a slow or failed fetch is skipped)
- Any `/search?q=...&tag=...` URL, `/search/` and `/search.html` are read and written under one `/search` cache key, so one cached shell serves every query
- The search index (`/search-index.json`) is precached with the build, so searching works offline once the service worker is installed
- After a deploy, the new service worker re-downloads the cached pages in the background so they stay styled offline
- The page does not reload when the connection returns
- Caches left by the old next-pwa/Workbox service worker are deleted when the new one activates
- There is no offline fallback page: apart from `/` and `/search` (cached at install), a page you never visited shows the browser's error page when offline
- On hosts that redirect `/search` to `/search/`, pages cached on navigation (`cacheOnNavigation` in `next.config.js`) may be stored under the redirected URL rather than the single `/search` key set in `app/sw.ts`

## Testing Offline

1. Build the site: `npm run build`
2. Start the server: `npm start`
3. Visit the site in your browser
4. Open DevTools → Application → Service Workers
5. Check "Offline" to simulate offline mode
6. Navigate the site - it should work without internet

