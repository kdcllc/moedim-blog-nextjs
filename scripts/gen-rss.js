// Build-time RSS generator: writes public/feed.xml from posts/ frontmatter. Inputs: posts/, the draft contract app/lib/posts/draft.mjs; exports buildFeedXml(root).
const { promises: fs } = require('fs')
const path = require('path')
const { pathToFileURL } = require('url')
const RSS = require('rss')
const matter = require('gray-matter')

// Same env var the sitemap uses; trailing slashes are stripped so URLs never contain "//posts".
const SITE_URL = (process.env.SITE_URL || 'https://moedim.dev').replace(/\/+$/, '')

// Post dates are `YYYY/M/D`; parse as UTC midnight so output does not depend on the machine timezone.
function parseDate(value) {
  if (value instanceof Date) return value
  const m = /^(\d{4})\D+(\d{1,2})\D+(\d{1,2})/.exec(String(value).trim())
  if (m) return new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]))
  return new Date(value)
}

async function buildFeedXml(root) {
  // Resolved from this script's location, not from root (fixture roots do not contain the contract).
  const { isDraft } = await import(pathToFileURL(path.join(__dirname, '..', 'app', 'lib', 'posts', 'draft.mjs')).href)

  const feed = new RSS({
    title: 'Moedim.dev - Appointed Times',
    description: 'Messianic Judaism and beyond',
    site_url: SITE_URL,
    feed_url: SITE_URL + '/feed.xml',
  })

  const posts = await fs.readdir(path.join(root, 'posts'))

  const entries = (
    await Promise.all(
      posts.map(async (name) => {
        if (name.startsWith('index.')) return null

        const content = await fs.readFile(
          path.join(root, 'posts', name)
        )
        const frontmatter = matter(content)
        if (isDraft(frontmatter.data)) return null

        return {
          slug: name.replace(/\.mdx?/, ''),
          data: frontmatter.data,
          date: parseDate(frontmatter.data.date),
        }
      })
    )
  ).filter(Boolean)

  // Stable order: date descending, then slug descending (matches PostsService order).
  entries.sort((a, b) => b.date - a.date || (a.slug > b.slug ? -1 : a.slug < b.slug ? 1 : 0))

  for (const { slug, data, date } of entries) {
    feed.item({
      title: data.title,
      url: SITE_URL + '/posts/' + slug,
      date,
      description: data.description,
      categories: data.tag.split(', '),
      author: data.author,
    })
  }

  let xml = feed.xml({ indent: true })
  // rss hard-codes new Date() for lastBuildDate; pin it for deterministic output: the newest post, or the epoch when
  // there are no published posts (for example every post is a draft), so the output never depends on the current time.
  const lastBuild = entries.length ? entries[0].date : new Date(0)
  xml = xml.replace(/<lastBuildDate>[^<]*<\/lastBuildDate>/, '<lastBuildDate>' + lastBuild.toUTCString() + '</lastBuildDate>')

  return xml
}

async function generate() {
  const xml = await buildFeedXml(path.join(__dirname, '..'))
  await fs.writeFile('./public/feed.xml', xml)
}

module.exports = { buildFeedXml }

if (require.main === module) {
  generate()
}
