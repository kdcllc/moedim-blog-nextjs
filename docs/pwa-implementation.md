# PWA Implementation Summary

## What Was Done

Your blog has been transformed into a **Progressive Web App (PWA)** that works offline and can be installed as a standalone application.

## Changes Made

### 1. Dependencies Added
- **@serwist/next** and **serwist**: Added PWA support with service worker and caching (replaces next-pwa)
- **sharp**: Used for icon generation; a declared devDependency

### 2. Configuration Files

#### `next.config.js` and `app/sw.ts`
- Wrapped with `withSerwist()` configuration (service worker source `app/sw.ts`, output `public/sw.js`)
- Service worker disabled in development mode
- The caching rules live in `app/sw.ts`, not `next.config.js`
- Comprehensive caching strategies implemented:
  - **API calls**: Network-only, listed first (never cached or answered from cache): same-origin `/api/` requests, including the contact form's `GET /api/challenge` question request and the `/api/confirm` and `/api/unsubscribe` link navigations used by the contact and newsletter feature (see [Contact and newsletter](contact-and-newsletter.md))
  - **Google Fonts**: Cache-first (1 year)
  - **Local Fonts**: Stale-while-revalidate (7 days)
  - **Images**: Stale-while-revalidate (24 hours, max 64 entries)
  - **JS/CSS**: Stale-while-revalidate (24 hours, max 32 entries)
  - **JSON/XML**: Stale-while-revalidate (24 hours)
  - **Pages**: Network-first with 10s timeout (max 128 entries, 30 days from last use); `/`, `/search` and `/offline` are also warmed at install (best-effort), and every `/search?...` URL shares one `/search` cache key
  - **Offline fallback**: a same-origin navigation that is neither online nor cached is answered with the cached `/offline` page when it has been cached (it is warmed at install, best-effort; otherwise no fallback is served); the page is noindex and excluded from the sitemap
  - **Background post saving**: after a page load (idle) the page asks the service worker to save every post listed in the search index into the `pages` cache (missing ones only, at most 4 downloads at a time, 15 s timeout each). Nothing is saved while the device is offline or Data Saver is on; saving is retried when the connection returns. Posts removed from the site are deleted from the cache when saving runs and when the service worker activates after a deploy. Posts saved this way are written directly and are not tracked for expiry until visited
  - **Deploy refresh**: on activation, cached pages are re-downloaded at most 4 at a time; under Data Saver only non-post pages are refreshed (saved posts may keep the old styling until revisited online) and the search index is never downloaded from the network
  - **Update notice**: the new service worker takes over open pages immediately (`skipWaiting` and `clientsClaim`); when that happens on a page that was already controlled by a worker, `app/components/UpdateNotice.tsx` (rendered in `app/layout.tsx`) shows "A new version of this site is available." with Reload and Dismiss buttons (not shown on a first visit; announced through a polite live region)

#### `public/manifest.json`
- Created web app manifest with:
  - App name and description
  - Display mode: standalone
  - Theme colors
  - Icon references
  - Start URL

### 3. Component Updates

#### `app/components/Head.tsx`
Added PWA meta tags:
- Application name
- Apple mobile web app settings
- Theme color
- Manifest link
- Apple touch icon

### 4. Build Configuration

#### `.gitignore`
Added entries to exclude generated service worker files:
- `**/public/sw.js`
- `**/public/swe-worker-*.js`
- `**/public/worker-*.js`
- And their source maps

### 5. Icons

Icons are generated from the shofar SVG (`public/images/logo-mark.svg`):
- `icon-192.png` (192x192px)
- `icon-512.png` (512x512px)
- `apple-touch-icon.png` (180x180px)
- `favicon.ico` (16, 32 and 48px)

These icons are used for:
- App icon when installed
- Splash screen
- Browser UI elements

### 6. Scripts

#### `scripts/generate-pwa-icons.js`
Utility script that renders the shofar mark (`public/images/logo-mark.svg`) onto a `#faf7f0` background and always regenerates `icon-192.png`, `icon-512.png`, `apple-touch-icon.png` and `public/favicon.ico`.
Can be run with: `npm run generate-icons`
It needs `sharp`, a declared devDependency (installed by `npm install`); if it is missing the script prints an install hint.

### 7. Documentation

Created comprehensive documentation:
- `docs/offline-support.md` - Complete PWA feature guide
- Updated `README.md` with PWA features and offline support section

## How It Works

### Service Worker
When users visit your blog:
1. Service worker is registered automatically
2. Pages, images, fonts, and assets are cached as they're accessed
3. Pages are fetched from the network first and fall back to cache; static assets load from cache and update in the background
4. When offline, cached content is served seamlessly

### Caching Strategy
- **Network-first**: HTML pages try network first (10 s timeout), fall back to cache; up to 128 pages are kept for 30 days from last use; `/`, `/search` and `/offline` are added to the cache when the service worker installs (best-effort, 10 s race), and `/search-index.json` is precached
- **Stale-while-revalidate**: Images/CSS/JS serve from cache immediately, update in background
- **Cache-first**: Google Fonts load from cache, rarely re-download (local fonts are stale-while-revalidate)

### Installation
Users can install as an app:
- **Mobile**: "Add to Home Screen" prompt
- **Desktop**: Install button in browser address bar
- **iOS**: Share → "Add to Home Screen"

## Testing

### To Test Offline Capability:

1. **Build the production site:**
   ```bash
   npm run build
   ```

2. **Start the production server:**
   ```bash
   npm start
   ```

3. **Test in browser:**
   - Visit http://localhost:3000
   - Open DevTools → Application → Service Workers
   - Check "Offline" to simulate offline mode
   - Navigate the site - it should work without internet!

4. **Test installation:**
   - Look for install icon in address bar
   - Click to install as app
   - App opens in standalone window

### Development Mode
Service worker is **disabled** during development (`npm run dev`) to avoid caching issues while you're working.

## What Happens Next

When you deploy this to production:

1. **First Visit**
   - Service worker registers
   - Assets begin caching
   - App can be installed

2. **Return Visits**
   - Pages are fetched from the network first and served from cache when offline or after the 10 s timeout
   - Static assets (images, JS, CSS) load from cache and update in the background

3. **Offline Use**
   - Every post is saved in the background, plus visited pages, `/`, `/search` and `/offline` (warmed at install)
   - A page that is neither online nor cached shows the `/offline` page ("You're offline") if `/offline` was cached at install (best-effort), keeping the requested URL; it has "Try again", Home and Search links (search works offline) and lists the posts saved on this device
   - Images already viewed, fonts and styles are cached; images are not pre-saved
   - Seamless offline experience

## Files Modified

- `next.config.js` - Serwist plugin configuration
- `package.json` - Added `@serwist/next` and `serwist` dependencies, `sharp` devDependency and generate-icons script
- `.gitignore` - Excluded service worker files
- `app/components/Head.tsx` - Added PWA meta tags
- `app/layout.tsx` - Mounts `OfflineSaver` and `UpdateNotice`
- `app/components/PostLicense.tsx` - Licence badge is a text badge ("CC BY-NC-ND 4.0"), not an external image, so it renders offline
- `app/sw.ts` - NetworkOnly rule for same-origin `/api/` placed first in the caching rules
- `next-sitemap.config.js` - Excludes `/offline` and the six `/contact/<status>` pages from the sitemap
- `README.md` - Added PWA documentation

## Files Created

- `app/sw.ts` - Service worker source (Serwist runtime caching rules, background post saving, offline fallback)
- `app/offline/page.tsx` - `/offline` fallback page (replaces the removed `app/offline.mdx`)
- `app/components/offline/` - `OfflineSaver`, `SavedPosts` and `TryAgainButton` components
- `app/components/UpdateNotice.tsx` - "New version available" notice shown after a deploy
- `app/lib/offline/core.mjs` - Shared helpers for offline saving
- `scripts/offline.test.js` - Offline-reading tests
- `scripts/update-notice.test.js` - Update-notice tests
- `public/manifest.json` - Web app manifest
- `public/images/logo-mark.svg` - Shofar mark used as the icon source
- `public/images/icon-192.png` - PWA icon 192x192
- `public/images/icon-512.png` - PWA icon 512x512
- `public/images/apple-touch-icon.png` - Apple touch icon 180x180
- `scripts/generate-pwa-icons.js` - Icon generator utility
- `docs/offline-support.md` - Comprehensive PWA guide

## Build Artifacts (Auto-generated)

When you run `npm run build`, these files are automatically created:
- `public/sw.js` - Service worker
- `public/swe-worker-*.js` - Serwist helper worker that caches pages reached through in-app links (`cacheOnNavigation`)

`public/search-index.json` is also generated (by `npm run build`, `npm run dev` and `npm run debug`, via `scripts/gen-search-index.js`; it is not a Serwist output) and is precached by the service worker.

These are excluded from git via `.gitignore`.

## Benefits

1. **Offline Access**: Readers can access your blog without internet
2. **Faster Loading**: Cached assets load instantly
3. **Mobile App Feel**: Can be installed and run like a native app
4. **Better Engagement**: App-like experience encourages return visits
5. **Resilience**: Works even with poor/intermittent connection

## Next Steps

1. **Customize Icons**: Icons are generated from `public/images/logo-mark.svg`; edit it and run `npm run generate-icons`
2. **Test Installation**: Try installing on your phone/desktop
3. **Monitor Cache**: Check Application tab in DevTools to see what's cached
4. **Deploy**: Deploy to production to make PWA available to users

## Resources

- [PWA Documentation](https://web.dev/progressive-web-apps/)
- [Serwist Documentation](https://serwist.pages.dev/docs/next/getting-started)
- [Serwist GitHub](https://github.com/serwist/serwist)
- [Offline Support Guide](offline-support.md)

---

Your blog is now a fully functional Progressive Web App! 🎉
