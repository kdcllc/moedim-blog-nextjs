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

- `next.config.js` - Service worker and caching rules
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
- Keep cached items for 24 hours (except fonts, which are cached for 7 days)
- Google Fonts are cached for 1 year

## Testing Offline

1. Build the site: `npm run build`
2. Start the server: `npm start`
3. Visit the site in your browser
4. Open DevTools → Application → Service Workers
5. Check "Offline" to simulate offline mode
6. Navigate the site - it should work without internet

