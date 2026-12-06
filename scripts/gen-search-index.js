// Build-time search index generator: writes public/search-index.json (a SearchIndexFile, see
// app/lib/search/core.d.mts) with one doc per post plus the About and Photos pages.
// Runs from the repo root (paths resolve against process.cwd()). Depends only on Node built-ins, gray-matter and the draft contract app/lib/posts/draft.mjs.
const fs = require('fs')
const path = require('path')
const matter = require('gray-matter')
// Draft contract (Node 22 require(esm)); resolved from this script's location, never from rootDir.
const { isDraft } = require(path.join(__dirname, '..', 'app', 'lib', 'posts', 'draft.mjs'))

const CONTACT_DESCRIPTION = 'Write to the author with questions, prayer requests or speaking invitations, and get new articles by email.'
const PHOTOS_DESCRIPTION = 'Photos from Israel: Jerusalem and the Red Sea.'

// Local mirror of `tagToSlug` in app/components/PostsService.ts, which is the source of truth for the slug
// rule. PostsService (TypeScript + React `cache`) cannot be required from a plain-Node build script.
// Parity is enforced by tests.
function tagSlug(tag) {
  return String(tag)
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
}

const ENTITIES = {
  '&lt;': '<',
  '&gt;': '>',
  '&quot;': '"',
  '&#39;': "'",
  '&apos;': "'",
  '&nbsp;': ' ',
  '&rsquo;': '’',
  '&lsquo;': '‘',
  '&ldquo;': '“',
  '&rdquo;': '”',
  '&mdash;': '—',
  '&ndash;': '–',
}

// `&amp;` is decoded last so `&amp;lt;` becomes `&lt;` rather than `<`.
function decodeEntities(text) {
  return text
    .replace(/&(?:lt|gt|quot|#39|apos|nbsp|rsquo|lsquo|ldquo|rdquo|mdash|ndash);/g, (m) => ENTITIES[m])
    .replace(/&amp;/g, '&')
}

function collapse(text) {
  return text.replace(/\s+/g, ' ').trim()
}

// Backslash escapes become private-use placeholders so no stripping pass can eat the escaped character
// (or leave a bare backslash behind); they are restored to the literal character at the end.
const ESCAPABLE = '\\`*_{}[]()#+-.!|~>'

function markdownToText(md) {
  let text = String(md).replace(/\r\n?/g, '\n')
  text = text.replace(/^﻿/, '')
  text = text.replace(/^---[ \t]*\n[\s\S]*?\n---[ \t]*(?:\n|$)/, '') // frontmatter
  text = text.replace(/\\([\\`*_{}\[\]()#+\-.!|~>])/g, (m, c) => String.fromCharCode(0xe000 + ESCAPABLE.indexOf(c))) // backslash escapes
  text = text.replace(/\\(?=\s|$)/g, '') // hard line break backslash
  text = text.replace(/^[ \t]*(?:`{3,}|~{3,})[^\n]*$/gm, '') // code fences (inner text kept)
  text = text.replace(/<!--[\s\S]*?-->/g, ' ') // HTML comments
  text = text.replace(/^[ \t]{0,3}\[[^\]\n]+\]:[ \t]*\S.*$/gm, '') // reference definitions
  text = text.replace(/!\[[^\]]*\]\([^)]*\)/g, '') // images
  text = text.replace(/!\[[^\]]*\]\[[^\]]*\]/g, '') // reference images
  text = text.replace(/\[([^\]]*)\]\([^)]*\)/g, '$1') // inline links
  text = text.replace(/\[([^\]]+)\]\[[^\]]*\]/g, '$1') // reference links
  text = text.replace(/<\/?[a-zA-Z][^>]*>/g, ' ') // raw HTML tags

  const isSeparator = (line) =>
    line.includes('|') && /^[ \t]*\|?[ \t]*:?-{3,}:?([ \t]*\|[ \t]*:?-{3,}:?)*[ \t]*\|?[ \t]*$/.test(line)
  const rawLines = text.split('\n')
  let inTable = false // GFM table context: header line, separator row, then rows up to the next blank line
  text = rawLines
    .map((line, i) => {
      if (/^[ \t]*([-*_][ \t]*){3,}$/.test(line)) return '' // horizontal rule
      if (isSeparator(line)) {
        inTable = true
        return '' // table separator
      }
      if (!line.trim()) {
        inTable = false
        return line
      }
      if (!inTable && line.includes('|') && i + 1 < rawLines.length && isSeparator(rawLines[i + 1])) inTable = true // header row
      let l = line.replace(/^[ \t]*(?:>[ \t]?)+/, '') // blockquote
      l = l.replace(/^[ \t]*(?:[-*+]|\d+[.)])[ \t]+/, '') // list marker
      const isHeading = /^[ \t]{0,3}#{1,6}(?:[ \t]+|$)/.test(l)
      l = l.replace(/^[ \t]{0,3}#{1,6}(?:[ \t]+|$)/, '') // heading marker
      if (isHeading) l = l.replace(/[ \t]+#+[ \t]*$/, '') // closing heading hashes
      if (inTable || /^[ \t]*\|/.test(l)) l = l.replace(/\|/g, ' ') // table row pipes
      return l
    })
    .join('\n')

  text = text.replace(/\*+/g, '') // emphasis asterisks
  text = text.replace(/~~/g, '')
  text = text.replace(/(^|[^\w])_+(?=\S)/g, '$1') // opening underscore emphasis
  text = text.replace(/(\S)_+(?=[^\w]|$)/g, '$1') // closing underscore emphasis
  text = text.replace(/`/g, '') // inline code backticks
  text = decodeEntities(text).replace(/[\ue000-\ue011]/g, (c) => ESCAPABLE[c.charCodeAt(0) - 0xe000]) // restore escapes

  return collapse(text)
}

function extractPhotoCaptions(tsxSource) {
  const re = /caption:\s*(?:'((?:[^'\\]|\\.)*)'|"((?:[^"\\]|\\.)*)")/g
  const captions = []
  let m
  while ((m = re.exec(String(tsxSource)))) {
    const raw = m[1] !== undefined ? m[1] : m[2]
    captions.push(raw.replace(/\\(.)/g, '$1'))
  }
  return captions
}

// Post dates are `YYYY/M/D`; parse as UTC midnight (same rule as parseDate in scripts/gen-rss.js).
function parseDate(value) {
  if (value instanceof Date) return value
  const m = /^(\d{4})\D+(\d{1,2})\D+(\d{1,2})/.exec(String(value).trim())
  if (m) return new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]))
  return new Date(value)
}

function parseTags(data) {
  const tagString = data.tags || data.tag || ''
  if (typeof tagString !== 'string') return []
  return tagString
    .split(',')
    .map((t) => t.trim())
    .filter((t) => t.length > 0)
    .map((t) => ({ name: t.toLowerCase(), slug: tagSlug(t) }))
}

function readRequired(rootDir, rel) {
  const file = path.join(rootDir, rel)
  if (!fs.existsSync(file)) throw new Error(rel + ': file not found')
  return fs.readFileSync(file, 'utf8')
}

function buildIndex(rootDir) {
  const postsDir = path.join(rootDir, 'posts')
  const posts = []
  for (const name of fs.readdirSync(postsDir)) {
    if (!name.endsWith('.md')) continue
    const rel = 'posts/' + name
    const { data, content } = matter(fs.readFileSync(path.join(postsDir, name), 'utf8'))
    if (isDraft(data)) continue
    if (typeof data.title !== 'string' || !data.title.trim()) throw new Error(rel + ': missing or empty title')
    if (data.date === undefined || data.date === null || data.date === '') throw new Error(rel + ': missing date')
    const date = parseDate(data.date)
    if (Number.isNaN(date.getTime())) throw new Error(rel + ': unparseable date ' + JSON.stringify(String(data.date)))
    const slug = name.slice(0, -'.md'.length)
    const doc = {
      id: 'post:' + slug,
      kind: 'post',
      url: '/posts/' + slug,
      title: data.title.trim(),
      description: typeof data.description === 'string' ? data.description : '',
      date: date.toISOString().slice(0, 10),
      tags: parseTags(data),
      body: markdownToText(content),
    }
    if (typeof data.coverImage === 'string' && data.coverImage) doc.coverImage = data.coverImage
    posts.push({ doc, time: date.getTime(), slug })
  }
  // Stable order: date descending, then slug descending (same as the RSS order).
  posts.sort((a, b) => b.time - a.time || (a.slug > b.slug ? -1 : a.slug < b.slug ? 1 : 0))

  const aboutRel = 'app/about/about.md'
  const photosRel = 'app/photos/page.tsx'
  const about = matter(readRequired(rootDir, aboutRel))
  for (const field of ['description', 'summaryTitle', 'summary']) {
    if (typeof about.data[field] !== 'string' || !about.data[field].trim()) {
      throw new Error(aboutRel + ': missing or empty frontmatter field ' + field)
    }
  }
  const aboutBody = collapse([about.content, about.data.summaryTitle, about.data.summary].map((t) => markdownToText(String(t || ''))).join(' '))
  const photosSource = readRequired(rootDir, photosRel)

  const docs = posts.map((p) => p.doc)
  docs.push({
    id: 'page:about',
    kind: 'page',
    url: '/about',
    title: 'About',
    description: about.data.description,
    date: null,
    tags: [],
    body: aboutBody,
  })
  docs.push({
    id: 'page:contact',
    kind: 'page',
    url: '/contact',
    title: 'Contact',
    description: CONTACT_DESCRIPTION,
    date: null,
    tags: [],
    body: 'Write to the author with questions, prayer requests or speaking invitations. Subscribe to get new articles by email.',
  })
  docs.push({
    id: 'page:photos',
    kind: 'page',
    url: '/photos',
    title: 'Photos',
    description: PHOTOS_DESCRIPTION,
    date: null,
    tags: [],
    body: extractPhotoCaptions(photosSource).join('. '),
  })
  return { version: 1, docs }
}

function main() {
  const rootDir = process.cwd()
  let index
  try {
    index = buildIndex(rootDir)
  } catch (err) {
    console.error('gen-search-index: ' + err.message)
    process.exit(1)
  }
  const json = JSON.stringify(index) + '\n'
  const publicDir = path.join(rootDir, 'public')
  fs.mkdirSync(publicDir, { recursive: true })
  fs.writeFileSync(path.join(publicDir, 'search-index.json'), json)
  console.log(`gen-search-index: wrote public/search-index.json (${index.docs.length} docs, ${Buffer.byteLength(json)} bytes)`)
}

module.exports = { markdownToText, extractPhotoCaptions, tagSlug, buildIndex }

if (require.main === module) main()
