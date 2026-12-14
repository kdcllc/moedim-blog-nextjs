// Build-time /llms.txt generator (llmstxt.org shape): writes public/llms.txt, a Markdown index of the site.
// Depends only on Node built-ins, gray-matter, and the shared modules app/lib/series/series.mjs, app/lib/apps/apps.mjs and the draft contract app/lib/posts/draft.mjs. The file is generated and gitignored.
const fs = require('fs')
const path = require('path')
const { pathToFileURL } = require('url')
const matter = require('gray-matter')

// Same rule as gen-rss.js: post dates are `YYYY/M/D`, parsed as UTC midnight.
function parseDate(value) {
  if (value instanceof Date) return value
  const m = /^(\d{4})\D+(\d{1,2})\D+(\d{1,2})/.exec(String(value).trim())
  if (m) return new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]))
  return new Date(value)
}

function oneLine(text) {
  return String(text == null ? '' : text).replace(/\s+/g, ' ').trim()
}

async function readPosts(root) {
  const { isDraft } = await import(pathToFileURL(path.join(__dirname, '..', 'app', 'lib', 'posts', 'draft.mjs')).href)
  const dir = path.join(root, 'posts')
  const names = (await fs.promises.readdir(dir)).filter(
    (name) => !name.startsWith('index.') && /\.mdx?$/.test(name)
  )
  const all = await Promise.all(
    names.map(async (name) => {
      const data = matter(await fs.promises.readFile(path.join(dir, name))).data
      if (isDraft(data)) return null
      return { slug: name.replace(/\.mdx?$/, ''), data, date: parseDate(data.date) }
    })
  )
  const entries = all.filter(Boolean)
  // Date descending, then slug descending (same as the feed).
  entries.sort((a, b) => b.date - a.date || (a.slug > b.slug ? -1 : a.slug < b.slug ? 1 : 0))
  return entries
}

async function buildLlmsTxt(root, siteUrl) {
  const base = String(siteUrl).replace(/\/+$/, '')
  const entries = await readPosts(root)
  const { getSeries } = await import(pathToFileURL(path.join(root, 'app', 'lib', 'series', 'series.mjs')).href)
  const series = getSeries(
    entries.map((e) => ({ slug: e.slug, title: e.data.title, series: e.data.series, date: e.date }))
  )

  const { COMPANION_APPS } = await import(pathToFileURL(path.join(__dirname, '..', 'app', 'lib', 'apps', 'apps.mjs')).href)

  const lines = [
    '# Moedim.dev - Appointed Times',
    '',
    '> Messianic Judaism and beyond: teaching on the biblical feasts (the moedim of Leviticus 23), Torah, Messiah and Israel, written from a Messianic Jewish perspective.',
    '',
    'All content is free to read and quote with attribution. Every post links its Scripture references to the Hebrew Bible Reader (https://bible.moedim.dev).',
    '',
    '## Posts',
    '',
  ]
  for (const { slug, data } of entries) {
    const description = oneLine(data.description)
    lines.push(`- [${oneLine(data.title)}](${base}/posts/${slug})${description ? ': ' + description : ''}`)
  }
  if (series.length) {
    lines.push('', '## Series', '')
    for (const s of series) lines.push(`- [${oneLine(s.name)}](${base}/series/${s.slug}): ${s.posts.length} parts`)
  }
  lines.push(
    '',
    '## Pages',
    '',
    `- [Feast Calendar](${base}/feasts): The upcoming biblical feasts and festivals with their dates, each linked to the posts about it.`,
    `- [Apps](${base}/apps): Companion apps on other moedim.dev subdomains: the Hebrew Bible Reader, The Story of Hanukkah and Shoresh.`,
    `- [Scripture index](${base}/scripture): Every Bible passage cited in the posts, by book and chapter, with links to the posts that cite it.`,
    `- [Glossary](${base}/glossary): Plain definitions of the Hebrew and Messianic terms used in the posts, from A to Z.`,
    `- [Search](${base}/search): Search every Moedim.dev post, tag and page.`,
    `- [About](${base}/about): About Moedim.dev and its author.`,
    `- [Contact](${base}/contact): Write to the author with questions, prayer requests or speaking invitations, and get new articles by email.`
  )
  if (COMPANION_APPS.length) {
    lines.push('', '## Related sites', '')
    for (const a of COMPANION_APPS) lines.push(`- [${oneLine(a.name)}](${a.url.replace(/\/+$/, '')}): ${oneLine(a.description)}`)
  }
  lines.push(
    '',
    '## Optional',
    '',
    `- [RSS feed](${base}/feed.xml): Every post, newest first.`,
    `- [Sitemap](${base}/sitemap.xml): Every indexable URL.`
  )
  return lines.join('\n') + '\n'
}

async function main() {
  const root = path.join(__dirname, '..')
  const siteUrl = (process.env.SITE_URL || 'https://moedim.dev').replace(/\/+$/, '')
  const text = await buildLlmsTxt(root, siteUrl)
  await fs.promises.writeFile(path.join(process.cwd(), 'public', 'llms.txt'), text)
  const posts = (await readPosts(root)).length
  console.log(`gen-llms: wrote public/llms.txt (${posts} posts, ${Buffer.byteLength(text)} bytes)`)
}

module.exports = { buildLlmsTxt }

if (require.main === module) {
  main().catch((err) => {
    console.error(`gen-llms: ${err && err.message ? err.message : err}`)
    process.exit(1)
  })
}
