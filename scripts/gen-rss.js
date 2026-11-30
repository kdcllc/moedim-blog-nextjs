const { promises: fs } = require('fs')
const path = require('path')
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

async function generate() {

  const feed = new RSS({
    title: 'Moedim.dev - Appointed Times',
    description: 'Messianic Judaism and beyond',
    site_url: SITE_URL,
    feed_url: SITE_URL + '/feed.xml',
  })

  const posts = await fs.readdir(path.join(__dirname, '..', 'posts'))

  const entries = (
    await Promise.all(
      posts.map(async (name) => {
        if (name.startsWith('index.')) return null

        const content = await fs.readFile(
          path.join(__dirname, '..', 'posts', name)
        )
        const frontmatter = matter(content)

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
  if (entries.length) {
    // rss hard-codes new Date() for lastBuildDate; pin it to the newest post for deterministic output.
    xml = xml.replace(
      /<lastBuildDate>[^<]*<\/lastBuildDate>/,
      '<lastBuildDate>' + entries[0].date.toUTCString() + '</lastBuildDate>'
    )
  }

  await fs.writeFile('./public/feed.xml', xml)
}

generate()
