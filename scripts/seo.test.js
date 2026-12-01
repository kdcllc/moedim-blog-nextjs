'use strict'
// Tests for the SEO helper (app/lib/seo/seo.mjs), the JsonLd component, the real posts' SEO inputs and static page wiring
// (post page, /series/[slug], home, six static pages, noindex pages, layout).
// Read-only for the repo; no network. SEO_TEST_ROOT points at an alternate repo copy (used for mutation checks).
// Run: node --test scripts/seo.test.js
const { test, describe, before } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const { execFileSync } = require('node:child_process')
const { pathToFileURL } = require('node:url')

const REAL_ROOT = path.resolve(__dirname, '..')
const ROOT = process.env.SEO_TEST_ROOT ? path.resolve(process.env.SEO_TEST_ROOT) : REAL_ROOT
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8')
const real = (name) => require(path.join(REAL_ROOT, 'node_modules', name))
const TS = real('typescript')
const matter = real('gray-matter')
const React = real('react')
const { renderToStaticMarkup } = real('react-dom/server')
const SEO_URL = pathToFileURL(path.join(ROOT, 'app/lib/seo/seo.mjs')).href

let seo
before(async () => {
  seo = await import(SEO_URL)
})

const deepFreeze = (o) => {
  Object.values(o).forEach((v) => v && typeof v === 'object' && deepFreeze(v))
  return Object.freeze(o)
}

describe('constants', () => {
  test('SITE_NAME, DEFAULT_IMAGE (frozen) and default SITE_URL', () => {
    assert.equal(seo.SITE_NAME, 'Moedim.dev')
    assert.ok(Object.isFrozen(seo.DEFAULT_IMAGE))
    assert.deepEqual({ ...seo.DEFAULT_IMAGE }, { url: '/images/icon-512.png', width: 512, height: 512, alt: 'Moedim.dev shofar logo' })
    if (!process.env.SITE_URL) assert.equal(seo.SITE_URL, 'https://moedim.dev')
  })

  test('SITE_URL honours the env override and strips trailing slashes (fresh process)', () => {
    const run = (env) =>
      execFileSync(process.execPath, ['--input-type=module', '-e', `import { SITE_URL, absoluteUrl } from ${JSON.stringify(SEO_URL)}; console.log(SITE_URL + '|' + absoluteUrl('x'))`], {
        env: { ...process.env, ...env },
        encoding: 'utf8',
      }).trim()
    assert.equal(run({ SITE_URL: 'https://example.test///' }), 'https://example.test|https://example.test/x')
    assert.equal(run({ SITE_URL: '' }), 'https://moedim.dev|https://moedim.dev/x')
  })
})

describe('absoluteUrl', () => {
  test('keeps http(s) URLs unchanged', () => {
    assert.equal(absolute('https://a.test/x'), 'https://a.test/x')
    assert.equal(absolute('HTTP://a.test/x'), 'HTTP://a.test/x')
  })
  test('prefixes SITE_URL and ensures a leading slash', () => {
    assert.equal(absolute('/posts/a'), seo.SITE_URL + '/posts/a')
    assert.equal(absolute('posts/a'), seo.SITE_URL + '/posts/a')
    assert.equal(absolute('/'), seo.SITE_URL + '/')
  })
})
const absolute = (p) => seo.absoluteUrl(p)

describe('isoDate', () => {
  test('pads and normalises slash and dash dates by string parsing', () => {
    assert.equal(seo.isoDate('2024/12/05'), '2024-12-05')
    assert.equal(seo.isoDate('2024/1/5'), '2024-01-05')
    assert.equal(seo.isoDate('2024-3-9'), '2024-03-09')
    assert.equal(seo.isoDate('2024-03-09'), '2024-03-09')
    assert.equal(seo.isoDate('2024/12/31'), '2024-12-31')
  })
  test('rejects invalid input', () => {
    for (const v of ['', 'nope', '2024/13/01', '2024/00/10', '2024/12/32', '2024/12/00', '2024/12', '24/12/05', '2024/12/05 '])
      assert.equal(seo.isoDate(v), undefined, String(v))
  })
  test('rejects non-strings (Date, number, null, undefined)', () => {
    for (const v of [new Date(2024, 11, 5), 20241205, null, undefined, {}]) assert.equal(seo.isoDate(v), undefined)
  })
  test('rejects mixed separators', () => {
    assert.equal(seo.isoDate('2024/12-05'), undefined)
    assert.equal(seo.isoDate('2024-12/05'), undefined)
  })
})

describe('pageMetadata', () => {
  test('omits title/description keys when absent; sets canonical', () => {
    const m = seo.pageMetadata({ path: '/about' })
    assert.ok(!('title' in m))
    assert.ok(!('description' in m))
    assert.deepEqual(m.alternates, { canonical: '/about' })
  })
  test('includes title/description when given (even empty description)', () => {
    const m = seo.pageMetadata({ path: '/a', title: 'T', description: 'D' })
    assert.equal(m.title, 'T')
    assert.equal(m.description, 'D')
    assert.equal(seo.pageMetadata({ path: '/a', description: '' }).description, '')
  })
  test('openGraph base: site, locale, default type website, url; never title/description', () => {
    const og = seo.pageMetadata({ path: '/a', title: 'T', description: 'D' }).openGraph
    assert.equal(og.siteName, 'Moedim.dev')
    assert.equal(og.locale, 'en_US')
    assert.equal(og.type, 'website')
    assert.equal(og.url, '/a')
    assert.ok(!('title' in og))
    assert.ok(!('description' in og))
  })
  test('default image copy + summary card when no image', () => {
    const m = seo.pageMetadata({ path: '/a' })
    assert.deepEqual(m.openGraph.images, [{ ...seo.DEFAULT_IMAGE }])
    assert.notEqual(m.openGraph.images[0], seo.DEFAULT_IMAGE)
    assert.equal(m.twitter.card, 'summary')
  })
  test('cover image: leading slash ensured, large card, alt from imageAlt then title', () => {
    const m = seo.pageMetadata({ path: '/a', title: 'T', image: 'images/c.jpg' })
    assert.deepEqual(m.openGraph.images, [{ url: '/images/c.jpg', alt: 'T' }])
    assert.equal(m.twitter.card, 'summary_large_image')
    assert.equal(seo.pageMetadata({ path: '/a', title: 'T', image: '/c.jpg', imageAlt: 'A' }).openGraph.images[0].alt, 'A')
  })
  test('http(s) image kept unchanged', () => {
    assert.equal(seo.pageMetadata({ path: '/a', image: 'https://cdn.test/c.jpg' }).openGraph.images[0].url, 'https://cdn.test/c.jpg')
    assert.equal(seo.pageMetadata({ path: '/a', image: 'http://cdn.test/c.jpg' }).openGraph.images[0].url, 'http://cdn.test/c.jpg')
  })
  test('no alt key when neither imageAlt nor title', () => {
    const img = seo.pageMetadata({ path: '/a', image: '/c.jpg' }).openGraph.images[0]
    assert.ok(!('alt' in img))
    assert.deepEqual(img, { url: '/c.jpg' })
  })
  test('article-only publishedTime and tags', () => {
    const art = seo.pageMetadata({ path: '/a', type: 'article', publishedTime: '2024-12-05', tags: ['x', 'y'] }).openGraph
    assert.equal(art.type, 'article')
    assert.equal(art.publishedTime, '2024-12-05')
    assert.deepEqual(art.tags, ['x', 'y'])
    const web = seo.pageMetadata({ path: '/a', publishedTime: '2024-12-05', tags: ['x'] }).openGraph
    assert.ok(!('publishedTime' in web))
    assert.ok(!('tags' in web))
  })
  test('article: empty tags and missing publishedTime omitted', () => {
    const og = seo.pageMetadata({ path: '/a', type: 'article', tags: [] }).openGraph
    assert.ok(!('tags' in og))
    assert.ok(!('publishedTime' in og))
  })
  test('does not mutate inputs or share tag/default-image references', () => {
    const tags = deepFreeze(['a', 'b'])
    const m = seo.pageMetadata({ path: '/a', type: 'article', tags })
    assert.notEqual(m.openGraph.tags, tags)
    m.openGraph.images[0].url = 'changed'
    assert.equal(seo.DEFAULT_IMAGE.url, '/images/icon-512.png')
    assert.deepEqual(tags, ['a', 'b'])
  })
})

describe('articleJsonLd', () => {
  const base = { slug: 's', title: 'T', description: 'D', date: '2024/12/05', image: '/images/c.jpg', tags: ['a', 'b'] }
  test('full BlogPosting', () => {
    const j = seo.articleJsonLd(base)
    const url = seo.SITE_URL + '/posts/s'
    const org = {
      '@type': 'Organization',
      name: 'Moedim.dev',
      url: seo.SITE_URL,
      logo: { '@type': 'ImageObject', url: seo.SITE_URL + '/images/icon-512.png' },
    }
    assert.deepEqual(j, {
      '@context': 'https://schema.org',
      '@type': 'BlogPosting',
      headline: 'T',
      description: 'D',
      datePublished: '2024-12-05',
      image: [seo.SITE_URL + '/images/c.jpg'],
      keywords: 'a, b',
      url,
      mainEntityOfPage: { '@type': 'WebPage', '@id': url },
      author: org,
      publisher: org,
    })
  })
  test('fallbacks: default image, no keywords for empty/missing tags, no datePublished for bad date', () => {
    const j = seo.articleJsonLd({ slug: 's', title: 'T', description: 'D', date: 'garbage' })
    assert.deepEqual(j.image, [seo.SITE_URL + '/images/icon-512.png'])
    assert.ok(!('keywords' in j))
    assert.ok(!('datePublished' in j))
    assert.ok(!('keywords' in seo.articleJsonLd({ ...base, tags: [] })))
  })
})

describe('breadcrumbJsonLd', () => {
  test('positions from 1 and absolute items', () => {
    const j = seo.breadcrumbJsonLd([{ name: 'Home', path: '/' }, { name: 'S', path: '/series/s' }])
    assert.equal(j['@type'], 'BreadcrumbList')
    assert.equal(j['@context'], 'https://schema.org')
    assert.deepEqual(j.itemListElement, [
      { '@type': 'ListItem', position: 1, name: 'Home', item: seo.SITE_URL + '/' },
      { '@type': 'ListItem', position: 2, name: 'S', item: seo.SITE_URL + '/series/s' },
    ])
  })
  test('empty list gives empty itemListElement', () => {
    assert.deepEqual(seo.breadcrumbJsonLd([]).itemListElement, [])
  })
})

describe('websiteJsonLd', () => {
  test('WebSite object', () => {
    assert.deepEqual(seo.websiteJsonLd(), { '@context': 'https://schema.org', '@type': 'WebSite', name: 'Moedim.dev', url: seo.SITE_URL })
  })
})

describe('jsonLdString', () => {
  test('escapes every < and stays valid JSON that round-trips', () => {
    const data = { a: '</script><b>', n: 1, list: ['<x', '<<'] }
    const s = seo.jsonLdString(data)
    assert.ok(!s.includes('<'))
    assert.ok(s.includes('\\u003c/script>'))
    assert.deepEqual(JSON.parse(s), data)
  })
  test('plain data equals JSON.stringify', () => {
    assert.equal(seo.jsonLdString({ a: 1 }), '{"a":1}')
  })
})

describe('JsonLd component (server-rendered)', () => {
  const load = () => {
    const code = TS.transpileModule(read('app/components/JsonLd.tsx'), {
      fileName: 'JsonLd.tsx',
      compilerOptions: { module: TS.ModuleKind.CommonJS, target: TS.ScriptTarget.ES2019, jsx: TS.JsxEmit.ReactJSX },
    }).outputText
    const req = (id) => {
      if (id === 'react/jsx-runtime' || id === 'react') return real(id)
      if (id.endsWith('lib/seo/seo.mjs')) return seo
      throw new Error(`unexpected import ${id}`)
    }
    const m = { exports: {} }
    new Function('require', 'exports', 'module', code)(req, m.exports, m)
    return m.exports.default
  }
  test('renders one ld+json script with escaped content', () => {
    const JsonLd = load()
    const html = renderToStaticMarkup(React.createElement(JsonLd, { data: { name: '</script><i>x' } }))
    assert.match(html, /^<script type="application\/ld\+json">/)
    assert.ok(html.endsWith('</script>'))
    assert.equal(html.split('</script>').length, 2)
    assert.ok(html.includes('\\u003c/script>'))
    const body = html.replace(/^<script[^>]*>/, '').replace(/<\/script>$/, '')
    assert.deepEqual(JSON.parse(body), { name: '</script><i>x' })
  })
  test('accepts an array of objects', () => {
    const JsonLd = load()
    const html = renderToStaticMarkup(React.createElement(JsonLd, { data: [{ a: 1 }, { b: 2 }] }))
    assert.ok(html.includes('[{"a":1},{"b":2}]'))
  })
})

describe('real posts', () => {
  const dir = path.join(ROOT, 'posts')
  const posts = fs
    .readdirSync(dir)
    .filter((f) => f.endsWith('.md'))
    .map((f) => ({ slug: f.replace(/\.md$/, ''), data: matter(fs.readFileSync(path.join(dir, f), 'utf8')).data }))

  test('there are posts', () => {
    assert.ok(posts.length > 0)
  })
  test('every post yields a non-empty description', () => {
    for (const p of posts) {
      const m = seo.pageMetadata({ path: `/posts/${p.slug}`, title: p.data.title, description: p.data.description, type: 'article' })
      assert.equal(typeof m.description, 'string', p.slug)
      assert.ok(m.description.trim().length > 0, `${p.slug} has empty description`)
    }
  })
  test('every set coverImage exists under public/', () => {
    for (const p of posts) {
      if (!p.data.coverImage) continue
      assert.equal(typeof p.data.coverImage, 'string', p.slug)
      assert.ok(fs.existsSync(path.join(ROOT, 'public', p.data.coverImage)), `${p.slug}: ${p.data.coverImage} missing`)
    }
  })
  test('isoDate(date) is defined for every post (dates must stay quoted strings, not YAML Dates)', () => {
    for (const p of posts) assert.notEqual(seo.isoDate(p.data.date), undefined, `${p.slug}: date ${String(p.data.date)}`)
  })
})

describe('page wiring (source level)', () => {
  const post = () => read('app/posts/[slug]/page.tsx')
  test('post page uses pageMetadata, articleJsonLd, breadcrumbJsonLd and <JsonLd', () => {
    const s = post()
    assert.match(s, /pageMetadata\(/)
    assert.match(s, /articleJsonLd\(/)
    assert.match(s, /breadcrumbJsonLd\(/)
    assert.match(s, /<JsonLd[\s\n]/)
    assert.match(s, /lib\/seo\/seo\.mjs/)
  })
  test('series page uses pageMetadata + breadcrumbJsonLd + <JsonLd', () => {
    const s = read('app/series/[slug]/page.tsx')
    assert.match(s, /pageMetadata\(/)
    assert.match(s, /breadcrumbJsonLd\(/)
    assert.match(s, /<JsonLd[\s\n]/)
  })
  test('home page uses websiteJsonLd in <JsonLd and pageMetadata for "/"', () => {
    const s = read('app/page.tsx')
    assert.match(s, /<JsonLd data=\{websiteJsonLd\(\)\}/)
    assert.match(s, /pageMetadata\(\{ path: ["']\/["'] \}\)/)
  })
  for (const route of ['about', 'feasts', 'glossary', 'scripture', 'search', 'photos']) {
    test(`/${route} calls pageMetadata with its own path`, () => {
      const s = read(`app/${route}/page.tsx`)
      assert.match(s, new RegExp(`pageMetadata\\(\\{ path: ["']/${route}["'] \\}\\)`))
      assert.match(s, /lib\/seo\/seo\.mjs/)
    })
  }
  test('noindex pages and layout do not import the SEO helper', () => {
    for (const rel of ['app/layout.tsx', 'app/tags/page.tsx', 'app/tags/[tag]/page.tsx', 'app/offline/page.tsx']) {
      assert.ok(!/lib\/seo\/seo/.test(read(rel)), `${rel} imports the SEO helper`)
    }
    for (const rel of ['app/tags/page.tsx', 'app/tags/[tag]/page.tsx', 'app/offline/page.tsx'])
      assert.match(read(rel), /robots:\s*\{\s*index:\s*false/, rel)
  })
})
