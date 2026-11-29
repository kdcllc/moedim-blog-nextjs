# Moedim.dev — Blog

A modern Next.js blog focused on perspectives on Faith, History, and Life, with essays and photos about Judaism, Israel, and reflections worth sharing.

## ✨ Features

- **Progressive Web App (PWA)**: Works offline and can be installed as an app
- **Modern Dark Theme**: Jerusalem stone-inspired color palette with warm amber accents
- **Cover Images**: Support for article cover images in post cards and article pages
- **Reading Time**: Automatic calculation of estimated reading time (based on 200 WPM)
- **Responsive Design**: Mobile-first design with Tailwind CSS
- **MDX Support**: Write articles in Markdown with frontmatter metadata
- **Static Export**: Fully static site generation for optimal performance
- **Analytics**: Integrated Microsoft Clarity for visitor tracking
- **SEO Optimized**: Automatic sitemap and RSS feed generation
- **Typography**: Enhanced readability with 18px base font and prose styling

## 📱 Offline Support

This blog is a **Progressive Web App** that works offline:

- Once visited, pages are cached and available offline
- Can be installed on mobile and desktop as a standalone app
- Service worker automatically caches pages, images, fonts, and assets
- Smart caching strategy ensures fresh content when online

For more details, see [docs/offline-support.md](docs/offline-support.md).

**Note**: You'll need to provide PWA icons before building:

- Create or convert an icon to 192x192px and save as `/public/images/icon-192.png`
- Create or convert an icon to 512x512px and save as `/public/images/icon-512.png`

## 🚀 Tech Stack

- **Framework**: Next.js 16.0.7 (React 19.2.1)
- **PWA**: next-pwa with Workbox for offline support
- **Styling**: Tailwind CSS 3.4.18 with Typography plugin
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
description: Brief description for the post card
subtitle: Optional subtitle
tag: tags, separated, by commas
author: Your Name
coverImage: /images/your-image.jpg
---

Your article content in markdown...
```

### Frontmatter Fields

- `title` (required): Article title
- `date` (required): Publication date (format: YYYY/M/D)
- `description` (required): Brief description shown on post cards
- `subtitle` (optional): Subtitle displayed below title
- `tag` (optional): Comma-separated tags
- `author` (optional): Author name
- `coverImage` (optional): Path to cover image (e.g., `/images/photo.jpg`)

### Adding Images

Place images in `/public/images/` and reference them as `/images/filename.jpg` in your markdown or frontmatter.

## 🛠️ Development

```bash
# Install dependencies
npm install

# Run development server
npm run dev
# Open http://localhost:3000

# Build for production
npm run build
# Generates static site in ./out directory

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
2. `npx tsc --noEmit`
3. `npm run build`
4. `node scripts/check-generated-feeds.js`
5. `npm audit --audit-level=high` (advisory only: reported in the job summary and as a warning, it never fails the PR)

**Deployment** (`.github/workflows/deploy.yml`) runs on every push to `master` and can also be started manually from Actions → Deploy → Run workflow. It refuses to run from any ref other than `refs/heads/master`, runs the typecheck and build, copies `staticwebapp.config.json` into `out/`, and uploads `out/` to Azure Static Web Apps (Production) with `Azure/static-web-apps-deploy@v1`. The job uses the GitHub environment `production` (<https://moedim.dev>).

**Required secret**: `AZURE_STATIC_WEB_APPS_API_TOKEN`. Add it **before the first merge to `master`**, otherwise every Deploy run fails at the guard step. Get the token with:

```bash
az staticwebapp secrets list --name moedim-blog --resource-group moedim-blog-rg --query properties.apiKey -o tsv
```

Recommended: store it as an **environment secret** on the `production` environment and restrict that environment's deployment branches to `master` (Settings → Environments), because a repository secret is readable by workflows running on any branch. A repository secret (Settings → Secrets and variables → Actions) also works.

**Generated feed check**: after `npm run build`, compare the regenerated `public/feed.xml` and `public/sitemap*.xml` post URLs with the committed versions (timestamps and ordering are ignored):

```bash
node scripts/check-generated-feeds.js [--base <git-ref>]   # --help for usage
```

Exit codes: `0` match, `1` differences (the URLs are listed; run `npm run build` and commit the regenerated files), `2` usage or setup error. Its tests run with `node --test scripts/check-generated-feeds.test.js` (they are not run in CI).

### Manual Deployment Steps (fallback)

The steps below remain available if you need to deploy without GitHub Actions.

**1. Build the project:**

```bash
npm run build
```

This generates a static site in the `./out` directory with sitemap and RSS feed.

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

### Color Palette (Jerusalem Stone Theme)

- **Background**: Dark stone (rgb(41 37 36))
- **Text**: Light stone (rgb(250 250 249))
- **Accent**: Amber (rgb(133 77 14) / rgb(251 191 36))
- **Cards**: Stone-800 with hover effects

### Typography

- **Base Font Size**: 18px
- **Line Height**: 1.7
- **Headings**: Stone-50 to Stone-100
- **Body Text**: Stone-200 to Stone-300
- **Links**: Amber-400

## 📋 Project Structure

```text
moedim-blog-nextjs/
├── .github/
│   └── workflows/
│       ├── ci.yml          # Pull request checks
│       └── deploy.yml      # Deploy to Azure Static Web Apps
├── .nvmrc                  # Node version (22)
├── app/
│   ├── components/         # Reusable components
│   │   ├── Header.tsx      # Navigation with theme toggle
│   │   ├── Footer.tsx      # Site footer
│   │   ├── PostPreview.tsx # Post card component
│   │   ├── PostsService.ts # Post data fetching
│   │   ├── PostMetadata.ts # TypeScript interface
│   │   ├── formatDate.ts   # Date formatting utility
│   │   ├── readingTime.ts  # Reading time calculator
│   │   └── ClarityAnalytics.tsx # Microsoft Clarity
│   ├── posts/[slug]/       # Dynamic post pages
│   ├── about/              # About page
│   ├── photos/             # Photos page
│   ├── layout.tsx          # Root layout
│   └── page.tsx            # Homepage
├── posts/                  # Markdown blog posts
├── public/
│   ├── images/             # Images for posts
│   ├── fonts/              # Custom fonts
│   ├── feed.xml            # RSS feed (generated)
│   └── sitemap.xml         # Sitemap (generated)
├── styles/
│   └── globals.css         # Global styles & theme tokens
└── scripts/
    ├── gen-rss.js                  # RSS feed generation (runs as part of build)
    ├── generate-pwa-icons.js       # PWA icon generation
    ├── check-generated-feeds.js    # CI check: feed/sitemap post URLs match committed files
    └── check-generated-feeds.test.js # Tests for the feed check
```

## 🔧 Configuration Files

- `next.config.js`: Next.js configuration (static export)
- `tailwind.config.js`: Tailwind with dark mode class strategy
- `tsconfig.json`: TypeScript configuration
- `next-sitemap.config.js`: Sitemap generation
- `staticwebapp.config.json`: Azure SWA configuration
- `swa-cli.config.json`: SWA CLI settings
- `.nvmrc`: Node version (`22`) used locally and by the CI/CD workflows
- `.github/workflows/ci.yml`: Pull request checks
- `.github/workflows/deploy.yml`: Production deployment to Azure Static Web Apps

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
