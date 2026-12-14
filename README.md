# Moedim.dev — Blog

A modern Next.js blog focused on perspectives on Faith, History, and Life, with essays and photos about Judaism, Israel, and reflections worth sharing.

## ✨ Features

- **Progressive Web App (PWA)**: Works offline and can be installed as an app
- **Light / Dark / System Theme**: Jerusalem stone-inspired color palette with warm amber accents; a three-way toggle saves the choice in `localStorage` (key `theme`), System follows the OS live, and a pre-paint script avoids a flash
- **Cover Images**: Support for article cover images in post cards and article pages
- **Reading Time**: Automatic calculation of estimated reading time (based on 200 WPM)
- **Latest posts on the home page**: four layouts (Magazine as the default, Grid, List and Compact) chosen with a switcher; the choice is saved in `localStorage` under `post-view` and applied before paint through the `data-post-view` attribute on `<html>`. Posts are listed 5 per page with a numbered pager (Previous / Next); pages `/page/2` … `/page/N` are static, each with its own title and canonical URL, and `/page/1` redirects (301) to `/`. The hero shows the article count and the last-updated date
- **Responsive Design**: Mobile-first design with Tailwind CSS
- **MDX Support**: Write articles in Markdown with frontmatter metadata
- **Static Export**: Fully static site generation for optimal performance
- **Analytics**: Integrated Microsoft Clarity for visitor tracking
- **SEO Optimized**: Automatic sitemap and RSS feed generation; post URLs in the sitemap carry the post's date as `<lastmod>`; `robots.txt` explicitly allows 16 AI crawlers; a generated `/llms.txt` indexes the site for AI tools; unknown URLs return a real 404; legacy post URLs and tag pages get generated 301 redirects, and fonts and font media are served with `X-Robots-Tag: noindex`; search-console verification tags and IndexNow submission are wired into the build and deploy (see [Search engines and AI crawlers](#search-engines-and-ai-crawlers))
- **Search and sharing**: the home page, the `/page/N` pages, posts, series pages and the About, Contact, Feasts, Apps, Glossary, Photos, Scripture and Search pages publish a canonical URL and Open Graph and Twitter card metadata; posts, series pages, the home page, the About page, the Contact page and the Apps page also publish schema.org JSON-LD (posts: `BlogPosting` and breadcrumbs; series pages: breadcrumbs; the home page: `WebSite`; the About page: `AboutPage`; the Contact page: `ContactPage`; the Apps page: an `ItemList` of `WebApplication` entries). A post's share image is its generated card (`/posts/<slug>/og.png`, 1200×630, shown as a large card) and its `description` the share text; the post's `coverImage` is listed in the structured data after the card. The site origin is `https://moedim.dev`, or `SITE_URL` when set at build time
- **Offline Full-Text Search**: `/search` searches every post (with its tags) and the About, Contact and Photos pages in the browser using a prebuilt index; open it from the header with Ctrl/⌘+K or `/`. Typo tolerance applies to words of 5+ characters
- **Feast Calendar**: `/feasts` lists the next 12 feast occurrences (the Leviticus 23 appointed times plus Hanukkah and Purim) in one chronological list, with Israel dates, the sundown start (the Passover Seder is the evening of Passover's date), Scripture and links to related posts. Dates are computed in the browser from today's date, so the page works offline once visited; it is linked as "Feasts" in the header and is in the sitemap. It links to `/feasts.ics`, an iCalendar file generated at build time with every feast from the build year −1 to +10 as all-day events on the Israel dates ("Begins at sundown on …"; Passover: "Seder at sundown on …"); it is served as `text/calendar` and excluded from the sitemap
- **Read next**: each post shows up to three related posts above its previous/next links, ranked by shared tags (rarer tags count more), then nearest date, and filled with the newest posts when too few share a tag; the post and the previous/next links shown on the page are excluded
- **Series**: posts that set `series` in their frontmatter show a series box under the header ("Part N of M", a link to the series page, an "All parts" list and previous/next part). `/series/<slug>` lists a series' parts in reading order, and the bottom previous/next links on a series post follow the series ("Previous part" / "Next part"), falling back to the chronological neighbour at the first and last part. Parts are ordered by post date
- **Scripture links**: Bible references in post text (e.g. "Leviticus 23:5", "Jer. 31:31", "1 Cor 5:7–8") link to the Hebrew Bible Reader (https://bible.moedim.dev) in the path form `https://bible.moedim.dev/<Book>/<chapter>[/<verses>]`, for example `/Leviticus/23/5`. A verse range or a same-chapter verse list is kept in the link (`1 Cor 5:7–8` → `/1-Corinthians/5/7-8`; `Rom 8:28, 31-39` → `/Romans/8/28,31-39`), and a chapter range links to its first chapter. Apocrypha references (1–4 Maccabees, Tobit, Judith, Wisdom of Solomon, Sirach, Baruch and the rest of the 17 NRSVue books the site recognizes; Psalm 151 is not linked) link to Bible Gateway (NRSVue) instead, because the Hebrew Bible Reader has no Apocrypha; their link title reads "Read <ref> on Bible Gateway". Links open in a new tab; abbreviations are linked only when a verse follows, single-word Apocrypha names and abbreviations need chapter:verse (so "Baruch Hashem" is not linked), except that in a one-chapter book a bare number after an abbreviation or a multi-word name is a verse (`Sus 45` links Susanna 1:45), and nothing inside headings, links or code is linked. The Scripture references on `/feasts` are linked too, at build time: the page passes finished links to the client list, so no lookbehind regex ships to browsers.
- **Glossary**: `/glossary` lists 20 Hebrew and Messianic terms A–Z, each with a definition (and its Hebrew where it has one); the first use of each term in a post links to its entry (dotted underline, the definition as a tooltip). It is linked as "Glossary" in the footer
- **Scripture index**: `/scripture` lists every Bible passage cited in the posts, by book and chapter, with a link to the chapter in the Hebrew Bible Reader (https://bible.moedim.dev) and to each post that cites it; it is generated at build time from the Scripture references in the post text. It is linked as "Scripture index" in the footer. When posts cite any Apocrypha, `/scripture` ends with an "Apocrypha" section after the canonical books (with the note "Not part of the Hebrew Bible"; its chapter links open Bible Gateway (NRSVue) in a new tab) and the Books nav has an "Apocrypha" item
- **Table of contents and linkable headings**: every markdown heading in a post gets a unique id (a slug of its text, with `-2`, `-3` added to repeats), and h2–h4 headings show a "#" link to the section on hover and keyboard focus. A post with 3 or more h2/h3 headings shows an "On this page" table of contents: a collapsible box above the post text (closed by default) below the `xl` breakpoint, and a sticky sidebar beside the text at `xl` and wider that highlights the section being read
- **Share cards**: every post has a generated 1200×630 PNG card at `/posts/<slug>/og.png` (built at build time by a route handler using `next/og`). It shows "Moedim.dev", the post title, the series name when there is one, and the date, and is the post's Open Graph and Twitter image. The card URLs are excluded from the sitemap
- **Word studies**: `/words` lists every Strong's number cited in the posts (Hebrew, then Greek, each sorted by number), and `/words/<id>` (for example `/words/h1285`) shows the lemma, transliteration, gloss, a Blue Letter Bible lexicon link and the posts that cite it, with a line "Strong's X is cited in N post(s) on Moedim.dev." and a meta description built from the transliteration, lemma, Strong's number, gloss and citation count, plus the citing post titles when at most three posts cite the word (at most 160 characters). Strong's numbers in post text (such as `H6944`) link to their page; nothing inside headings, links or code is linked. The pages are built from the posts at build time, so a number in a new post gets a page on the next build; a number without a curated entry shows "No definition yet". It is linked as "Word studies" in the footer
- **Print / save as PDF**: a "Print or save as PDF" button near a post's date and reading time opens the browser's print dialog (saving as PDF is the browser's own). The printed post omits the header, footer, table of contents, related posts, previous/next links, series navigation, tags, the buttons and the update notice; it prints black on white in the serif font with a "moedim.dev/posts/<slug>" line, and external links print with their URL after them
- **Update notice**: when a new deploy's service worker takes control of a page that is already open, a notice "A new version of this site is available." with Reload and Dismiss buttons appears at the bottom left; it does not appear on a first visit
- **Companion apps**: `/apps` (linked as "Apps" in the header nav) introduces the Hebrew Bible Reader (https://bible.moedim.dev), The Story of Hanukkah (https://hanukkah.moedim.dev) and Shoresh (https://shoresh.moedim.dev), one card each with a screenshot (`public/images/apps/<id>.webp`) and an outbound link, and publishes `WebApplication` JSON-LD. The footer links all three apps, the two Hanukkah posts show a "Companion app" box, the two posts that show the Shoresh box are `shoresh-hebrew-word-roots` and `principles-for-the-study-of-the-bible-word-study`, and the Hanukkah card on `/feasts` links the picture book. The apps come from one registry, `app/lib/apps/apps.mjs`. To add or refresh an app picture, save a 1280x800 WebP at `public/images/apps/<id>.webp` and set the app's alt text in the registry, which builds the `image` field (path, size and alt text) from the app's id
- **Contact & newsletter**: `/contact` (linked as "Contact" in the header nav and the footer, at the end of `/about`, and in a prompt under every post) has a contact form with a topic list and a math spam check (a small addition question answered before sending; it needs JavaScript), a newsletter subscribe form (`#subscribe`) and a privacy note; six `noindex` status pages at `/contact/<status>` (excluded from the sitemap) show the outcome of a submission or an email link. The forms use an Azure Functions API in `api/` (`GET /api/challenge`, `POST /api/contact`, `POST /api/subscribe`; the email links open `GET /api/confirm` and `GET /api/unsubscribe`, which also accepts a one-click `POST`) that sends email through Azure Communication Services, keeps data in Table Storage, and uses a honeypot, the math check and a rate limit. A scheduled workflow emails subscribers about new posts. Setup: [docs/contact-and-newsletter.md](docs/contact-and-newsletter.md)
- **Typography**: Enhanced readability with 18px base font and prose styling; self-hosted Inter (sans) and Source Serif 4 (serif) fonts

## 📱 Offline Support

This blog is a **Progressive Web App** that works offline:

- Once visited, pages are cached and available offline (pages reached through in-app links are cached too: up to 128 pages, kept 30 days from last use; posts saved in the background are not tracked for expiry until visited)
- Can be installed on mobile and desktop as a standalone app
- Service worker automatically caches pages, images, fonts, and assets
- Smart caching strategy ensures fresh content when online: pages are fetched from the network first (10 s timeout) and fall back to the cache; images, scripts, styles and data refresh in the background (kept 24 hours)
- After a deploy the new service worker re-downloads cached pages in the background (at most 4 at a time) so they stay styled offline; under Data Saver it refreshes only non-post pages, so saved posts may keep the old styling until revisited online; the page does not reload when the connection returns
- The home page, `/search` and `/offline` are cached when the service worker installs (best-effort); any search query (`/search?q=...&tag=...`) is served from one cached `/search` shell, and the search index is precached
- All posts are saved in the background: after a page load (when idle) the page asks the service worker to save every post in the search index (missing ones only, at most 4 downloads at a time, 15 s timeout each). Nothing is saved while the device is offline or Data Saver is on; saving is retried when the connection comes back. Saved posts that are no longer on the site are removed when saving runs and when the service worker activates after a deploy
- Once `/offline` has been cached (it is cached when the service worker installs, best-effort), a page that is neither online nor cached shows the `/offline` page ("You're offline") at the requested URL, with "Try again", Home and Search links and a list of the posts saved on this device; it is `noindex` and excluded from the sitemap
- Images are not pre-saved: only images you have already viewed are cached. The post licence badge is a text badge ("CC BY-NC-ND 4.0"), so it renders offline
- Same-origin `/api/` requests (the contact and newsletter API) are never cached: the service worker sends them straight to the network
- The service worker is generated at build time from `app/sw.ts`; `npm run dev` has no service worker

For more details, see [docs/offline-support.md](docs/offline-support.md).

**Note**: The PWA icons are committed to the repository. To regenerate them, run `npm run generate-icons`: it renders `public/images/logo-mark.svg` onto `#faf7f0` and rewrites `public/images/icon-192.png`, `public/images/icon-512.png`, `public/images/apple-touch-icon.png` and `public/favicon.ico`. The script needs `sharp`, a declared devDependency (installed by `npm install`); it prints an install hint if it is missing.

## 🚀 Tech Stack

- **Framework**: Next.js 16.5.0 (React 19.3.1)
- **PWA**: Serwist (`@serwist/next`) for offline support
- **Styling**: Tailwind CSS 3.4.19 with Typography plugin
- **Content**: Markdown with gray-matter frontmatter parsing
- **Analytics**: @microsoft/clarity npm package
- **TypeScript**: 5.9.3
- **Deployment**: Azure Static Web Apps (GitHub Actions; SWA CLI as manual fallback)

## 📝 Writing Articles

Create a new `.md` file in the `posts/` directory with frontmatter:

```markdown
---
title: Your Article Title
date: 2023/6/19
description: A short summary of the post, 50 to 160 characters, shown on the post card and when shared
subtitle: Optional subtitle
tag: tags, separated, by commas
author: Moedim.dev
coverImage: /images/your-image.jpg
series: Optional Series Name
draft: true # Optional; keeps the post unpublished, remove it to publish
---

Your article content in markdown...
```

### Frontmatter Fields

- `title` (required): Article title
- `date` (required): Publication date (format: YYYY/M/D; keep this form, because an unquoted ISO date such as `2023-06-19` is parsed as a date object and the published date is then missing from the share metadata)
- `description` (required): Brief description shown on post cards; also the text used when the post is shared. Tests require 50–160 characters
- `subtitle` (optional): Subtitle displayed below title
- `tag` (optional): Comma-separated tags
- `author` (required): Author name; tests fail when it is blank or "You" or "Imported". Posts use `author: Moedim.dev`
- `coverImage` (optional): Path to cover image (e.g., `/images/photo.jpg`); shown on the post page and listed in the post's structured data after the generated share card (it is no longer the share image)
- `series` (optional): Series name; posts with the same name form a series, ordered by post date
- `draft` (optional): `draft: true` (the YAML boolean, or the string "true" in any case) marks the post as an unpublished draft; absent or any other value means published. Drafts are left out of every output in every environment, including `next dev` (there is no preview mode): post pages, home and paging, tags, series, feasts, related posts, the RSS feed, `llms.txt`, the search index, the sitemap, share cards and the newsletter. To publish, remove `draft: true`, set the real `date`, add the slug to the feast's `postSlugs` in `app/lib/feasts/calendar.mjs` when it is a feast post, run `npm run build` and commit the regenerated `public/feed.xml` and `public/sitemap*.xml`. The full checklist is in [docs/content-roadmap.md](docs/content-roadmap.md).

See [docs/content-roadmap.md](docs/content-roadmap.md) for the content gap review of the existing posts and the ranked list of suggested articles.

### Adding word studies

Strong's numbers cited in posts get word pages automatically on the next build, with no code change. When a post cites a new Strong's number, commit the regenerated `public/sitemap-0.xml` (the new `/words/<id>` URLs are added to it), because the CI feeds check compares every sitemap URL. To add a curated definition for a newly cited number, add an entry to the `raw` list in `app/lib/words/words.mjs` (the source of `WORDS`): `strongs`, `lang` (`hebrew` or `greek`), `lemma`, `translit` and `gloss`.

### Adding Images

Place images in `/public/images/` and reference them as `/images/filename.jpg` in your markdown or frontmatter.

## 🛠️ Development

```bash
# Install dependencies
npm install

# Run development server
npm run dev
# Generates the search index first
# Open http://localhost:3000

# Build for production
npm run build
# Generates the RSS feed, /llms.txt and search index, then the static site in ./out directory

# Serve production build locally
npm start
# Uses npx serve@latest ./out

# Clean build artifacts
npm run clean

# Import posts from XML (legacy system)
# Examples:
# Single file (uses slug from XML):
#   npm run import:xml -- --xmlFile /path/to/post.xml --out posts
# Single file with cover image handling:
#   npm run import:xml -- --xmlFile /path/to/post.xml --out posts --imagesSrc ./files --imagesOut public/images
# Batch import (legacy):
#   npm run import:xml -- --sitemap /path/to/sitemap.xml --xmlDir /path/to/xml/files --out posts
# Batch with assets copy (cover images):
#   npm run import:xml -- --sitemap /path/to/sitemap.xml --xmlDir /path/to/xml/files --out posts --assetRoot /legacy/root --imagesOut public/images
# Batch with flat image folder:
#   npm run import:xml -- --sitemap /path/to/sitemap.xml --xmlDir /path/to/xml/files --out posts --imagesSrc ./files --imagesOut public/images

## Import Flags Explained

**Single File Mode:**
- `--xmlFile`: Path to a single XML post file. The importer will extract the slug from the `<slug>` element in the XML.

**Batch Mode (Legacy):**
- `--sitemap`: Path to the legacy sitemap XML that contains `loc` and `file_name` entries used to map XML files to post slugs.
- `--xmlDir`: Folder containing the legacy post XML files.

**Common Flags:**
- `--out`: Destination folder for generated Markdown posts (usually `posts`).
- `--imagesOut`: Destination for copied cover images (defaults to `public/images`).
- `--assetRoot`: Optional root to resolve absolute legacy paths like `//images/foo.jpg`.
- `--imagesSrc`: Optional direct folder containing legacy images (e.g., `./files`). When provided, the importer will look up images by basename inside this folder and copy them to `--imagesOut`.
```

## 📦 Deployment

### Automated CI/CD (GitHub Actions)

**Pull request checks** (`.github/workflows/ci.yml`) run on every pull request to `master`, using the Node version from `.nvmrc` (22):

1. `npm ci`
2. `npm ci --prefix api --no-audit --no-fund` (API dependencies)
3. `npx tsc --noEmit`
4. `npm test`
5. Smoke-load the API: imports `api/src/index.mjs` and runs `node api/scripts/notify-subscribers.mjs --help`
6. `npm run build`
7. `node scripts/check-generated-feeds.js`
8. `npm audit --audit-level=high` (advisory only: reported in the job summary and as a warning, it never fails the PR)

**Deployment** (`.github/workflows/deploy.yml`) runs on every push to `master` and can also be started manually from Actions → Deploy → Run workflow. It refuses to run from any ref other than `refs/heads/master`, runs the typecheck and build (passing the search-console verification variables to the build, see below), checks that the build wrote `out/staticwebapp.config.json` (the "Check SWA config in output" step), uploads `out/` to Azure Static Web Apps (Production) with `Azure/static-web-apps-deploy@v1` (`api_location: api`, so the Functions API in `api/` is deployed with the site), and then runs a last `Notify IndexNow` step. The job uses the GitHub environment `production` (<https://moedim.dev>).

**Required secret**: `AZURE_STATIC_WEB_APPS_API_TOKEN`. Add it **before the first merge to `master`**, otherwise every Deploy run fails at the guard step. Get the token with:

```bash
az staticwebapp secrets list --name moedim-blog --resource-group moedim-blog-rg --query properties.apiKey -o tsv
```

Recommended: store it as an **environment secret** on the `production` environment and restrict that environment's deployment branches to `master` (Settings → Environments), because a repository secret is readable by workflows running on any branch. A repository secret (Settings → Secrets and variables → Actions) also works.

**Generated files**: the build always regenerates `public/feed.xml` and `public/llms.txt` (both before `next build`; `public/llms.txt` is gitignored and not committed) and `public/sitemap*.xml` and `robots.txt` (`next-sitemap` in `postbuild`, then `scripts/copy-sitemap.js` copies them into `out/`) and `out/staticwebapp.config.json` (`scripts/gen-swa-config.js` in `postbuild`: the committed `staticwebapp.config.json` plus generated redirects), so the deployed site always gets fresh copies (draft posts are left out of the feed, sitemap, `llms.txt` and search index). The committed copies are kept because tests read them and the check below compares against them.

**Generated feed check**: after `npm run build`, compare the regenerated `public/feed.xml` and `public/sitemap*.xml` post URLs with the committed versions (timestamps and ordering are ignored):

```bash
node scripts/check-generated-feeds.js [--base <git-ref>]   # --help for usage
```

Exit codes: `0` match, `1` differences (the URLs are listed; run `npm run build` and commit the regenerated files), `2` usage or setup error. Its tests (`scripts/check-generated-feeds.test.js`, together with `scripts/search.test.js`, `scripts/offline.test.js`, `scripts/ui-theme.test.js`, `scripts/feasts.test.js`, `scripts/related.test.js`, `scripts/series.test.js`, `scripts/feasts-ics.test.js`, `scripts/update-notice.test.js`, `scripts/scripture.test.js`, `scripts/scripture-index.test.js`, `scripts/glossary.test.js`, `scripts/seo.test.js`, `scripts/search-indexing.test.js`, `scripts/toc.test.js`, `scripts/words.test.js`, `scripts/content-rules.test.js`, `scripts/reader-polish.test.js`, `scripts/companion-apps.test.js`, `scripts/contact-contract.test.js`, `scripts/contact-api.test.js`, `scripts/contact-challenge.test.js`, `scripts/newsletter.test.js`, `scripts/contact-pages.test.js`, `scripts/home-latest-lib.test.js`, `scripts/home-latest.test.js`, `scripts/about.test.js`, `scripts/apocrypha.test.js`, `scripts/scripture-links.test.js`, `scripts/discovering-moses.test.js`, `scripts/platform-maintenance.test.js`, `scripts/drafts.test.js`, `scripts/internal-links.test.js`, `scripts/swa-config.test.js`, `scripts/browser-regex-guard.test.js`, `scripts/feast-reference-links.test.js` and `scripts/gsc-pages.test.js`) run with `npm test` (`node --test 'scripts/*.test.js'`), which CI runs on every pull request. Code reachable from a "use client" file must not contain the literal `(?<`: regex lookbehind, which Safari and iOS before 16.4 cannot parse, starts with it (named groups share the prefix and are rejected too); `scripts/browser-regex-guard.test.js` enforces it.

### Contact and newsletter

The contact form and newsletter run on the SWA managed Functions API in `api/` (`staticwebapp.config.json` sets `platform.apiRuntime` to `node:22`; `swa-cli.config.json` sets `apiLocation` to `api`). The infrastructure is described in `infra/main.bicep` (parameters: `infra/main.parameters.example.json`).

The **Newsletter** workflow (`.github/workflows/newsletter.yml`) runs `node api/scripts/notify-subscribers.mjs` after a successful Deploy run, hourly on Sundays (cron `17 * * * 0`, UTC) and on manual start, on `master` only, in the `production` environment. It signs in to Azure with OIDC (`AZURE_CLIENT_ID`, `AZURE_TENANT_ID` and `AZURE_SUBSCRIPTION_ID` production environment secrets) and reads `ACS_CONNECTION_STRING`, `STORAGE_CONNECTION_STRING`, `UNSUB_SECRET_KEY` and `MAIL_FROM` from the Static Web App application settings (names from the optional variables `SWA_NAME` and `SWA_RESOURCE_GROUP`); when anything is missing it skips with a notice instead of failing.

The **Infrastructure** workflow (`.github/workflows/infra.yml`) is started manually (Actions → Infrastructure → Run workflow, `master` only, `production` environment). It deploys `infra/main.bicep` and sets the Static Web App application settings, generating `IP_HASH_SALT` and `UNSUB_SECRET_KEY` only when absent; it never deploys site content. It needs the three `AZURE_*` secrets, and `CONTACT_TO` only when no `CONTACT_TO` app setting exists yet. Full setup, including these values: [docs/contact-and-newsletter.md](docs/contact-and-newsletter.md).

### Search engines and AI crawlers

- **`robots.txt`**: generated by `next-sitemap` from `next-sitemap.config.js`. It has a `User-agent: *` / `Allow: /` group plus an explicit `Allow: /` group for each of the 16 AI crawlers listed in `AI_CRAWLERS` in that file.
- **Sitemap**: post URLs get the post's frontmatter date as `<lastmod>`; every other URL gets the build time.
- **`/llms.txt`**: generated at build time by `scripts/gen-llms.js` (before `next build`), gitignored and not committed. Its sections are Posts, Series, Pages, Related sites (the companion apps) and Optional.
- **Real 404s**: `staticwebapp.config.json` has no `navigationFallback`; `responseOverrides` maps 404 to `/404.html`, so unknown URLs return a 404 and not the home page.
- **Generated redirects**: `scripts/gen-swa-config.js` writes `out/staticwebapp.config.json` in `postbuild`: the committed base config plus 301 redirects from `/<slug>/` and `/blog/<slug>/` to `/posts/<slug>`. Azure caps the config at 20 KB: the build fails if the routes exceed it or if `out/` or the base config is missing or invalid. `/tags/<tag>` has no 301; its noindex stub redirects to `/search#tag=<tag>`, so Google never sees a `/search?tag=` URL per tag ("Alternate page with proper canonical tag" in Search Console).
- **Search-console verification**: the verification meta tags render only when their build environment variable is set: `GOOGLE_SITE_VERIFICATION`, `BING_SITE_VERIFICATION` (rendered as `msvalidate.01`), `YANDEX_SITE_VERIFICATION` and `BAIDU_SITE_VERIFICATION`. The Deploy workflow passes them from GitHub repository **variables** (Settings → Secrets and variables → Actions → Variables; they are not secrets). `.env.example` lists them commented out.
- **IndexNow**: the key file `public/71816331e9cc3f0057ea6f2d347b4f02.txt` is public by protocol design. `scripts/indexnow.js` submits every page URL listed in the `out/sitemap-*.xml` files (the `sitemap.xml` index is skipped; only URLs on the site's host, at most 10,000) in one POST to `api.indexnow.org`. The Deploy workflow's last step, `Notify IndexNow`, runs after a successful deploy with `continue-on-error: true`, so a failed submission only warns. Set `INDEXNOW_DRY_RUN=1` to log the payload without sending it.

**Manual steps after the first deploy** (site owner):

1. Google Search Console: verify the site (set `GOOGLE_SITE_VERIFICATION` as a repository variable and redeploy), then submit `https://moedim.dev/sitemap.xml`. Google does not use IndexNow.
2. Bing Webmaster Tools: verify via `BING_SITE_VERIFICATION`, or import the site from Search Console. IndexNow covers Bing, Yandex and other participating engines.

### Manual Deployment Steps (fallback)

The steps below remain available if you need to deploy without GitHub Actions.

**1. Build the project:**

```bash
npm run build
```

This generates a static site in the `./out` directory with sitemap, RSS feed, llms.txt and search index.

**2. Deploy to Azure Static Web Apps:**

```bash
npx @azure/static-web-apps-cli@latest deploy --env Production
```

**3. Test locally before deploying (optional):**

```bash
# Run locally with SWA CLI emulation
npx @azure/static-web-apps-cli@latest start
# Visit http://localhost:4280
```

**Note**: SWA CLI is used via npx (not installed as dependency) to avoid devcert/tmp audit advisories.

## 🎨 Design System

### Color Tokens (Jerusalem Stone Theme)

Colors are semantic tokens defined in `styles/globals.css` as space-separated RGB triplets: `--canvas`, `--surface`, `--surface-muted`, `--ink`, `--ink-muted`, `--ink-subtle`, `--line`, `--accent`, `--accent-strong`, `--accent-solid`, `--on-accent` and `--ring`. Light values live in `:root`, dark values in `.dark`. `tailwind.config.js` exposes them as Tailwind colors (`bg-canvas`, `text-ink`, `border-line`, `text-accent`, ...). Shared classes: `.btn`, `.btn-outline`, `.card`, `.chip`, `.page-hero`, `.skip-link`. Prose is themed through the `--tw-prose-*` variables.

| Token | Light | Dark |
| --- | --- | --- |
| Canvas (background) | rgb(250 247 240) / `#faf7f0` | rgb(28 25 23) / `#1c1917` |
| Ink (text) | rgb(41 37 36) | rgb(245 245 244) |
| Accent (links) | rgb(146 64 14) | rgb(251 191 36) |
| Accent solid (buttons) | rgb(180 83 9) / `#b45309` | rgb(217 119 6) |

### Theme Toggle

The header has a Light / Dark / System toggle (`ThemeToggle.tsx`). The choice is stored in `localStorage` under `theme`; System follows the OS setting live. `app/components/theme-init.js` runs before first paint and sets the `dark` class on `<html>`, so there is no flash of the wrong theme.

### Typography

- **Base Font Size**: 18px
- **Line Height**: 1.7
- **Sans (`--font-sans`)**: Inter, self-hosted from `public/fonts` via `next/font/local`
- **Serif (`--font-serif`)**: Source Serif 4, self-hosted from `public/fonts` via `next/font/local` (variable roman + italic, includes Greek), used for headings and prose
- **Colors**: ink tokens for text and `accent` for links, in both themes

## 📋 Project Structure

```text
moedim-blog-nextjs/
├── .github/
│   └── workflows/
│       ├── ci.yml          # Pull request checks
│       ├── deploy.yml      # Deploy to Azure Static Web Apps
│       ├── infra.yml       # Manual: provision Azure infrastructure and app settings
│       └── newsletter.yml  # Emails subscribers about new posts
├── .nvmrc                  # Node version (22)
├── api/                    # Azure Functions API (challenge, contact, subscribe, confirm, unsubscribe) and scripts/notify-subscribers.mjs
├── infra/                  # Bicep template (main.bicep) and example parameters
├── docs/                   # Offline support, PWA, markdown, pages and build-fix notes, and:
│   ├── contact-and-newsletter.md # Contact and newsletter setup
│   └── content-roadmap.md # Content gap review and ranked article suggestions
├── app/
│   ├── components/         # Reusable components
│   │   ├── Header.tsx      # Navigation with theme toggle
│   │   ├── Footer.tsx      # Site footer
│   │   ├── NavLinks.tsx    # Navigation links with active-page indicator and the search trigger
│   │   ├── ThemeToggle.tsx # Light / Dark / System toggle
│   │   ├── theme-init.js   # Pre-paint theme script (avoids flash)
│   │   ├── Logo.tsx        # Shofar mark + "Moedim.dev" wordmark
│   │   ├── ShofarMark.tsx  # Inline SVG shofar mark
│   │   ├── TagChip.tsx     # Tag chip, links to /search#tag=<slug>
│   │   ├── ClientRedirect.tsx # Client-side redirect used by the /tags stubs
│   │   ├── latest/         # Home latest posts: LatestPosts, PostViews (four layouts), ViewSwitcher, Pager
│   │   ├── search/         # Search UI (header trigger, dialog, results view)
│   │   ├── offline/        # Offline saving UI (OfflineSaver, SavedPosts, TryAgainButton)
│   │   ├── feasts/         # Feast Calendar list (UpcomingFeasts.tsx)
│   │   ├── contact/        # Contact and newsletter subscribe forms (ContactForm.tsx, SubscribeForm.tsx)
│   │   ├── ContactPrompt.tsx # "Contact us" link under each post
│   │   ├── RelatedPosts.tsx # "Read next" list above the previous/next links
│   │   ├── CompanionApps.tsx # "Companion app" box on posts that have a companion app
│   │   ├── PostMeta.tsx    # Post date and reading time
│   │   ├── PageHero.tsx    # Page hero (eyebrow, title, description)
│   │   ├── SeriesBox.tsx   # Series box under a series post's header
│   │   ├── AnnotatedMarkdown.tsx # Post body with heading anchors, Scripture, glossary and Strong's links
│   │   ├── TableOfContents.tsx # "On this page" table of contents (box and sidebar)
│   │   ├── PrintButton.tsx # "Print or save as PDF" button
│   │   ├── UpdateNotice.tsx # "New version available" notice
│   │   ├── JsonLd.tsx      # JSON-LD script tag
│   │   ├── PostNav.tsx     # Previous / next post links
│   │   ├── PostsService.ts # Post data fetching
│   │   ├── PostMetadata.ts # TypeScript interface
│   │   ├── formatDate.ts   # Date formatting utility
│   │   ├── readingTime.ts  # Reading time calculator
│   │   └── ClarityAnalytics.tsx # Microsoft Clarity
│   ├── posts/[slug]/       # Dynamic post pages
│   │   └── og.png/route.tsx # Generated share card (/posts/<slug>/og.png)
│   ├── page/[page]/        # Paged latest posts (/page/2 … /page/N)
│   ├── words/              # Word studies index (/words) and word pages (/words/<id>)
│   ├── about/              # About page (text in about/about.md)
│   ├── search/             # Search page (/search)
│   ├── offline/            # Offline fallback page (/offline, noindex)
│   ├── feasts/             # Feast Calendar page (/feasts)
│   ├── apps/               # Companion apps page (/apps)
│   ├── contact/            # Contact page (/contact) and status pages (/contact/<status>, noindex)
│   ├── feasts.ics/         # Feast calendar iCalendar route (/feasts.ics)
│   ├── glossary/           # Glossary page (/glossary)
│   ├── scripture/          # Scripture index page (/scripture)
│   ├── series/[slug]/      # Series page (/series/<slug>)
│   ├── tags/               # Redirect stubs to /search (noindex)
│   ├── lib/pagination/     # Paging helpers (pagination.mjs)
│   ├── lib/post-views/     # Post layout ids, labels and pre-paint script (post-views.mjs)
│   ├── lib/search/         # Search engine core (MiniSearch)
│   ├── lib/offline/        # Shared offline-saving helpers (core.mjs)
│   ├── lib/feasts/         # Dependency-free Hebrew-calendar module and feast list (calendar.mjs)
│   ├── lib/feasts/ics.mjs  # iCalendar generation for the feast list
│   ├── lib/feasts/reference-links.mjs # Build-time Scripture links for the feast list (server-only)
│   ├── lib/apps/           # Companion-apps registry (apps.mjs)
│   ├── lib/posts/          # Draft contract (draft.mjs)
│   ├── lib/related/        # Related-posts ranking (related.mjs)
│   ├── lib/series/         # Series grouping and navigation (series.mjs)
│   ├── lib/scripture/      # Scripture reference linking (scripture.mjs)
│   ├── lib/scripture/apocrypha.mjs # Apocrypha books, finder and Bible Gateway links
│   ├── lib/scripture/scripture-index.mjs # Scripture index grouping by book and chapter
│   ├── lib/glossary/       # Glossary terms and linking (glossary.mjs)
│   ├── lib/seo/            # Page metadata and JSON-LD builders (seo.mjs) and search-console verification tags (verification.mjs)
│   ├── lib/words/          # Strong's number finding, curated word entries and the word index (words.mjs)
│   ├── lib/toc/            # Heading slugs and table-of-contents entries (toc.mjs, constants.mjs)
│   ├── photos/             # Photos page
│   ├── fonts.ts            # next/font setup (Inter, Source Serif 4)
│   ├── sw.ts               # Serwist service worker source (runtime caching, background post saving, offline fallback)
│   ├── layout.tsx          # Root layout
│   └── page.tsx            # Homepage (hero and page 1 of the latest posts)
├── posts/                  # Markdown blog posts
├── public/
│   ├── images/             # Images for posts, PWA icons, logo-mark.svg
│   ├── fonts/              # Custom fonts
│   ├── feed.xml            # RSS feed (generated)
│   ├── llms.txt            # AI-crawler site index (generated, gitignored)
│   ├── 71816331e9cc3f0057ea6f2d347b4f02.txt # IndexNow key file (public by design)
│   ├── search-index.json   # Search index (generated, gitignored)
│   └── sitemap.xml         # Sitemap (generated)
├── styles/
│   └── globals.css         # Global styles & theme tokens
└── scripts/
    ├── gen-rss.js                  # RSS feed generation (runs as part of build; exports buildFeedXml)
    ├── generate-pwa-icons.js       # PWA icon generation (npm run generate-icons)
    ├── check-generated-feeds.js    # CI check: feed/sitemap post URLs match committed files
    ├── check-generated-feeds.test.js # Tests for the feed check and gen-rss.js
    ├── gen-search-index.js         # Search index generation (runs as part of build, dev and debug)
    ├── gen-llms.js                 # /llms.txt generation (runs as part of build)
    ├── gen-swa-config.js           # postbuild: writes out/staticwebapp.config.json (base config plus generated 301 redirects)
    ├── indexnow.js                 # IndexNow submission (the Deploy workflow's last step)
    ├── search-indexing.test.js     # Tests for robots.txt, sitemap lastmod, llms.txt, verification tags, the 404 override and IndexNow
    ├── search.test.js              # Tests for the search engine and index
    ├── offline.test.js             # Tests for offline saving, the service worker and the /offline page
    ├── feasts.test.js              # Tests for the Hebrew-calendar module and the feast list
    ├── feast-reference-links.test.js # Tests for the build-time feast reference links, the rendered reference line and the /feasts wiring
    ├── browser-regex-guard.test.js # Tests that no "use client" file reaches a regex lookbehind or named group
    ├── related.test.js             # Tests for the related-posts ranking
    ├── series.test.js              # Tests for series grouping and navigation
    ├── feasts-ics.test.js          # Tests for the feast iCalendar file
    ├── update-notice.test.js       # Tests for the update notice
    ├── scripture.test.js           # Tests for Scripture reference linking
    ├── scripture-index.test.js     # Tests for the Scripture index
    ├── apocrypha.test.js           # Tests for the Apocrypha finder, links, rendering, the /scripture section and the apocrypha-refs helper
    ├── scripture-links.test.js     # Tests that every post and feast Scripture link matches the bible-refs helper, plus the /scripture verse-list labels
    ├── glossary.test.js            # Tests for the glossary
    ├── seo.test.js                 # Tests for page metadata and JSON-LD
    ├── toc.test.js                 # Tests for heading slugs and the table-of-contents module
    ├── words.test.js               # Tests for the word study data module
    ├── companion-apps.test.js      # Tests for the companion apps registry, page, links and llms.txt section
    ├── contact-contract.test.js    # Tests for the contact/newsletter contract
    ├── contact-challenge.test.js   # Tests for the math challenge module, link counting, and the challenge handler and form checks
    ├── contact-api.test.js         # Tests for the contact and newsletter API
    ├── newsletter.test.js          # Tests for the newsletter notifier
    ├── contact-pages.test.js       # Tests for the contact and status pages, Contact links, llms.txt and search index entries, sitemap exclusions, the service worker /api/ rule, and the workflow and SWA configuration
    ├── about.test.js               # Tests that the About page text lives in app/about/about.md and is rendered from it
    ├── discovering-moses.test.js   # Tests for the Discovering Moses series style contract and its index post
    ├── platform-maintenance.test.js # Tests for current workflow actions, the deploy input, Node types, Serwist pins, dependency advisories and lockfile-matching docs
    ├── internal-links.test.js      # Tests that internal post links have no trailing slash and point to existing posts
    ├── swa-config.test.js          # Tests for gen-swa-config.js, the base SWA config and the postbuild/deploy wiring
    ├── gsc-pages.test.js           # Tests for word page descriptions and intro, and the contact/about JSON-LD
    ├── drafts.test.js              # Tests that draft posts stay out of every output
    ├── content-rules.test.js       # Tests for post description length and author rules
    ├── home-latest-lib.test.js     # Tests for the pagination and post-views modules
    ├── home-latest.test.js         # Tests for the paged homepage: routes, switcher, pager, panel CSS and the /page/1 redirect
    ├── reader-polish.test.js       # Tests for heading anchors, the table of contents, print, word pages, the share card route and print CSS
    └── ui-theme.test.js            # Tests for theme tokens, theme script, palette hygiene, logo, metadata, icons, manifest, tag-slug single source, PostsService, fonts, offline caching, nav and content pages
```

## 🔧 Configuration Files

- `next.config.js`: Next.js configuration (static export) and Serwist PWA plugin
- `tailwind.config.js`: Tailwind with dark mode class strategy; semantic color tokens and font families
- `tsconfig.json`: TypeScript configuration
- `next-sitemap.config.js`: Sitemap generation (post `<lastmod>` dates) and the `robots.txt` policy (AI crawler allow list)
- `staticwebapp.config.json`: Azure SWA configuration (the `.ics` MIME type, a 301 redirect from `/page/1` to `/`, the 404 override to `/404.html`, `X-Robots-Tag: noindex` headers for `/fonts/*` and `/_next/static/media/*`, and `platform.apiRuntime` set to `node:22` for the Functions API; the deployed copy in `out/` is generated by `scripts/gen-swa-config.js` with the redirects added)
- `swa-cli.config.json`: SWA CLI settings (including `apiLocation: api`)
- `.nvmrc`: Node version (`22`) used locally and by the CI/CD workflows
- `.github/workflows/ci.yml`: Pull request checks
- `.github/workflows/deploy.yml`: Production deployment to Azure Static Web Apps
- `.github/workflows/infra.yml`: Manually started; provisions `infra/main.bicep` and configures the Static Web App settings
- `.github/workflows/newsletter.yml`: Sends new-post emails to subscribers

## 📊 Analytics

Microsoft Clarity is integrated for visitor analytics:

- Project ID: `ufyd3xdx55`
- Initialized via `@microsoft/clarity` npm package
- Client-side tracking with useEffect hook

## 🔒 Security

- `npm audit --audit-level=high` runs on every pull request as an advisory CI check (results appear in the job summary and as a warning; it never fails the PR)
- Cookie override for security patches
- CVE-2025-66478 (Next.js) patched
- CVE-2025-55182 (React RSC) patched

## 📚 Resources

### Blog References

- [Vercel Portfolio Template](https://vercel.com/new/templates/next.js/portfolio-starter-kit)
- [Nextra Documentation](https://github.com/shuding/nextra)
- [Next.js Blog Tutorial](https://github.com/pixegami/nextjs-blog-tutorial)

### Azure Static Web Apps

- [SWA CLI Documentation](https://azure.github.io/static-web-apps-cli/)
- [Next.js Starter](https://github.com/staticwebdev/nextjs-starter)
- [Local Development Guide](https://learn.microsoft.com/en-us/azure/static-web-apps/local-development)

## 📄 License

Private repository - All rights reserved

---

### Built with ❤️ using Next.js, Tailwind CSS, and TypeScript

---
