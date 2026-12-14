'use strict'
// Tests for the Scripture index (app/lib/scripture/scripture-index.mjs), the /scripture page, the footer link and the sitemap entry.
// The page is transpiled with TypeScript and server-rendered with a stubbed next/link and PageHero; the real PostsService runs in a vm.
// Read-only for the repo; no network. SCRIPTURE_INDEX_TEST_ROOT points at an alternate repo copy (used for mutation checks).
// Run: node --test scripts/scripture-index.test.js
const { test, describe, before } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const vm = require('node:vm')
const { pathToFileURL } = require('node:url')

const REAL_ROOT = path.resolve(__dirname, '..')
const ROOT = process.env.SCRIPTURE_INDEX_TEST_ROOT ? path.resolve(process.env.SCRIPTURE_INDEX_TEST_ROOT) : REAL_ROOT
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8')
const real = (name) => require(path.join(REAL_ROOT, 'node_modules', name))
const TS = real('typescript')
const matter = real('gray-matter')
const React = real('react')
const { renderToStaticMarkup } = real('react-dom/server')
const imp = (rel) => import(pathToFileURL(path.join(ROOT, rel)).href)

let lib
let seo
before(async () => {
  lib = await imp('app/lib/scripture/scripture-index.mjs')
  seo = await imp('app/lib/seo/seo.mjs')
})

const post = (slug, date, content, title = slug) => ({ slug, title, date, content })
const find = (index, book) => index.find((b) => b.book === book)
const chapterOf = (index, book, n) => find(index, book)?.chapters.find((c) => c.chapter === n)

describe('buildScriptureIndex (library)', () => {
  test('non-array and empty input give []', () => {
    for (const bad of [undefined, null, 'x', 5, {}]) assert.deepEqual(lib.buildScriptureIndex(bad), [])
    assert.deepEqual(lib.buildScriptureIndex([]), [])
    assert.deepEqual(lib.buildScriptureIndex([post('a', '2024-01-01', 'no references here')]), [])
  })

  test('does not mutate its input', () => {
    const posts = [post('a', '2024-01-01', 'See Leviticus 23:4 and John 10:22.')]
    const before = JSON.stringify(posts)
    lib.buildScriptureIndex(posts)
    assert.equal(JSON.stringify(posts), before)
  })

  test('books come out in canonical order with ids, including numbered books', () => {
    const idx = lib.buildScriptureIndex([post('a', '2024-01-01', 'John 1:1, then 1 John 3:2, then Genesis 1:1 and Psalm 23.')])
    assert.deepEqual(idx.map((b) => b.book), ['Genesis', 'Psalms', 'John', '1 John'])
    assert.deepEqual(idx.map((b) => b.id), ['genesis', 'psalms', 'john', '1-john'])
  })

  test('chapters sorted ascending with Hebrew Bible Reader url', () => {
    const idx = lib.buildScriptureIndex([post('a', '2024-01-01', 'Leviticus 25:1 and Leviticus 23:4')])
    const lev = find(idx, 'Leviticus')
    assert.deepEqual(lev.chapters.map((c) => c.chapter), [23, 25])
    assert.equal(lev.chapters[0].url, 'https://bible.moedim.dev/Leviticus/23')
  })

  test('a chapter range is listed under every chapter with the c–cEnd label', () => {
    const idx = lib.buildScriptureIndex([post('a', '2024-01-01', 'Read Leviticus 23-25 together.')])
    const lev = find(idx, 'Leviticus')
    assert.deepEqual(lev.chapters.map((c) => c.chapter), [23, 24, 25])
    for (const c of lev.chapters) assert.deepEqual(c.posts.map((p) => [p.slug, p.refs]), [['a', ['23–25']]])
  })

  test('posts sort by date ascending, ties by slug', () => {
    const idx = lib.buildScriptureIndex([
      post('zeta', '2024-05-01', 'John 10:22'),
      post('beta', '2024-01-01', 'John 10:22'),
      post('alpha', '2024-01-01', 'John 10:22'),
      post('early', '2023-01-01', 'John 10:22'),
    ])
    assert.deepEqual(chapterOf(idx, 'John', 10).posts.map((p) => p.slug), ['early', 'alpha', 'beta', 'zeta'])
  })

  test('labels are deduped; chapter-only first, then verses in order', () => {
    const idx = lib.buildScriptureIndex([post('a', '2024-01-01', 'Leviticus 23:34 then Leviticus 23:4-6 then Leviticus 23 then Leviticus 23:34 again, Leviticus 23:4')])
    assert.deepEqual(chapterOf(idx, 'Leviticus', 23).posts[0].refs, ['23', '23:4', '23:4–6', '23:34'])
  })

  test('post entry carries slug, title and date', () => {
    const idx = lib.buildScriptureIndex([post('a', '2024-01-01', 'John 10:22', 'Title A')])
    const p = chapterOf(idx, 'John', 10).posts[0]
    assert.equal(p.slug, 'a')
    assert.equal(p.title, 'Title A')
    assert.equal(p.date, '2024-01-01')
  })

  test('references inside fenced and inline code are ignored', () => {
    const content = ['```', 'Genesis 1:1', '```', '', '~~~', 'Exodus 3:1', '~~~', '', 'Inline `Numbers 5:1` here.', '', 'Real: Ruth 1:1.'].join('\n')
    const idx = lib.buildScriptureIndex([post('a', '2024-01-01', content)])
    assert.deepEqual(idx.map((b) => b.book), ['Ruth'])
  })

  test('citableText strips code but keeps headings and link text', () => {
    const out = lib.citableText('# Heading John 3:16\n\n```\nGenesis 1:1\n```\n\nUse `Exodus 3:1` and [Psalm 23](https://x.test).\n')
    assert.match(out, /Heading John 3:16/)
    assert.match(out, /\[Psalm 23\]/)
    assert.doesNotMatch(out, /Genesis 1:1/)
    assert.doesNotMatch(out, /Exodus 3:1/)
    assert.equal(lib.citableText(undefined), '')
  })

  test('skips malformed posts without throwing', () => {
    const idx = lib.buildScriptureIndex([null, 'x', { slug: 'n', content: 5 }, post('ok', '2024-01-01', 'Ruth 1:1')])
    assert.deepEqual(idx.map((b) => b.book), ['Ruth'])
  })
})

// The REAL app/components/PostsService.ts, transpiled and run in a vm (pattern of series.test.js), rooted at ROOT.
const loadPostsService = () => {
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
  return load('app/components/PostsService.ts')
}

let svc
let realIndex
const realPosts = () =>
  svc.getPostMetadata('asc').map((p) => ({ slug: p.slug, title: p.title, date: p.date, content: svc.getPostContent(p.slug).content }))
const inRoot = (fn) => {
  const prev = process.cwd()
  process.chdir(ROOT)
  try {
    return fn()
  } finally {
    process.chdir(prev)
  }
}

describe('real posts', () => {
  before(() => {
    svc = loadPostsService()
    realIndex = inRoot(() => lib.buildScriptureIndex(realPosts()))
  })

  test('every chapter has at least one post and every post at least one label', () => {
    assert.ok(realIndex.length > 0)
    for (const b of realIndex) {
      assert.ok(b.chapters.length > 0, b.book)
      for (const c of b.chapters) {
        assert.ok(c.posts.length >= 1, `${b.book} ${c.chapter}`)
        for (const p of c.posts) assert.ok(p.refs.length >= 1, `${b.book} ${c.chapter} ${p.slug}`)
      }
    }
  })

  test('Leviticus 23 lists the feast posts', () => {
    const slugs = chapterOf(realIndex, 'Leviticus', 23).posts.map((p) => p.slug)
    assert.ok(slugs.length >= 5)
    for (const s of ['discovering-moses-rescue-of-the-deliverer', 'discovering-moses-session-2', 'hanukkah-feast-of-dedication', 'messianic-perspectives-the-lords-appointed-times', 'sukkot']) {
      assert.ok(slugs.includes(s), s)
    }
  })

  test('John 10 lists the Hanukkah posts', () => {
    const slugs = chapterOf(realIndex, 'John', 10).posts.map((p) => p.slug)
    for (const s of ['hanukkah-feast-of-dedication', 'story_of_hanukkah']) assert.ok(slugs.includes(s), s)
  })
})

describe('/scripture page', () => {
  const Link = ({ href, children, className }) => React.createElement('a', { href, className }, children)
  const PageHero = ({ title, description }) => React.createElement('header', null, React.createElement('h1', null, title), React.createElement('p', null, description))
  const render = (service) => {
    const code = TS.transpileModule(read('app/scripture/page.tsx'), {
      fileName: 'page.tsx',
      compilerOptions: { module: TS.ModuleKind.CommonJS, target: TS.ScriptTarget.ES2019, esModuleInterop: true, jsx: TS.JsxEmit.ReactJSX },
    }).outputText
    const req = (id) => {
      if (id === 'react' || id === 'react/jsx-runtime') return real(id)
      if (id === 'next/link') return { __esModule: true, default: Link }
      if (id === '../components/PageHero') return { __esModule: true, default: PageHero }
      if (id === '../components/PostsService') return service
      if (id.endsWith('lib/scripture/scripture-index.mjs')) return lib
      if (id.endsWith('lib/seo/seo.mjs')) return seo
      throw new Error(`unexpected import ${id}`)
    }
    const m = { exports: {} }
    new Function('require', 'exports', 'module', code)(req, m.exports, m)
    return { mod: m.exports, html: inRoot(() => renderToStaticMarkup(React.createElement(m.exports.default))) }
  }
  const amp = (s) => s.replace(/&/g, '&amp;')

  describe('with the real posts', () => {
    let html
    let books
    before(() => {
      svc = svc || loadPostsService()
      ;({ html } = render(svc))
      books = inRoot(() => lib.buildScriptureIndex(realPosts()))
    })

    test('Books nav links every book id', () => {
      assert.ok(html.includes('<nav aria-label="Books"'))
      for (const b of books) assert.ok(html.includes(`href="#${b.id}"`), b.id)
    })

    test('each book h2 id appears exactly once', () => {
      for (const b of books) assert.equal((html.match(new RegExp(`<h2 id="${b.id}"`, 'g')) || []).length, 1, b.id)
      assert.equal((html.match(/<h2 /g) || []).length, books.length + (inRoot(() => lib.buildApocryphaIndex(realPosts())).length > 0 ? 1 : 0))
    })

    test('chapter links go to the Hebrew Bible Reader in a new tab with noopener noreferrer', () => {
      const lev23 = chapterOf(books, 'Leviticus', 23)
      assert.ok(html.includes(`href="${amp(lev23.url)}" target="_blank" rel="noopener noreferrer"`))
      for (const b of books) for (const c of b.chapters) {
        assert.ok(html.includes(`href="${amp(c.url)}" target="_blank" rel="noopener noreferrer"`), `${b.book} ${c.chapter}`)
        assert.ok(c.url.startsWith('https://bible.moedim.dev/'), c.url)
        assert.ok(!c.url.includes('#'), c.url)
      }
    })

    test('post links point at /posts/<slug>', () => {
      for (const b of books) for (const c of b.chapters) for (const p of c.posts) assert.ok(html.includes(`href="/posts/${p.slug}"`), p.slug)
    })

    test('metadata title is Scripture index', () => {
      assert.equal(render(svc).mod.metadata.title, 'Scripture index')
    })
  })

  describe('Apocrypha section', () => {
    const svcOf = (posts) => ({ getPostMetadata: () => posts.map(({ slug, title, date }) => ({ slug, title, date })), getPostContent: (slug) => ({ content: posts.find((p) => p.slug === slug).content }) })
    const MACC = 'https://www.biblegateway.com/passage/?search=1%20Maccabees%204&version=NRSVUE'

    test('real posts: Apocrypha section after the last canonical h2, with nav item and new-tab h4 link', () => {
      svc = svc || loadPostsService()
      const { html } = render(svc)
      assert.ok(html.includes('id="apocrypha"'))
      assert.ok(html.includes('href="#apocrypha"'))
      assert.ok(html.includes('Not part of the Hebrew Bible. Chapter links open Bible Gateway (NRSVue).'))
      assert.ok(html.includes(`<a href="${amp(MACC)}" target="_blank" rel="noopener noreferrer"`))
      assert.ok(/<h4 [^>]*><a href="https:\/\/www\.biblegateway\.com[^"]*1%20Maccabees%204/.test(html))
      assert.ok(html.indexOf('<h2 id="apocrypha"') > Math.max(...[...html.matchAll(/<h2 id="(?!apocrypha")/g)].map((m) => m.index)))
    })

    test('no Apocrypha refs: no apocrypha id or nav item', () => {
      const { html } = render(svcOf([post('a', '2024-01-01', 'Ruth 1:1')]))
      assert.ok(html.includes('id="ruth"'))
      assert.ok(!html.includes('apocrypha'))
    })

    test('only Apocrypha refs: no empty state', () => {
      const { html } = render(svcOf([post('a', '2024-01-01', '1 Maccabees 4:36')]))
      assert.ok(html.includes('id="apocrypha"'))
      assert.ok(!html.includes('No Scripture references yet.'))
    })
  })

  describe('with no posts', () => {
    test('shows the empty state and no nav or sections', () => {
      const { html } = render({ getPostMetadata: () => [], getPostContent: () => ({ content: '' }) })
      assert.ok(html.includes('No Scripture references yet.'))
      assert.ok(!html.includes('<nav'))
      assert.ok(!html.includes('<section'))
    })
  })
})

describe('footer and sitemap', () => {
  test('footer links /scripture as "Scripture index" after /glossary', () => {
    const src = read('app/components/Footer.tsx')
    assert.match(src, /href="\/scripture"[^>]*>\s*Scripture index\s*</)
    assert.ok(src.indexOf('href="/glossary"') >= 0)
    assert.ok(src.indexOf('href="/glossary"') < src.indexOf('href="/scripture"'), 'Scripture link follows Glossary')
  })

  test('sitemap lists /scripture exactly once', () => {
    const xml = read('public/sitemap-0.xml')
    assert.equal((xml.match(/<loc>https:\/\/moedim\.dev\/scripture<\/loc>/g) || []).length, 1)
  })
})
