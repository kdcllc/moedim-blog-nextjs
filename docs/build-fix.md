# Build Fix Summary

> **Update (2026-11-30):** `next-pwa` has since been replaced by Serwist (`@serwist/next` and `serwist`; service worker source in `app/sw.ts`, configured in `next.config.js`). `--webpack` is still required because Serwist's integration is a webpack plugin, so `npm run build` is now `node ./scripts/gen-rss.js && node ./scripts/gen-llms.js && node ./scripts/gen-search-index.js && next build --webpack` (followed by the `postbuild` sitemap step). The rest of this document is the historical record of the original fix; where it mentions `next-pwa` or Workbox, it describes the original setup.

## Issue
The initial build failed with Next.js 16 because `next-pwa` uses webpack configuration, but Next.js 16 defaults to Turbopack.

## Solution
Updated the build script to explicitly use webpack mode, which is compatible with `next-pwa`.

## Changes Made

### 1. package.json
```json
"build": "node ./scripts/gen-rss.js && next build --webpack"
```
Added `--webpack` flag to force webpack mode instead of Turbopack.

### 2. next.config.js
Removed invalid `experimental.turbo` configuration and added clarifying comment.

## Build Status
✅ **Build now succeeds** with webpack mode
✅ **Service worker generated**: `/public/sw.js` (8.9 KB at the time of the original fix)
✅ **Workbox runtime generated** (original `next-pwa` build): `/public/workbox-00a24876.js` (22 KB). With Serwist the build generates `/public/sw.js` and `/public/swe-worker-<hash>.js` instead (both gitignored)
✅ **PWA icons present**: `icon-192.png` and `icon-512.png`
✅ **Manifest served**: `/manifest.json` accessible

## Verification

The production server is running and serving:
- Main site at http://localhost:3000
- Service worker at `/sw.js`
- Web manifest at `/manifest.json`
- PWA icons at `/images/icon-192.png` and `/images/icon-512.png`

## Why Webpack Instead of Turbopack?

Next.js 16 introduced Turbopack as the default bundler, but:
- `next-pwa` is a webpack plugin
- Turbopack doesn't yet support webpack plugins
- Using `--webpack` flag maintains compatibility

This was a temporary solution until either (as of the 2026-11-30 note, Serwist's webpack plugin keeps `--webpack` in place):
1. `next-pwa` adds Turbopack support, or
2. An alternative PWA solution for Turbopack becomes available

## Performance Impact

Webpack mode is slightly slower than Turbopack but:
- Build still completes in ~8-10 seconds
- No runtime performance difference
- Service worker caching improves load times significantly

## Next Steps

1. ✅ Build works with `npm run build`
2. ✅ Production server works with `npm start`
3. ✅ PWA features fully functional
4. Ready to deploy to production

## Testing Checklist

- [x] Build completes without errors
- [x] Service worker generated
- [x] Manifest accessible
- [x] Icons served correctly
- [x] Development mode still works (`npm run dev`)
- [x] Production mode works (`npm start`)

Your blog is now fully PWA-enabled and builds successfully! 🎉
