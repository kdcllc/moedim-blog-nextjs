'use strict'
// Tests for series: module (app/lib/series/series.mjs), the real posts' "Discovering Moses" series, SeriesBox (server-rendered with
// a stubbed next/link) and static wiring (post page, /series/[slug], sitemap).
// Read-only for the repo; no network. SERIES_TEST_ROOT points at an alternate repo copy (used for mutation checks).
// Run: node --test scripts/series.test.js
const { test, describe, before } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const vm = require('node:vm')
const { pathToFileURL } = require('node:url')

const REAL_ROOT = path.resolve(__dirname, '..')
const ROOT = process.env.SERIES_TEST_ROOT ? path.resolve(process.env.SERIES_TEST_ROOT) : REAL_ROOT
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8')
const real = (name) => require(path.join(REAL_ROOT, 'node_modules', name))
const TS = real('typescript')
const matter = real('gray-matter')
const React = real('react')
const { renderToStaticMarkup } = real('react-dom/server')

let seriesSlug
let getSeries
let seriesContext
before(async () => {
  ;({ seriesSlug, getSeries, seriesContext } = await import(pathToFileURL(path.join(ROOT, 'app/lib/series/series.mjs')).href))
})

const mk = (slug, date, series) => ({ slug, date, series, title: `T ${slug}` })
const slugs = (list) => list.map((p) => p.slug)
const deepFreeze = (o) => {
  Object.values(o).forEach((v) => v && typeof v === 'object' && deepFreeze(v))
  return Object.freeze(o)
}

// The REAL app/components/PostsService.ts getPostMetadata(), transpiled and run in vm (pattern of related.test.js), rooted at ROOT.
const loadPosts = () => {
  const cache = new Map()
  const transpile = (rel) =>
    TS.transpileModule(read(rel), { compilerOptions: { module: TS.ModuleKind.CommonJS, target: TS.ScriptTarget.ES2019, esModuleInterop: true } }).outputText
  const load = (rel) => {
    if (cache.has(rel)) return cache.get(rel).exports
    const m = { exports: {} }
    cache.set(rel, m)
    const req = (id) => {
      if (id === 'react') return { cache: (fn) => fn }
      if (id === 'fs') return fs
      if (id === 'gray-matter') return matter
      if (id === './readingTime') return load('app/components/readingTime.ts')
      if (id === './PostMetadata') return load('app/components/PostMetadata.ts')
      throw new Error(`unexpected require("${id}") from ${rel}`)
    }
    new vm.Script(`(function (exports, require, module) {${transpile(rel)}\n})`, { filename: rel }).runInThisContext()(m.exports, req, m)
    return m.exports
  }
  const svc = load('app/components/PostsService.ts')
  const prev = process.cwd()
  process.chdir(ROOT)
  try {
    return svc.getPostMetadata('desc')
  } finally {
    process.chdir(prev)
  }
}

describe('seriesSlug', () => {
  test('lowercases and hyphenates; trims edge punctuation', () => {
    assert.equal(seriesSlug('Discovering Moses'), 'discovering-moses')
    assert.equal(seriesSlug('  A -- B & C!! '), 'a-b-c')
  })
  test('non-strings give an empty string', () => {
    for (const bad of [undefined, null, 5, {}, []]) assert.equal(seriesSlug(bad), '')
  })
})

describe('getSeries', () => {
  test('groups by series, sorted by name; posts without a series are skipped', () => {
    const posts = [mk('a1', '2020/1/1', 'Beta'), mk('x', '2020/1/1'), mk('b1', '2020/1/2', 'Alpha'), mk('a2', '2020/1/3', 'Beta')]
    const result = getSeries(posts)
    assert.deepEqual(result.map((s) => s.name), ['Alpha', 'Beta'])
    assert.deepEqual(result.map((s) => s.slug), ['alpha', 'beta'])
    assert.deepEqual(slugs(result[1].posts), ['a1', 'a2'])
    assert.ok(!result.some((s) => s.posts.some((p) => p.slug === 'x')))
  })
  test('series names are trimmed before grouping; blank names are skipped', () => {
    const result = getSeries([mk('a', '2020/1/1', '  S  '), mk('b', '2020/1/2', 'S'), mk('c', '2020/1/3', '   ')])
    assert.equal(result.length, 1)
    assert.equal(result[0].name, 'S')
    assert.deepEqual(slugs(result[0].posts), ['a', 'b'])
  })
  test('posts are in date ascending order using the site date format (2016/6/3 before 2016/6/20, 2016/1/19 before 2016/9/2)', () => {
    const posts = [mk('c', '2016/9/2', 'S'), mk('b', '2016/6/20', 'S'), mk('a', '2016/6/3', 'S'), mk('z', '2016/1/19', 'S')]
    assert.deepEqual(slugs(getSeries(posts)[0].posts), ['z', 'a', 'b', 'c'])
  })
  test('same-date ties break by slug ascending', () => {
    const posts = [mk('m', '2020/5/5', 'S'), mk('a', '2020/5/5', 'S'), mk('z', '2020/5/5', 'S')]
    assert.deepEqual(slugs(getSeries(posts)[0].posts), ['a', 'm', 'z'])
  })
  test('unparseable dates sort last', () => {
    const posts = [mk('bad', 'not a date', 'S'), mk('ok', '2020/1/1', 'S')]
    assert.deepEqual(slugs(getSeries(posts)[0].posts), ['ok', 'bad'])
  })
  test('does not mutate its input (frozen array of frozen posts) and returns a fresh posts array', () => {
    const posts = deepFreeze([mk('b', '2020/1/2', 'S'), mk('a', '2020/1/1', 'S')])
    const before = JSON.stringify(posts)
    const result = getSeries(posts)
    assert.equal(JSON.stringify(posts), before)
    assert.deepEqual(slugs(result[0].posts), ['a', 'b'])
    assert.notEqual(result[0].posts, posts)
  })
  test('non-array input and non-object members never throw', () => {
    for (const bad of [null, undefined, 'x', 5, {}]) assert.deepEqual(getSeries(bad), [])
    assert.deepEqual(getSeries([null, 3, 'x', mk('a', '2020/1/1', 'S')]).map((s) => s.name), ['S'])
  })
})

describe('seriesContext', () => {
  const posts = [mk('p3', '2020/1/3', 'S'), mk('p1', '2020/1/1', 'S'), mk('p2', '2020/1/2', 'S'), mk('solo', '2020/1/1')]
  test('middle part has prev and next, index, total, parts', () => {
    const c = seriesContext(posts, 'p2')
    assert.equal(c.name, 'S')
    assert.equal(c.slug, 's')
    assert.equal(c.index, 1)
    assert.equal(c.total, 3)
    assert.deepEqual(slugs(c.parts), ['p1', 'p2', 'p3'])
    assert.equal(c.prev.slug, 'p1')
    assert.equal(c.next.slug, 'p3')
  })
  test('first part has no prev; last part has no next', () => {
    const first = seriesContext(posts, 'p1')
    assert.equal(first.index, 0)
    assert.equal(first.prev, undefined)
    assert.equal(first.next.slug, 'p2')
    const last = seriesContext(posts, 'p3')
    assert.equal(last.index, 2)
    assert.equal(last.next, undefined)
    assert.equal(last.prev.slug, 'p2')
  })
  test('unknown slug, post without a series, and bad arguments give null', () => {
    assert.equal(seriesContext(posts, 'nope'), null)
    assert.equal(seriesContext(posts, 'solo'), null)
    assert.equal(seriesContext(null, 'p1'), null)
    assert.equal(seriesContext(posts, undefined), null)
  })
})

describe('real posts: Discovering Moses', () => {
  let all
  let moses
  before(() => {
    all = loadPosts()
    moses = getSeries(all).find((s) => s.slug === 'discovering-moses')
  })
  test('the series has 14 parts; Session 1 is first and the Fifth Excuse is last', () => {
    assert.ok(moses, 'series found')
    assert.equal(moses.name, 'Discovering Moses')
    assert.equal(moses.posts.length, 14)
    assert.equal(moses.posts[0].slug, 'discovering-moses-session-1')
    assert.equal(moses.posts[13].slug, 'discovering-moses-fifth-excuse-moses')
  })
  test('every part is dated ascending', () => {
    const times = moses.posts.map((p) => new Date(p.date).getTime())
    assert.deepEqual(times, [...times].sort((a, b) => a - b))
  })
  test('context for the ends: Session 1 has no previous, the Fifth Excuse has no next', () => {
    const first = seriesContext(all, 'discovering-moses-session-1')
    assert.equal(first.prev, undefined)
    assert.equal(first.next.slug, 'discovering-moses-session-2')
    assert.equal(first.total, 14)
    const last = seriesContext(all, 'discovering-moses-fifth-excuse-moses')
    assert.equal(last.next, undefined)
    assert.equal(last.index, 13)
  })
  test('a post outside every series has no context', () => {
    const outside = all.find((p) => !p.series)
    assert.ok(outside)
    assert.equal(seriesContext(all, outside.slug), null)
  })
})

describe('SeriesBox (server-rendered, stubbed next/link)', () => {
  let SeriesBox
  before(() => {
    const code = TS.transpileModule(read('app/components/SeriesBox.tsx'), {
      fileName: 'SeriesBox.tsx',
      compilerOptions: { module: TS.ModuleKind.CommonJS, target: TS.ScriptTarget.ES2019, jsx: TS.JsxEmit.ReactJSX },
    }).outputText
    const Link = ({ href, children, className }) => React.createElement('a', { href, className }, children)
    const req = (id) => {
      if (id === 'react' || id === 'react/jsx-runtime') return real(id)
      if (id === 'next/link') return { __esModule: true, default: Link }
      throw new Error(`unexpected import ${id}`)
    }
    const m = { exports: {} }
    new Function('require', 'exports', 'module', code)(req, m.exports, m)
    SeriesBox = m.exports.default
  })
  const parts = ['p1', 'p2', 'p3'].map((s, i) => mk(s, `2020/1/${i + 1}`, 'My Series'))
  const render = (slug) => renderToStaticMarkup(React.createElement(SeriesBox, { series: seriesContext(parts, slug) }))
  const count = (html, re) => (html.match(re) || []).length

  test('middle part: "Part 2 of 3" as one text node, series link, previous and next links', () => {
    const html = render('p2')
    assert.ok(html.includes('>Part 2 of 3<'), html)
    assert.ok(html.includes('href="/series/my-series"'))
    assert.ok(html.includes('href="/posts/p1"') && html.includes('Previous part: T p1'))
    assert.ok(html.includes('href="/posts/p3"') && html.includes('Next part: T p3'))
    assert.ok(html.includes('aria-label="Series: My Series"'))
  })
  test('exactly one aria-current="page", on the current part, which is not a link', () => {
    for (const slug of ['p1', 'p2', 'p3']) {
      const html = render(slug)
      assert.equal(count(html, /aria-current="page"/g), 1, slug)
      assert.ok(html.includes(`aria-current="page" class="font-semibold text-ink">T ${slug}</span>`), slug)
      assert.ok(!html.includes(`href="/posts/${slug}"`), `${slug} must not link to itself`)
    }
  })
  test('first part shows no Previous link; last part shows no Next link', () => {
    const first = render('p1')
    assert.ok(!first.includes('Previous part'))
    assert.ok(first.includes('Next part: T p2'))
    const last = render('p3')
    assert.ok(!last.includes('Next part'))
    assert.ok(last.includes('Previous part: T p2'))
  })
  test('the All parts list links every other part', () => {
    const html = render('p2')
    assert.ok(html.includes('All parts'))
    assert.equal(count(html, /<li>/g), 3)
    const list = html.slice(html.indexOf('<ol'), html.indexOf('</ol>'))
    assert.ok(list.includes('<a href="/posts/p1"') && list.includes('<a href="/posts/p3"'), list)
    assert.ok(!list.includes('href="/posts/p2"'))
  })
  test('a single-part series renders no previous/next row', () => {
    const one = [mk('only', '2020/1/1', 'Solo')]
    const html = renderToStaticMarkup(React.createElement(SeriesBox, { series: seriesContext(one, 'only') }))
    assert.ok(html.includes('>Part 1 of 1<'))
    assert.ok(!html.includes('Previous part') && !html.includes('Next part'))
  })
})

describe('Wiring: post page, /series/[slug], sitemap', () => {
  test('post page computes seriesContext(all, slug) and renders SeriesBox right after </header>, with AnnotatedMarkdown', () => {
    const src = read('app/posts/[slug]/page.tsx')
    assert.match(src, /seriesContext\(all, slug\)/)
    assert.match(src, /<\/header>\s*\{series && <SeriesBox series=\{series\} \/>\}/)
    assert.match(src, /<AnnotatedMarkdown>\{post\.content\}<\/AnnotatedMarkdown>/)
  })
  test('/series/[slug] is fully static: dynamicParams = false and params from getSeries', () => {
    const src = read('app/series/[slug]/page.tsx')
    assert.match(src, /export const dynamicParams = false/)
    assert.match(src, /generateStaticParams = \(\) => getSeries\(getPostMetadata\(\)\)\.map\(\(s\) => \(\{ slug: s\.slug \}\)\)/)
  })
  test('the sitemap lists /series/discovering-moses and /glossary exactly once each', () => {
    const xml = read('public/sitemap-0.xml')
    for (const p of ['/series/discovering-moses', '/glossary']) {
      assert.equal(xml.split(`<loc>https://moedim.dev${p}</loc>`).length - 1, 1, p)
    }
  })
})

describe('PostNav on series posts follows the parts (08a)', () => {
  let PostNav
  let all
  before(() => {
    all = loadPosts()
    const code = TS.transpileModule(read('app/components/PostNav.tsx'), {
      fileName: 'PostNav.tsx',
      compilerOptions: { module: TS.ModuleKind.CommonJS, target: TS.ScriptTarget.ES2019, jsx: TS.JsxEmit.ReactJSX },
    }).outputText
    const Link = ({ href, children, className }) => React.createElement('a', { href, className }, children)
    const req = (id) => {
      if (id === 'react' || id === 'react/jsx-runtime') return real(id)
      if (id === 'next/link') return { __esModule: true, default: Link }
      throw new Error(`unexpected import ${id}`)
    }
    const m = { exports: {} }
    new Function('require', 'exports', 'module', code)(req, m.exports, m)
    PostNav = m.exports.default
  })

  // Mirrors the navPrev/navNext/label logic in app/posts/[slug]/page.tsx.
  const nav = (slug) => {
    const index = all.findIndex((p) => p.slug === slug)
    const older = all[index + 1]
    const newer = index > 0 ? all[index - 1] : undefined
    const series = seriesContext(all, slug)
    return {
      prev: series?.prev ? { slug: series.prev.slug } : older && { slug: older.slug },
      next: series?.next ? { slug: series.next.slug } : newer && { slug: newer.slug },
      prevLabel: series?.prev ? 'Previous part' : 'Previous',
      nextLabel: series?.next ? 'Next part' : 'Next',
    }
  }

  test('page wiring: navPrev/navNext prefer the series neighbour, fall back to chronological, with "part" labels', () => {
    const src = read('app/posts/[slug]/page.tsx').replace(/\s+/g, ' ')
    assert.match(src, /const navPrev = series\?\.prev \? \{ slug: series\.prev\.slug, title: series\.prev\.title \} : prev;/)
    assert.match(src, /const navNext = series\?\.next \? \{ slug: series\.next\.slug, title: series\.next\.title \} : next;/)
    assert.match(src, /const prevLabel = series\?\.prev \? "Previous part" : "Previous";/)
    assert.match(src, /const nextLabel = series\?\.next \? "Next part" : "Next";/)
    assert.match(src, /<PostNav prev=\{navPrev\} next=\{navNext\} prevLabel=\{prevLabel\} nextLabel=\{nextLabel\} \/>/)
  })
  test('PostNav renders custom labels and defaults to Previous / Next', () => {
    const p = { slug: 'a', title: 'A' }
    const n = { slug: 'b', title: 'B' }
    const custom = renderToStaticMarkup(React.createElement(PostNav, { prev: p, next: n, prevLabel: 'Previous part', nextLabel: 'Next part' }))
    assert.ok(custom.includes('>Previous part<') && custom.includes('>Next part<'), custom)
    const plain = renderToStaticMarkup(React.createElement(PostNav, { prev: p, next: n }))
    assert.ok(plain.includes('>Previous<') && plain.includes('>Next<'), plain)
    assert.ok(!plain.includes('part'))
  })
  test('session-3: previous is Session 2 and next is Session 4, both labelled "part"', () => {
    const r = nav('discovering-moses-session-3')
    assert.equal(r.prev.slug, 'discovering-moses-session-2')
    assert.equal(r.next.slug, 'discovering-moses-session-4')
    assert.equal(r.prevLabel, 'Previous part')
    assert.equal(r.nextLabel, 'Next part')
  })
  test('session-1: previous falls back to the chronological older post with label "Previous"; next is Session 2', () => {
    const r = nav('discovering-moses-session-1')
    const index = all.findIndex((p) => p.slug === 'discovering-moses-session-1')
    assert.equal(r.prev.slug, all[index + 1].slug)
    assert.equal(r.prevLabel, 'Previous')
    assert.equal(r.next.slug, 'discovering-moses-session-2')
    assert.equal(r.nextLabel, 'Next part')
  })
  test('fifth-excuse: next falls back to the chronological newer post with label "Next"', () => {
    const r = nav('discovering-moses-fifth-excuse-moses')
    const index = all.findIndex((p) => p.slug === 'discovering-moses-fifth-excuse-moses')
    assert.ok(index > 0, 'a newer post exists')
    assert.equal(r.next.slug, all[index - 1].slug)
    assert.equal(r.nextLabel, 'Next')
    assert.equal(r.prevLabel, 'Previous part')
  })
  test('a non-series post keeps the chronological neighbours and plain labels', () => {
    const outside = all.find((p, i) => !p.series && i > 0 && all[i + 1])
    const i = all.indexOf(outside)
    const r = nav(outside.slug)
    assert.equal(r.prev.slug, all[i + 1].slug)
    assert.equal(r.next.slug, all[i - 1].slug)
    assert.equal(r.prevLabel, 'Previous')
    assert.equal(r.nextLabel, 'Next')
  })
})
