'use strict'
// Tests for search & AI indexing: robots.txt crawler policy, sitemap lastmod, 404 handling, llms.txt,
// verification meta tags and the IndexNow notifier. No network: IndexNow uses a fake fetch and the global fetch is stubbed to throw.
// SEARCH_INDEXING_TEST_ROOT points at an alternate repo copy (used for mutation checks).
// Run: node --test scripts/search-indexing.test.js
const { test, describe, before, after } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const vm = require('node:vm')
const { spawnSync } = require('node:child_process')
const { pathToFileURL } = require('node:url')

const ROOT = process.env.SEARCH_INDEXING_TEST_ROOT
  ? path.resolve(process.env.SEARCH_INDEXING_TEST_ROOT)
  : path.resolve(__dirname, '..')

const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8')
// Draft rule: the one contract in app/lib/posts/draft.mjs (never hand-copied). Drafts never reach the sitemap, feed or llms.txt.
const { isDraft } = require(path.join(__dirname, '..', 'app/lib/posts/draft.mjs'))
const isPublishedFile = (n) => !isDraft(require('gray-matter')(fs.readFileSync(path.join(ROOT, 'posts', n), 'utf8')).data)
const readJson = (rel) => JSON.parse(read(rel))
const loadFresh = (rel) => {
  const file = path.join(ROOT, rel)
  delete require.cache[require.resolve(file)]
  return require(file)
}
const tmpDir = (prefix) => fs.mkdtempSync(path.join(os.tmpdir(), prefix))
const rmTmp = (dir) => fs.rmSync(dir, { recursive: true, force: true })

const EXPECTED_CRAWLERS = [
  'GPTBot', 'OAI-SearchBot', 'ChatGPT-User', 'ClaudeBot', 'Claude-User', 'Claude-SearchBot', 'PerplexityBot',
  'Perplexity-User', 'Google-Extended', 'Applebot-Extended', 'CCBot', 'Meta-ExternalAgent', 'Amazonbot',
  'Bytespider', 'DuckAssistBot', 'cohere-ai',
]

// ---------------------------------------------------------------- robots.txt
describe('robots.txt', () => {
  let cfg
  before(() => {
    cfg = loadFresh('next-sitemap.config.js')
  })

  test('policies are * then the 16 AI crawlers in order, all allow "/" with no disallow', () => {
    const { policies } = cfg.robotsTxtOptions
    assert.equal(policies.length, 17)
    assert.deepEqual(policies.map((p) => p.userAgent), ['*', ...EXPECTED_CRAWLERS])
    for (const p of policies) {
      assert.equal(p.allow, '/', p.userAgent)
      assert.equal(p.disallow, undefined, p.userAgent)
    }
  })

  test('AI_CRAWLERS is the 16 crawlers and is frozen', () => {
    assert.deepEqual([...cfg.AI_CRAWLERS], EXPECTED_CRAWLERS)
    assert.ok(Object.isFrozen(cfg.AI_CRAWLERS))
  })

  test('committed public/robots.txt has Allow / under every bot, plus Host and Sitemap', () => {
    const lines = read('public/robots.txt').split(/\r?\n/)
    for (const bot of ['*', ...EXPECTED_CRAWLERS]) {
      const i = lines.indexOf(`User-agent: ${bot}`)
      assert.ok(i >= 0, `missing User-agent: ${bot}`)
      assert.equal(lines[i + 1], 'Allow: /', bot)
    }
    assert.ok(lines.includes('Host: https://moedim.dev'))
    assert.ok(lines.includes('Sitemap: https://moedim.dev/sitemap.xml'))
    assert.ok(!lines.some((l) => /^Disallow:\s*\S/.test(l)))
  })

  test('exclude still holds the non-indexable routes', () => {
    for (const p of ['/offline', '/feasts.ics', '/tags', '/tags/*', '/posts/*/og.png']) {
      assert.ok(cfg.exclude.includes(p), p)
    }
  })
})

// ---------------------------------------------------------------- sitemap lastmod
describe('sitemap lastmod', () => {
  let cfg
  before(() => {
    cfg = loadFresh('next-sitemap.config.js')
  })

  test('postLastmod returns the post date as UTC midnight ISO', () => {
    assert.equal(cfg.postLastmod('a-jewish-kingdom'), '2024-12-05T00:00:00.000Z')
  })

  test('postLastmod returns null for a missing slug, never throws', () => {
    assert.equal(cfg.postLastmod('no-such-post-xyz'), null)
    assert.equal(cfg.postLastmod('../../etc/passwd'), null)
  })

  test('config still evaluates under the vm pin used by search.test.js', () => {
    const mod = { exports: {} }
    vm.runInNewContext(read('next-sitemap.config.js'), { module: mod, process: { env: {} } })
    assert.ok(mod.exports.exclude.includes('/tags'))
    assert.equal(typeof mod.exports.transform, 'function')
  })

  test('transform gives a post URL its post date, not the build time', async () => {
    const out = await cfg.transform({ autoLastmod: true, changefreq: 'daily', priority: 0.7 }, '/posts/a-jewish-kingdom')
    assert.equal(out.loc, '/posts/a-jewish-kingdom')
    assert.equal(out.lastmod, '2024-12-05T00:00:00.000Z')
    assert.equal(out.changefreq, 'daily')
    assert.equal(out.priority, 0.7)
    assert.deepEqual(out.alternateRefs, [])
  })

  test('transform gives a non-post URL a fresh ISO time', async () => {
    const before = Date.now()
    const out = await cfg.transform({ autoLastmod: true }, '/about')
    const t = new Date(out.lastmod).getTime()
    assert.ok(t >= before - 1000 && t <= Date.now() + 1000, out.lastmod)
    assert.equal(new Date(out.lastmod).toISOString(), out.lastmod)
  })

  test('transform does not throw for a missing post slug and falls back to a fresh time', async () => {
    const out = await cfg.transform({ autoLastmod: true }, '/posts/no-such-post-xyz')
    assert.equal(new Date(out.lastmod).toISOString(), out.lastmod)
    assert.notEqual(out.lastmod, '2024-12-05T00:00:00.000Z')
  })

  test('transform leaves lastmod undefined without autoLastmod for a non-post', async () => {
    const out = await cfg.transform({}, '/about')
    assert.equal(out.lastmod, undefined)
  })

  test('committed sitemap post lastmods equal postLastmod for every post file', () => {
    const xml = read('public/sitemap-0.xml')
    const slugs = fs.readdirSync(path.join(ROOT, 'posts')).filter((n) => /\.md$/.test(n) && !n.startsWith('index.') && isPublishedFile(n)).map((n) => n.replace(/\.md$/, ''))
    assert.ok(slugs.length > 0)
    for (const slug of slugs) {
      const m = new RegExp(`<loc>https://moedim\\.dev/posts/${slug.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}</loc><lastmod>([^<]*)</lastmod>`).exec(xml)
      assert.ok(m, `no sitemap entry for ${slug}`)
      assert.equal(m[1], cfg.postLastmod(slug), slug)
    }
  })
})

// ---------------------------------------------------------------- 404 handling
describe('404 handling', () => {
  test('staticwebapp.config.json has no navigationFallback, rewrites 404 to /404.html, keeps .ics mime', () => {
    const swa = readJson('staticwebapp.config.json')
    assert.equal('navigationFallback' in swa, false)
    assert.deepEqual(swa.responseOverrides['404'], { rewrite: '/404.html' })
    assert.equal(swa.mimeTypes['.ics'], 'text/calendar')
  })
})

// ---------------------------------------------------------------- llms.txt
describe('llms.txt', () => {
  const SITE = 'https://moedim.dev'
  let buildLlmsTxt
  let text
  before(async () => {
    ;({ buildLlmsTxt } = loadFresh('scripts/gen-llms.js'))
    text = await buildLlmsTxt(ROOT, SITE)
  })

  test('sections appear in order: Posts, Series, Pages, Related sites, Optional', () => {
    const heads = text.split('\n').filter((l) => l.startsWith('## '))
    assert.deepEqual(heads, ['## Posts', '## Series', '## Pages', '## Related sites', '## Optional'])
    assert.ok(text.startsWith('# Moedim.dev - Appointed Times\n\n> '))
  })

  test('Posts has one absolute line per post in feed order', () => {
    const feed = read('public/feed.xml')
    const feedSlugs = [...feed.matchAll(/<link>https:\/\/moedim\.dev\/posts\/([^<]+)<\/link>/g)].map((m) => m[1])
    const section = text.split('## Posts\n')[1].split('\n## ')[0]
    const lines = section.split('\n').filter((l) => l.startsWith('- '))
    const slugs = lines.map((l) => /\]\(https:\/\/moedim\.dev\/posts\/([^)]+)\)/.exec(l)[1])
    assert.ok(feedSlugs.length >= 28)
    assert.deepEqual(slugs, feedSlugs)
    const postFiles = fs.readdirSync(path.join(ROOT, 'posts')).filter((n) => /\.md$/.test(n) && !n.startsWith('index.') && isPublishedFile(n))
    assert.equal(lines.length, postFiles.length)
  })

  test('Series lists every series with its part count, in getSeries order', async () => {
    const matter = require('gray-matter')
    const { getSeries } = await import(pathToFileURL(path.join(ROOT, 'app/lib/series/series.mjs')).href)
    const dir = path.join(ROOT, 'posts')
    const posts = fs
      .readdirSync(dir)
      .filter((n) => !n.startsWith('index.') && /\.mdx?$/.test(n))
      .map((n) => ({ n, data: matter(fs.readFileSync(path.join(dir, n))).data }))
      .filter(({ data }) => !isDraft(data))
      .map(({ n, data }) => {
        const m = /^(\d{4})\D+(\d{1,2})\D+(\d{1,2})/.exec(String(data.date).trim())
        return { slug: n.replace(/\.mdx?$/, ''), title: data.title, series: data.series, date: data.date instanceof Date ? data.date : new Date(Date.UTC(+m[1], +m[2] - 1, +m[3])) }
      })
    const expected = getSeries(posts).map((s) => `- [${s.name}](https://moedim.dev/series/${s.slug}): ${s.posts.length} parts`)
    assert.ok(expected.length >= 1)
    const section = text.split('## Series\n')[1].split('\n## ')[0]
    assert.deepEqual(section.trim().split('\n'), expected)
  })

  test('Pages and Optional lines are pinned in full', () => {
    const pages = text.split('## Pages\n')[1].split('\n## ')[0].trim().split('\n')
    assert.deepEqual(pages, [
      '- [Feast Calendar](https://moedim.dev/feasts): The upcoming biblical feasts and festivals with their dates, each linked to the posts about it.',
      '- [Apps](https://moedim.dev/apps): Companion apps on other moedim.dev subdomains: the Hebrew Bible Reader, The Story of Hanukkah and Shoresh.',
      '- [Scripture index](https://moedim.dev/scripture): Every Bible passage cited in the posts, by book and chapter, with links to the posts that cite it.',
      '- [Glossary](https://moedim.dev/glossary): Plain definitions of the Hebrew and Messianic terms used in the posts, from A to Z.',
      '- [Search](https://moedim.dev/search): Search every Moedim.dev post, tag and page.',
      '- [About](https://moedim.dev/about): About Moedim.dev and its author.',
      '- [Contact](https://moedim.dev/contact): Write to the author with questions, prayer requests or speaking invitations, and get new articles by email.',
    ])
    const optional = text.split('## Optional\n')[1].trim().split('\n')
    assert.deepEqual(optional, [
      '- [RSS feed](https://moedim.dev/feed.xml): Every post, newest first.',
      '- [Sitemap](https://moedim.dev/sitemap.xml): Every indexable URL.',
    ])
  })

  test('Related sites lists every companion app from the registry', async () => {
    const { COMPANION_APPS } = await import(pathToFileURL(path.join(ROOT, 'app/lib/apps/apps.mjs')).href)
    const one = (s) => String(s).replace(/\s+/g, ' ').trim()
    const expected = COMPANION_APPS.map((a) => `- [${one(a.name)}](${a.url.replace(/\/+$/, '')}): ${one(a.description)}`)
    assert.ok(expected.length >= 1)
    assert.ok(text.includes('## Related sites\n'), 'Related sites section missing')
    const section = text.split('## Related sites\n')[1].split('\n## ')[0]
    assert.deepEqual(section.trim().split('\n'), expected)
    assert.ok(section.includes('https://bible.moedim.dev)') && section.includes('https://hanukkah.moedim.dev)'))
  })

  test('no CR, exactly one trailing newline, deterministic', async () => {
    assert.ok(!text.includes('\r'))
    assert.ok(text.endsWith('\n') && !text.endsWith('\n\n'))
    assert.equal(await buildLlmsTxt(ROOT, SITE), text)
  })

  describe('fixture root', () => {
    let root
    before(() => {
      root = tmpDir('llms-fixture-')
      fs.mkdirSync(path.join(root, 'posts'))
      fs.mkdirSync(path.join(root, 'app/lib/series'), { recursive: true })
      fs.copyFileSync(path.join(ROOT, 'app/lib/series/series.mjs'), path.join(root, 'app/lib/series/series.mjs'))
      fs.writeFileSync(path.join(root, 'posts/older.md'), '---\ntitle: Older Post\ndate: 2024/1/2\n---\nBody\n')
      fs.writeFileSync(
        path.join(root, 'posts/newer.md'),
        '---\ntitle: "Line one\\nline two"\ndate: 2024/3/4\ndescription: "A  described\\npost"\n---\nBody\n'
      )
    })
    after(() => rmTmp(root))

    test('post without description has no colon; newlines collapse; newest first; trailing slash base normalised', async () => {
      const out = await buildLlmsTxt(root, 'https://example.test/')
      assert.ok(out.includes('- [Line one line two](https://example.test/posts/newer): A described post\n'), out)
      assert.ok(out.includes('- [Older Post](https://example.test/posts/older)\n'), out)
      assert.ok(out.indexOf('posts/newer') < out.indexOf('posts/older'))
      assert.ok(!out.includes('## Series'))
      assert.ok(!out.includes('//posts'))
    })
  })

  test('CLI with a trailing-slash SITE_URL writes public/llms.txt in cwd with no // in URLs', () => {
    const cwd = tmpDir('llms-cli-')
    try {
      fs.mkdirSync(path.join(cwd, 'public'))
      const r = spawnSync(process.execPath, [path.join(ROOT, 'scripts/gen-llms.js')], {
        cwd,
        env: { ...process.env, SITE_URL: 'https://moedim.dev/' },
        encoding: 'utf8',
      })
      assert.equal(r.status, 0, r.stderr)
      assert.match(r.stdout, /gen-llms: wrote public\/llms\.txt \(\d+ posts, \d+ bytes\)/)
      const written = fs.readFileSync(path.join(cwd, 'public/llms.txt'), 'utf8')
      assert.ok(!written.includes('//posts') && !written.includes('dev//'))
      assert.ok(written.includes('](https://moedim.dev/posts/a-jewish-kingdom)'))
    } finally {
      rmTmp(cwd)
    }
  })

  test('build script runs gen-llms after gen-rss and before next build; llms.txt is gitignored', () => {
    const build = readJson('package.json').scripts.build
    const rss = build.indexOf('gen-rss.js')
    const llms = build.indexOf('gen-llms.js')
    const nb = build.indexOf('next build')
    assert.ok(rss >= 0 && llms > rss && nb > llms, build)
    assert.ok(read('.gitignore').split(/\r?\n/).map((l) => l.trim()).includes('public/llms.txt'))
  })
})

// ---------------------------------------------------------------- verification tags
describe('verification tags', () => {
  let verificationMetadata
  let VERIFICATION_ENV
  before(async () => {
    ;({ verificationMetadata, VERIFICATION_ENV } = await import(pathToFileURL(path.join(ROOT, 'app/lib/seo/verification.mjs')).href))
  })

  test('VERIFICATION_ENV names the four env vars and is frozen', () => {
    assert.deepEqual({ ...VERIFICATION_ENV }, {
      google: 'GOOGLE_SITE_VERIFICATION',
      bing: 'BING_SITE_VERIFICATION',
      yandex: 'YANDEX_SITE_VERIFICATION',
      baidu: 'BAIDU_SITE_VERIFICATION',
    })
    assert.ok(Object.isFrozen(VERIFICATION_ENV))
  })

  test('no env values gives undefined', () => {
    assert.equal(verificationMetadata({}), undefined)
  })

  test('all four values map to google, yandex and other', () => {
    assert.deepEqual(
      verificationMetadata({
        GOOGLE_SITE_VERIFICATION: 'g',
        BING_SITE_VERIFICATION: 'b',
        YANDEX_SITE_VERIFICATION: 'y',
        BAIDU_SITE_VERIFICATION: 'd',
      }),
      { google: 'g', yandex: 'y', other: { 'msvalidate.01': 'b', 'baidu-site-verification': 'd' } }
    )
  })

  test('only Bing gives only other["msvalidate.01"]', () => {
    assert.deepEqual(verificationMetadata({ BING_SITE_VERIFICATION: 'b' }), { other: { 'msvalidate.01': 'b' } })
  })

  test('blank and whitespace values are ignored; values are trimmed', () => {
    assert.equal(verificationMetadata({ GOOGLE_SITE_VERIFICATION: '', BING_SITE_VERIFICATION: '   ' }), undefined)
    assert.deepEqual(verificationMetadata({ GOOGLE_SITE_VERIFICATION: '  g  ' }), { google: 'g' })
  })

  test('null env does not throw and gives undefined', () => {
    assert.equal(verificationMetadata(null), undefined)
  })

  test('app/layout.tsx wires verificationMetadata and does not import lib/seo/seo', () => {
    const layout = read('app/layout.tsx')
    assert.ok(layout.includes('verification: verificationMetadata()'))
    assert.ok(layout.includes('./lib/seo/verification.mjs'))
    assert.ok(!/lib\/seo\/seo/.test(layout))
  })
})

// ---------------------------------------------------------------- IndexNow
describe('IndexNow', () => {
  const KEY = '71816331e9cc3f0057ea6f2d347b4f02'
  let nowMod
  let realFetch
  let fetchCalls
  const dirs = []

  const sitemapDir = (files) => {
    const dir = tmpDir('indexnow-')
    dirs.push(dir)
    for (const [name, body] of Object.entries(files)) fs.writeFileSync(path.join(dir, name), body)
    return dir
  }
  const sm = (...locs) => `<urlset>${locs.map((l) => `<url><loc>${l}</loc></url>`).join('')}</urlset>`
  const fakeFetch = (status) => {
    const calls = []
    const fn = async (url, init) => {
      calls.push({ url, init })
      return { status }
    }
    fn.calls = calls
    return fn
  }

  before(() => {
    nowMod = loadFresh('scripts/indexnow.js')
    realFetch = globalThis.fetch
    fetchCalls = 0
    globalThis.fetch = () => {
      fetchCalls++
      throw new Error('network access is forbidden in tests')
    }
  })
  after(() => {
    globalThis.fetch = realFetch
    for (const d of dirs) rmTmp(d)
  })

  test('key file content equals INDEXNOW_KEY and is 32 hex chars', () => {
    const file = read(`public/${KEY}.txt`).trim()
    assert.equal(file, nowMod.INDEXNOW_KEY)
    assert.equal(nowMod.INDEXNOW_KEY, KEY)
    assert.match(file, /^[0-9a-f]{32}$/)
  })

  test('collectUrls skips sitemap.xml, dedupes and sorts', () => {
    const dir = sitemapDir({
      'sitemap.xml': sm('https://moedim.dev/index-only'),
      'sitemap-0.xml': sm('https://moedim.dev/b', 'https://moedim.dev/a', 'https://moedim.dev/b'),
      'sitemap-1.xml': sm('https://moedim.dev/a', 'https://moedim.dev/c'),
      'other.xml': sm('https://moedim.dev/ignored'),
    })
    assert.deepEqual(nowMod.collectUrls(dir), ['https://moedim.dev/a', 'https://moedim.dev/b', 'https://moedim.dev/c'])
  })

  test('collectUrls returns [] for a missing dir', () => {
    assert.deepEqual(nowMod.collectUrls(path.join(os.tmpdir(), 'definitely-missing-indexnow-dir')), [])
  })

  test('buildPayload filters foreign hosts and builds host/key/keyLocation', () => {
    const p = nowMod.buildPayload(['https://moedim.dev/a', 'https://evil.example/x', 'not a url', 'https://moedim.dev/b'], 'https://moedim.dev')
    assert.deepEqual(p, {
      host: 'moedim.dev',
      key: KEY,
      keyLocation: `https://moedim.dev/${KEY}.txt`,
      urlList: ['https://moedim.dev/a', 'https://moedim.dev/b'],
    })
  })

  test('buildPayload caps at 10000 URLs when fed 10001', () => {
    const urls = Array.from({ length: 10001 }, (_, i) => `https://moedim.dev/p/${i}`)
    assert.equal(nowMod.buildPayload(urls, 'https://moedim.dev').urlList.length, 10000)
    assert.equal(nowMod.buildPayload(urls.slice(0, 10000), 'https://moedim.dev').urlList.length, 10000)
  })

  test('submit POSTs JSON to ENDPOINT and reports ok for 200 and 202', async () => {
    assert.equal(nowMod.ENDPOINT, 'https://api.indexnow.org/indexnow')
    const payload = { host: 'moedim.dev', key: KEY, keyLocation: 'x', urlList: ['https://moedim.dev/a'] }
    for (const status of [200, 202]) {
      const f = fakeFetch(status)
      const r = await nowMod.submit(payload, f)
      assert.deepEqual(r, { ok: true, status })
      assert.equal(f.calls.length, 1)
      assert.equal(f.calls[0].url, nowMod.ENDPOINT)
      assert.equal(f.calls[0].init.method, 'POST')
      assert.match(f.calls[0].init.headers['Content-Type'], /^application\/json/)
      assert.deepEqual(JSON.parse(f.calls[0].init.body), payload)
    }
  })

  test('submit reports not ok for HTTP 500 and 429', async () => {
    for (const status of [500, 429]) {
      assert.deepEqual(await nowMod.submit({}, fakeFetch(status)), { ok: false, status })
    }
  })

  test('submit with a rejecting fetch returns { ok:false, status:0, error } and does not throw', async () => {
    const boom = new Error('boom')
    const r = await nowMod.submit({}, () => Promise.reject(boom))
    assert.equal(r.ok, false)
    assert.equal(r.status, 0)
    assert.equal(r.error, boom)
  })

  test('main submits on 202 and logs the count', async () => {
    const dir = sitemapDir({ 'sitemap-0.xml': sm('https://moedim.dev/a', 'https://moedim.dev/b') })
    const logs = []
    const f = fakeFetch(202)
    const r = await nowMod.main({ dir, siteUrl: 'https://moedim.dev', fetchImpl: f, log: (m) => logs.push(m), warn: (m) => logs.push(m) })
    assert.equal(r.ok, true)
    assert.equal(r.status, 202)
    assert.equal(f.calls.length, 1)
    assert.deepEqual(logs, ['indexnow: submitted 2 URLs (HTTP 202)'])
  })

  test('main on HTTP 500 warns and resolves without throwing', async () => {
    const dir = sitemapDir({ 'sitemap-0.xml': sm('https://moedim.dev/a') })
    const warns = []
    const r = await nowMod.main({ dir, siteUrl: 'https://moedim.dev', fetchImpl: fakeFetch(500), log: () => {}, warn: (m) => warns.push(m) })
    assert.equal(r.ok, false)
    assert.equal(r.status, 500)
    assert.equal(warns.length, 1)
    assert.match(warns[0], /^::warning::indexnow: submission failed \(HTTP 500\)/)
  })

  test('main with a rejected fetch warns and resolves', async () => {
    const dir = sitemapDir({ 'sitemap-0.xml': sm('https://moedim.dev/a') })
    const warns = []
    const r = await nowMod.main({ dir, siteUrl: 'https://moedim.dev', fetchImpl: () => Promise.reject(new Error('netdown')), log: () => {}, warn: (m) => warns.push(m) })
    assert.equal(r.ok, false)
    assert.equal(r.status, 0)
    assert.match(warns[0], /::warning::indexnow: submission failed \(HTTP 0\): netdown/)
  })

  test('main on an empty dir is skipped with no fetch', async () => {
    const dir = sitemapDir({})
    const logs = []
    const f = fakeFetch(202)
    const r = await nowMod.main({ dir, siteUrl: 'https://moedim.dev', fetchImpl: f, log: (m) => logs.push(m), warn: (m) => logs.push(m) })
    assert.equal(r.skipped, true)
    assert.equal(f.calls.length, 0)
    assert.deepEqual(logs, [`indexnow: no sitemap URLs in ${dir}; skipped`])
  })

  test('main with only foreign-host URLs is skipped with the host-specific message and no fetch', async () => {
    const dir = sitemapDir({ 'sitemap-0.xml': sm('https://other.example/a', 'https://other.example/b') })
    const logs = []
    const f = fakeFetch(202)
    const r = await nowMod.main({ dir, siteUrl: 'https://moedim.dev', fetchImpl: f, log: (m) => logs.push(m), warn: (m) => logs.push(m) })
    assert.equal(r.skipped, true)
    assert.equal(f.calls.length, 0)
    assert.deepEqual(logs, [`indexnow: no sitemap URLs on moedim.dev in ${dir}; skipped`])
  })

  test('main dryRun logs the payload and makes no fetch', async () => {
    const dir = sitemapDir({ 'sitemap-0.xml': sm('https://moedim.dev/a') })
    const logs = []
    const f = fakeFetch(202)
    const r = await nowMod.main({ dir, siteUrl: 'https://moedim.dev', fetchImpl: f, dryRun: true, log: (m) => logs.push(m), warn: (m) => logs.push(m) })
    assert.equal(r.dryRun, true)
    assert.equal(f.calls.length, 0)
    assert.equal(r.payload.urlList.length, 1)
    assert.match(logs[0], /^indexnow: dry run, payload \{.*"urlList":\["https:\/\/moedim\.dev\/a"\]/)
  })

  test('main resolves even when both log and warn throw', async () => {
    const dir = sitemapDir({ 'sitemap-0.xml': sm('https://moedim.dev/a') })
    const thrower = () => {
      throw new Error('logger down')
    }
    const r = await nowMod.main({ dir, siteUrl: 'https://moedim.dev', fetchImpl: fakeFetch(500), log: thrower, warn: thrower })
    assert.equal(r.ok, false)
  })

  test('CLI failure still exits 0 and prints ::warning::', () => {
    const cwd = tmpDir('indexnow-cli-')
    dirs.push(cwd)
    fs.mkdirSync(path.join(cwd, 'out'))
    fs.writeFileSync(path.join(cwd, 'out/sitemap-0.xml'), sm('https://moedim.dev/a'))
    const env = { ...process.env, SITE_URL: 'https://moedim.dev' }
    delete env.INDEXNOW_DRY_RUN
    const r = spawnSync(
      process.execPath,
      ['--import', 'data:text/javascript,globalThis.fetch=()=>Promise.reject(new Error("x"))', path.join(ROOT, 'scripts/indexnow.js')],
      { cwd, env, encoding: 'utf8' }
    )
    assert.equal(r.status, 0, r.stderr)
    assert.match(r.stdout, /::warning::indexnow: submission failed \(HTTP 0\): x/)
  })

  describe('deploy.yml', () => {
    let yml
    let VERIFICATION_ENV
    before(async () => {
      yml = read('.github/workflows/deploy.yml')
      ;({ VERIFICATION_ENV } = await import(pathToFileURL(path.join(ROOT, 'app/lib/seo/verification.mjs')).href))
    })

    const step = (name) => {
      const parts = yml.split(/^ {6}- name: /m).slice(1)
      return parts.find((p) => p.startsWith(name + '\n'))
    }

    test('Build step has exactly one vars line for each VERIFICATION_ENV name', () => {
      const build = step('Build')
      assert.ok(build, 'Build step missing')
      const names = Object.values(VERIFICATION_ENV)
      assert.equal(names.length, 4)
      for (const n of names) {
        const hits = build.split('\n').filter((l) => l.trim() === `${n}: \${{ vars.${n} }}`)
        assert.equal(hits.length, 1, n)
      }
    })

    test('Notify IndexNow is the last step with if: success() and continue-on-error', () => {
      const names = [...yml.matchAll(/^ {6}- name: (.+)$/gm)].map((m) => m[1])
      assert.equal(names[names.length - 1], 'Notify IndexNow')
      const notify = step('Notify IndexNow')
      assert.match(notify, /^ {8}if: success\(\)$/m)
      assert.match(notify, /^ {8}continue-on-error: true$/m)
      assert.match(notify, /run: node scripts\/indexnow\.js/)
    })
  })

  test('the global fetch stub was never called by this suite', () => {
    assert.equal(fetchCalls, 0)
  })
})
