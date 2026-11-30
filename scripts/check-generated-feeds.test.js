'use strict'
// End-to-end tests for scripts/check-generated-feeds.js using node:test.
// Checker tests build a throwaway git repo in os.tmpdir(); no network. The gen-rss.js tests
// run the real scripts/gen-rss.js (reading the real posts/) with cwd = a temp dir, writing only there.
// Run: node --test scripts/check-generated-feeds.test.js
const { test, after } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const { spawnSync } = require('node:child_process')

const SCRIPT = process.env.CHECK_FEEDS_SCRIPT
  ? path.resolve(process.env.CHECK_FEEDS_SCRIPT)
  : path.resolve(__dirname, 'check-generated-feeds.js')

const tmpDirs = []
after(() => {
  for (const d of tmpDirs) fs.rmSync(d, { recursive: true, force: true })
})

const BASE_URL = 'https://example.test'
const post = (slug) => `${BASE_URL}/posts/${slug}`

function feedXml({ items, buildDate = 'Mon, 01 Jan 2024 00:00:00 GMT', channelLink = BASE_URL }) {
  const body = items
    .map(
      (slug) =>
        `<item><title><![CDATA[${slug}]]></title><link>${post(slug)}</link>` +
        `<guid>${post(slug)}</guid><pubDate>Mon, 01 Jan 2024 00:00:00 GMT</pubDate></item>`
    )
    .join('\n')
  return (
    `<?xml version="1.0" encoding="UTF-8"?>\n<rss version="2.0"><channel>\n` +
    `<title>Test Blog</title><link>${channelLink}</link>` +
    `<lastBuildDate>${buildDate}</lastBuildDate>\n${body}\n</channel></rss>\n`
  )
}

function sitemapXml({ slugs, lastmod = '2024-01-01T00:00:00.000Z' }) {
  const body = slugs
    .map((s) => `<url><loc>${post(s)}</loc><lastmod>${lastmod}</lastmod></url>`)
    .join('')
  return (
    `<?xml version="1.0" encoding="UTF-8"?>\n` +
    `<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${body}</urlset>\n`
  )
}

function git(cwd, args) {
  const r = spawnSync(
    'git',
    ['-c', 'user.name=Test', '-c', 'user.email=test@example.test', '-c', 'commit.gpgsign=false', ...args],
    { cwd, encoding: 'utf8' }
  )
  assert.equal(r.status, 0, `git ${args.join(' ')} failed: ${r.stderr}`)
  return r
}

// Creates a committed repo with the given fixtures; returns its path.
function makeRepo({ feed = feedXml({ items: ['a', 'b'] }), sitemap = sitemapXml({ slugs: ['a', 'b'] }) } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'check-feeds-'))
  tmpDirs.push(dir)
  git(dir, ['init', '-q'])
  fs.mkdirSync(path.join(dir, 'public'))
  fs.writeFileSync(path.join(dir, 'public', 'feed.xml'), feed)
  fs.writeFileSync(path.join(dir, 'public', 'sitemap-0.xml'), sitemap)
  git(dir, ['add', '.'])
  git(dir, ['commit', '-q', '-m', 'fixtures'])
  return dir
}

function write(dir, name, content) {
  fs.writeFileSync(path.join(dir, 'public', name), content)
}

function run(dir, args = [], env = {}) {
  const e = { ...process.env, ...env }
  if (!('GITHUB_ACTIONS' in env)) delete e.GITHUB_ACTIONS
  return spawnSync(process.execPath, [SCRIPT, ...args], { cwd: dir, encoding: 'utf8', env: e })
}

test('(a) identical tree exits 0 with OK line', () => {
  const dir = makeRepo()
  const r = run(dir)
  assert.equal(r.status, 0, r.stdout + r.stderr)
  assert.match(r.stdout, /check-generated-feeds: OK \(2 feed items, 2 sitemap URLs\)/)
})

test('(b) lastBuildDate/lastmod changes and reordered items exit 0', () => {
  const dir = makeRepo()
  write(dir, 'feed.xml', feedXml({ items: ['b', 'a'], buildDate: 'Tue, 02 Feb 2027 10:00:00 GMT' }))
  write(dir, 'sitemap-0.xml', sitemapXml({ slugs: ['b', 'a'], lastmod: '2027-02-02T10:00:00.000Z' }))
  // precondition: files really differ from the committed bytes
  assert.notEqual(
    fs.readFileSync(path.join(dir, 'public', 'feed.xml'), 'utf8'),
    git(dir, ['show', 'HEAD:public/feed.xml']).stdout
  )
  const r = run(dir)
  assert.equal(r.status, 0, r.stdout + r.stderr)
  assert.match(r.stdout, /OK/)
})

test('(c) feed item removed exits 1 with stale line naming the URL', () => {
  const dir = makeRepo()
  write(dir, 'feed.xml', feedXml({ items: ['a'] }))
  const r = run(dir)
  assert.equal(r.status, 1, r.stdout + r.stderr)
  assert.ok(
    r.stdout.includes(`public/feed.xml: stale in committed: ${post('b')}`),
    r.stdout
  )
  assert.doesNotMatch(r.stdout, /missing from committed/)
  assert.match(r.stdout, /npm run build/)
})

test('(d) feed item added exits 1 with missing line naming the URL', () => {
  const dir = makeRepo()
  write(dir, 'feed.xml', feedXml({ items: ['a', 'b', 'c'] }))
  const r = run(dir)
  assert.equal(r.status, 1, r.stdout + r.stderr)
  assert.ok(
    r.stdout.includes(`public/feed.xml: missing from committed: ${post('c')}`),
    r.stdout
  )
  assert.doesNotMatch(r.stdout, /stale in committed/)
})

test('(e) sitemap loc added exits 1 naming public/sitemap-0.xml', () => {
  const dir = makeRepo()
  write(dir, 'sitemap-0.xml', sitemapXml({ slugs: ['a', 'b', 'z'] }))
  const r = run(dir)
  assert.equal(r.status, 1, r.stdout + r.stderr)
  assert.ok(
    r.stdout.includes(`public/sitemap-0.xml: missing from committed: ${post('z')}`),
    r.stdout
  )
  assert.doesNotMatch(r.stdout, /public\/feed\.xml:/)
})

test('(f) missing public/feed.xml exits 2 and mentions npm run build', () => {
  const dir = makeRepo()
  fs.rmSync(path.join(dir, 'public', 'feed.xml'))
  const r = run(dir)
  assert.equal(r.status, 2, r.stdout + r.stderr)
  assert.match(r.stderr, /npm run build/)
  assert.equal(r.stdout, '')
})

test('(g) --base with unknown ref exits 2 naming the ref', () => {
  const dir = makeRepo()
  const r = run(dir, ['--base', 'no-such-ref'])
  assert.equal(r.status, 2, r.stdout + r.stderr)
  assert.match(r.stderr, /no-such-ref/)
})

test('(h) GITHUB_ACTIONS=true with a difference emits one ::error annotation naming the URL, hint once', () => {
  const dir = makeRepo()
  write(dir, 'feed.xml', feedXml({ items: ['a', 'b', 'c'] }))
  const r = run(dir, [], { GITHUB_ACTIONS: 'true' })
  assert.equal(r.status, 1, r.stdout + r.stderr)
  const errs = r.stdout.split('\n').filter((l) => l.startsWith('::error'))
  assert.equal(errs.length, 1, r.stdout)
  assert.match(errs[0], /^::error file=public\/feed\.xml::/)
  assert.ok(errs[0].includes(`missing from committed: ${post('c')}`), errs[0])
  assert.equal(r.stdout.split('npm run build').length - 1, 1, r.stdout)
  assert.ok(r.stdout.includes(`public/feed.xml: missing from committed: ${post('c')}`), r.stdout)
  // negative: without GITHUB_ACTIONS no annotation is emitted and the hint is printed once
  const plain = run(dir)
  assert.equal(plain.status, 1)
  assert.doesNotMatch(plain.stdout, /::error/)
  assert.equal(plain.stdout.split('npm run build').length - 1, 1, plain.stdout)
})

test('(i) channel-level link change alone exits 0', () => {
  const dir = makeRepo()
  write(dir, 'feed.xml', feedXml({ items: ['a', 'b'], channelLink: 'https://other.example.test' }))
  const r = run(dir)
  assert.equal(r.status, 0, r.stdout + r.stderr)
  assert.match(r.stdout, /OK \(2 feed items/)
})

test('(j) --help exits 0 with usage, outside any git repo', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'check-feeds-nogit-'))
  tmpDirs.push(dir)
  for (const flag of ['--help', '-h']) {
    const r = run(dir, [flag])
    assert.equal(r.status, 0, r.stdout + r.stderr)
    assert.ok(r.stdout.startsWith('Usage: node scripts/check-generated-feeds.js'), r.stdout)
    assert.equal(r.stderr, '')
  }
})

test('(k) GITHUB_ACTIONS=true with 7 removed items lists 5 URLs and "and 2 more"', () => {
  const slugs = ['a', 'b', 'c', 'd', 'e', 'f', 'g']
  const dir = makeRepo({ feed: feedXml({ items: slugs }), sitemap: sitemapXml({ slugs: ['a'] }) })
  write(dir, 'feed.xml', feedXml({ items: [] }))
  const r = run(dir, [], { GITHUB_ACTIONS: 'true' })
  assert.equal(r.status, 1, r.stdout + r.stderr)
  const errs = r.stdout.split('\n').filter((l) => l.startsWith('::error'))
  assert.equal(errs.length, 1, r.stdout)
  assert.equal(errs[0].split('stale in committed: ').length - 1, 5, errs[0])
  assert.ok(errs[0].includes('; and 2 more'), errs[0])
  assert.ok(errs[0].includes(post('a')) && !errs[0].includes(post('f')), errs[0])
  assert.equal(r.stdout.split('npm run build').length - 1, 1, r.stdout)
})

test('(l) unknown flag exits 2 with a single stderr line ending (see --help)', () => {
  const dir = makeRepo()
  const r = run(dir, ['--bogus'])
  assert.equal(r.status, 2, r.stdout + r.stderr)
  assert.equal(r.stdout, '')
  assert.equal(r.stderr.trimEnd().split('\n').length, 1, r.stderr)
  assert.match(r.stderr, /\(see --help\)\n$/)
  const combo = run(dir, ['--help', '--base', 'HEAD'])
  assert.equal(combo.status, 2, combo.stdout + combo.stderr)
})

// --- scripts/gen-rss.js ---
const GEN_RSS = path.resolve(__dirname, 'gen-rss.js')

function genFeed(env = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gen-rss-'))
  tmpDirs.push(dir)
  fs.mkdirSync(path.join(dir, 'public'))
  const e = { ...process.env, ...env }
  if (!('SITE_URL' in env)) delete e.SITE_URL
  const r = spawnSync(process.execPath, [GEN_RSS], { cwd: dir, encoding: 'utf8', env: e })
  assert.equal(r.status, 0, r.stdout + r.stderr)
  return fs.readFileSync(path.join(dir, 'public', 'feed.xml'), 'utf8')
}

function feedItems(xml) {
  return [...xml.matchAll(/<item>([\s\S]*?)<\/item>/g)].map((m) => {
    const get = (tag) => new RegExp(`<${tag}\\b[^>]*>([\\s\\S]*?)</${tag}>`).exec(m[1])[1].trim()
    return { link: get('link'), guid: get('guid'), pubDate: get('pubDate') }
  })
}

test('(m) gen-rss: absolute item links/guids from SITE_URL, default moedim.dev', () => {
  const items = feedItems(genFeed())
  assert.ok(items.length > 0)
  for (const it of items) {
    assert.ok(it.link.startsWith('https://moedim.dev/posts/'), it.link)
    assert.ok(it.guid.startsWith('https://moedim.dev/posts/'), it.guid)
  }
  const xml = genFeed({ SITE_URL: 'https://example.test/' })
  const custom = feedItems(xml)
  assert.equal(custom.length, items.length)
  for (const it of custom) {
    assert.ok(it.link.startsWith('https://example.test/posts/'), it.link)
    assert.ok(it.guid.startsWith('https://example.test/posts/'), it.guid)
    assert.ok(!it.link.includes('//posts') && !it.guid.includes('//posts'))
  }
  assert.match(xml, /<link>https:\/\/example\.test<\/link>/)
  assert.match(xml, /<channel>\s*<title><!\[CDATA\[Moedim\.dev - Appointed Times\]\]><\/title>\s*<description><!\[CDATA\[Messianic Judaism and beyond\]\]><\/description>/)
  assert.match(xml, /<atom:link href="https:\/\/example\.test\/feed\.xml"/)
})

test('(n) gen-rss: deterministic, timezone-independent, lastBuildDate = newest post', () => {
  const a = genFeed({ TZ: 'UTC' })
  assert.equal(genFeed({ TZ: 'UTC' }), a)
  assert.equal(genFeed({ TZ: 'America/New_York' }), a)
  const items = feedItems(a)
  const build = /<lastBuildDate>([^<]*)<\/lastBuildDate>/.exec(a)[1]
  assert.equal(build, items[0].pubDate)
  assert.ok(Date.now() - new Date(build).getTime() > 60 * 1000)
})

test('(o) gen-rss: items ordered by date desc, then slug descending', () => {
  const items = feedItems(genFeed())
  for (let i = 1; i < items.length; i++) {
    const prev = items[i - 1]
    const cur = items[i]
    const pd = new Date(prev.pubDate).getTime()
    const cd = new Date(cur.pubDate).getTime()
    assert.ok(pd >= cd, `${prev.link} before ${cur.link}`)
    if (pd === cd) assert.ok(prev.link > cur.link, `${prev.link} should sort before ${cur.link}`)
  }
})
