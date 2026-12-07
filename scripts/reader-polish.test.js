'use strict'
// Tests for the reader-polish features: heading anchors in AnnotatedMarkdown, the table of contents, the print button, the
// word study pages, the footer link, the post page wiring, the share-card route, the print CSS and the SEO image options.
// Components are transpiled with TypeScript and server-rendered with stubbed next modules (the loader throws on any
// import it does not know). Read-only for the repo; no network.
// READER_POLISH_TEST_ROOT points at an alternate repo copy (used for mutation checks).
// Run: node --test scripts/reader-polish.test.js
const { test, describe, before } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const { pathToFileURL } = require('node:url')

const REAL_ROOT = path.resolve(__dirname, '..')
const ROOT = process.env.READER_POLISH_TEST_ROOT ? path.resolve(process.env.READER_POLISH_TEST_ROOT) : REAL_ROOT
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8')
const real = (name) => require(path.join(REAL_ROOT, 'node_modules', name))
const TS = real('typescript')
const matter = real('gray-matter')
const React = real('react')
const MarkdownLib = real('markdown-to-jsx')
const { renderToStaticMarkup } = real('react-dom/server')
const imp = (rel) => import(pathToFileURL(path.join(ROOT, rel)).href)

let glossary
let scripture
let seo
let words
let toc
let constants
let series
let apps
before(async () => {
  glossary = await imp('app/lib/glossary/glossary.mjs')
  scripture = await imp('app/lib/scripture/scripture.mjs')
  seo = await imp('app/lib/seo/seo.mjs')
  words = await imp('app/lib/words/words.mjs')
  toc = await imp('app/lib/toc/toc.mjs')
  constants = await imp('app/lib/toc/constants.mjs')
  series = await imp('app/lib/series/series.mjs')
  apps = await imp('app/lib/apps/apps.mjs')
})

const Link = ({ href, children, className, title }) => React.createElement('a', { href, className, title }, children)
// Transpile a .ts(x) file and evaluate it with a strict require stub that throws on unexpected imports.
function load(rel, extra = {}) {
  const code = TS.transpileModule(read(rel), {
    fileName: path.basename(rel),
    compilerOptions: { module: TS.ModuleKind.CommonJS, target: TS.ScriptTarget.ES2019, jsx: TS.JsxEmit.ReactJSX },
  }).outputText
  const req = (id) => {
    if (id === 'react' || id === 'react/jsx-runtime' || id === 'markdown-to-jsx') return real(id)
    if (id === 'next/link') return { __esModule: true, default: Link }
    if (id.endsWith('lib/scripture/scripture.mjs')) return extra.scripture ?? scripture
    if (id.endsWith('lib/glossary/glossary.mjs')) return extra.glossary ?? glossary
    if (id.endsWith('lib/seo/seo.mjs')) return seo
    if (id.endsWith('lib/words/words.mjs')) return words
    if (id.endsWith('lib/toc/toc.mjs')) return toc
    if (id.endsWith('lib/toc/constants.mjs')) return constants
    if (id.endsWith('lib/series/series.mjs')) return series
    if (id.endsWith('lib/apps/apps.mjs')) return apps
    if (id.endsWith('components/PageHero')) return { __esModule: true, default: load('app/components/PageHero.tsx').default }
    if (id.endsWith('components/formatDate')) return load('app/components/formatDate.ts')
    if (extra[id]) return extra[id]
    throw new Error(`unexpected import ${id}`)
  }
  const m = { exports: {} }
  new Function('require', 'exports', 'module', code)(req, m.exports, m)
  return m.exports
}

const count = (html, re) => (html.match(re) || []).length
const h = React.createElement
const postFiles = () => {
  const dir = path.join(ROOT, 'posts')
  return fs.readdirSync(dir).filter((f) => f.endsWith('.md')).sort().map((f) => ({ file: f, content: matter(fs.readFileSync(path.join(dir, f), 'utf8')).content }))
}

describe('AnnotatedMarkdown headings', () => {
  let AM
  before(() => {
    AM = load('app/components/AnnotatedMarkdown.tsx').default
  })
  const render = (md) => renderToStaticMarkup(h(AM, null, md))

  test('every heading gets an id from its text and a scroll margin class', () => {
    const html = render('# One\n\n## Two Words\n\nbody')
    assert.match(html, /<h1 id="one" class="group scroll-mt-24">One<\/h1>/)
    assert.match(html, /<h2 id="two-words" class="group scroll-mt-24">Two Words<a /)
  })
  test('h2-h4 get a "#" link with the accessible name "Link to section: <text>"; h1, h5 and h6 do not', () => {
    const html = render('# a\n\n## Hello World\n\n### Third\n\n#### Fourth\n\n##### Fifth\n\n###### Sixth')
    assert.match(html, /<a href="#hello-world" class="heading-anchor [^"]*" aria-label="Link to section: Hello World">#<\/a>/)
    assert.match(html, /aria-label="Link to section: Third"/)
    assert.match(html, /aria-label="Link to section: Fourth"/)
    assert.equal(count(html, /heading-anchor/g), 3)
    assert.doesNotMatch(html, /Link to section: (a|Fifth|Sixth)"/)
  })
  test('the anchor is hidden until hover or keyboard focus', () => {
    const html = render('## Hello World\n\nbody')
    assert.match(html, /heading-anchor[^"]*opacity-0 group-hover:opacity-100 focus-visible:opacity-100/)
  })
  test('an image-only heading gets an id but no anchor link', () => {
    const html = render('## ![x](y.png)\n\nbody')
    assert.match(html, /<h2 id="section"/)
    assert.equal(count(html, /heading-anchor/g), 0)
  })
  test('repeated headings get -2, -3 and each anchor points at its own heading', () => {
    const html = render('## Same\n\n## Same\n\n## Same')
    assert.deepEqual([...html.matchAll(/<h2 id="([^"]+)"/g)].map((m) => m[1]), ['same', 'same-2', 'same-3'])
    assert.deepEqual([...html.matchAll(/<a href="#([^"]+)"/g)].map((m) => m[1]), ['same', 'same-2', 'same-3'])
  })
  test('the id uses the rendered text: emphasis, code and link text kept', () => {
    const html = render('## Fish **and** `Chips` [here](https://x.test)\n\nbody')
    assert.match(html, /<h2 id="fish-and-chips-here"/)
    assert.match(html, /aria-label="Link to section: Fish and Chips here"/)
  })
  test('setext, quoted and list headings get ids too', () => {
    const html = render('Setext\n======\n\n> ## Quoted\n\n- ## Listed\n')
    assert.deepEqual([...html.matchAll(/<h([12]) id="([^"]+)"/g)].map((m) => m[2]), ['setext', 'quoted', 'listed'])
  })
  test('heading ids equal extractHeadings ids for every real post', () => {
    for (const { file, content } of postFiles()) {
      const ids = [...render(content).matchAll(/<h[1-6] id="([^"]+)" class="group scroll-mt-24"/g)].map((m) => m[1])
      assert.deepEqual(ids, toc.extractHeadings(content).map((x) => x.id), `${file}: rendered ids differ from the TOC ids`)
    }
  })
  test('every tocEntries id of every real post exists as a rendered heading id', () => {
    for (const { file, content } of postFiles()) {
      const html = render(content)
      for (const e of toc.tocEntries(content)) assert.ok(html.includes(`id="${e.id}"`), `${file}: no heading id ${e.id}`)
    }
  })
  test('footnote ids are unchanged from plain markdown-to-jsx', () => {
    const md = 'Claim[^1] and more[^note].\n\n[^1]: First note.\n[^note]: Second note.\n'
    const plain = renderToStaticMarkup(h(MarkdownLib.default, null, md))
    assert.equal(render(md), plain)
    assert.match(plain, /href="#1"/)
  })
  test('a heading holding a footnote reference keeps the default footnote link and a slug with its number', () => {
    const md = '## Foot[^1]\n\n[^1]: note'
    const html = render(md)
    assert.match(html, /<h2 id="foot1" class="group scroll-mt-24">Foot<a href="#1"><sup>1<\/sup><\/a>/)
    assert.match(html, /aria-label="Link to section: Foot1"/)
    assert.match(html, /<div id="1">1: note<\/div>/)
  })
})

describe('AnnotatedMarkdown Strong\'s links', () => {
  let AM
  before(() => {
    AM = load('app/components/AnnotatedMarkdown.tsx').default
  })
  const render = (md) => renderToStaticMarkup(h(AM, null, md))

  test('a curated number links to its word page with the transliteration and gloss as title', () => {
    const html = render('The word H430 appears.')
    const w = words.getWord('H430')
    assert.match(html, new RegExp(`<a href="/words/h430" title="${w.translit} — ${w.gloss.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}" class="text-accent underline`))
    assert.match(html, />H430<\/a> appears/)
  })
  test('an uncurated number links to its word page with no title', () => {
    const html = render('The word H1 appears.')
    assert.match(html, /<a href="\/words\/h1" class="text-accent underline[^"]*">H1<\/a>/)
    assert.doesNotMatch(html, /href="\/words\/h1"[^>]*title=/)
  })
  test('Greek numbers link too, and every number in a paragraph is linked', () => {
    const html = render('G1456 then H430 then G1456')
    assert.deepEqual([...html.matchAll(/href="\/words\/([a-z0-9]+)"/g)].map((m) => m[1]), ['g1456', 'h430', 'g1456'])
  })
  test('a number with leading zeros links to the id without them, and the text keeps the zeros', () => {
    const html = render('See H0430 here.')
    assert.match(html, /href="\/words\/h430"[^>]*>H0430<\/a>/)
  })
  test('out-of-range numbers and lowercase are plain text', () => {
    const html = render('H9999 and h430 and G5625.')
    assert.equal(count(html, /\/words\//g), 0)
  })
  test('not linked inside headings', () => {
    const html = render('## About H430\n\nbody')
    assert.equal(count(html, /\/words\//g), 0)
    assert.match(html, /<h2 id="about-h430"[^>]*>About H430<a /)
  })
  test('not linked inside inline code or code blocks', () => {
    const html = render('`H430` and\n\n```\nG1456\n```\n')
    assert.equal(count(html, /\/words\//g), 0)
    assert.match(html, /<code>H430<\/code>/)
  })
  test('not linked inside an existing link or raw html a/pre/code', () => {
    const html = render('[H430 here](https://x.test)\n\n<a href="https://y.test">G1456</a>\n\n<pre>H1</pre>\n\n<code>G11</code>')
    assert.equal(count(html, /\/words\//g), 0)
    assert.match(html, /<a href="https:\/\/x\.test">H430 here<\/a>/)
  })
  test('is linked inside emphasis, lists and blockquotes', () => {
    const html = render('**H430**\n\n- G1456\n\n> H1')
    assert.equal(count(html, /\/words\//g), 3)
  })
  test('does not use the once-per-post glossary slot: a repeat number is linked every time', () => {
    const html = render('H430. H430. H430.')
    assert.equal(count(html, /href="\/words\/h430"/g), 3)
  })

  describe('precedence: Scripture, then Strong\'s, then glossary', () => {
    const overlapping = (text, mk) => (text.includes('H430') ? [mk(text.indexOf('H430'))] : [])
    test('Scripture wins when its span overlaps a Strong\'s number', () => {
      const stubScripture = {
        findPassageRefs: (t) => overlapping(t, (i) => ({ start: i, end: i + 4, text: 'H430', url: 'https://bible.test/x', source: 'bible' })),
      }
      const html = renderToStaticMarkup(h(load('app/components/AnnotatedMarkdown.tsx', { scripture: stubScripture }).default, null, 'See H430 now'))
      assert.match(html, /<a href="https:\/\/bible\.test\/x" target="_blank" rel="noopener noreferrer"[^>]*>H430<\/a>/)
      assert.equal(count(html, /\/words\//g), 0)
    })
    test('Strong\'s wins when a glossary term overlaps it, and the term keeps its once-per-post slot', () => {
      const stubGlossary = {
        GLOSSARY: [{ id: 'zz', term: 'H430 star', definition: 'stub definition' }],
        findGlossaryTerms: (t, seen) => {
          const i = t.indexOf('H430 star')
          return i >= 0 && !(seen && seen.has('zz')) ? [{ id: 'zz', text: 'H430 star', start: i, end: i + 9 }] : []
        },
      }
      const A = load('app/components/AnnotatedMarkdown.tsx', { glossary: stubGlossary }).default
      const html = renderToStaticMarkup(h(A, null, 'Say H430 star now.'))
      assert.match(html, /<a href="\/words\/h430"[^>]*>H430<\/a> star now\./)
      assert.equal(count(html, /\/glossary#zz/g), 0)
    })
    test('a glossary term that loses an overlap keeps its once-per-post slot for a later use', () => {
      const stubGlossary = {
        GLOSSARY: [{ id: 'zz', term: '430 star', definition: 'stub definition' }],
        findGlossaryTerms: (t) => {
          const i = t.indexOf('430 star')
          return i >= 0 ? [{ id: 'zz', text: '430 star', start: i, end: i + 8 }] : []
        },
      }
      const A = load('app/components/AnnotatedMarkdown.tsx', { glossary: stubGlossary }).default
      const html = renderToStaticMarkup(h(A, null, 'Say H430 star now.\n\nAnd 430 star later.'))
      assert.match(html, /<a href="\/words\/h430"[^>]*>H430<\/a> star now\./)
      assert.equal(count(html, /\/glossary#zz/g), 1)
      assert.match(html, /And <a href="\/glossary#zz"[^>]*>430 star<\/a> later\./)
    })
    test('a Strong\'s number and a glossary term side by side are both linked', () => {
      const html = render('Torah and H430 together')
      assert.equal(count(html, /href="\/glossary#torah"/g), 1)
      assert.equal(count(html, /href="\/words\/h430"/g), 1)
    })
    test('a Scripture reference and a Strong\'s number side by side are both linked', () => {
      const html = render('Genesis 1:1 and H430 together')
      assert.equal(count(html, /href="https:\/\/bible\.moedim\.dev\//g), 1)
      assert.equal(count(html, /href="\/words\/h430"/g), 1)
    })
  })
})

describe('TableOfContents', () => {
  let TOC
  before(() => {
    TOC = load('app/components/TableOfContents.tsx').default
  })
  const entries = [
    { depth: 2, text: 'First', id: 'first' },
    { depth: 3, text: 'Nested', id: 'nested' },
    { depth: 2, text: 'Second', id: 'second' },
  ]
  const render = (e, variant) => renderToStaticMarkup(h(TOC, { entries: e, variant }))

  test('renders nothing below TOC_MIN entries, in both variants', () => {
    assert.equal(constants.TOC_MIN, 3)
    for (const variant of ['inline', 'sidebar']) {
      assert.equal(render([], variant), '')
      assert.equal(render(entries.slice(0, constants.TOC_MIN - 1), variant), '')
    }
  })
  test('inline variant: a closed details "On this page" with a labelled nav, hidden from xl up and in print', () => {
    const html = render(entries, 'inline')
    assert.match(html, /^<details data-print="hide" class="[^"]*xl:hidden[^"]*">/)
    assert.match(html, /<summary [^>]*>On this page<\/summary>/)
    assert.match(html, /<nav aria-label="On this page" class="mt-3">/)
    assert.doesNotMatch(html, /<details[^>]* open/)
  })
  test('sidebar variant: a labelled nav shown only from xl up, sticky and hidden in print', () => {
    const html = render(entries, 'sidebar')
    assert.match(html, /^<nav aria-label="On this page" data-print="hide" class="hidden xl:block sticky /)
    assert.match(html, /<p [^>]*>On this page<\/p>/)
    assert.doesNotMatch(html, /<details/)
  })
  test('both variants list every entry as a link to its id, h3 indented, in order', () => {
    for (const variant of ['inline', 'sidebar']) {
      const html = render(entries, variant)
      assert.deepEqual([...html.matchAll(/<a href="#([^"]+)"/g)].map((m) => m[1]), ['first', 'nested', 'second'], variant)
      assert.match(html, /<li class="pl-4"><a href="#nested"/)
      assert.match(html, /<li><a href="#first"/)
      assert.match(html, />Nested<\/a>/)
    }
  })
  test('no entry is marked current on the server render', () => {
    for (const variant of ['inline', 'sidebar']) assert.doesNotMatch(render(entries, variant), /aria-current/)
  })
  test('entry text is escaped', () => {
    const html = render([{ depth: 2, text: '<b>x</b> & y', id: 'x' }, ...entries.slice(1)], 'inline')
    assert.ok(html.includes('&lt;b&gt;x&lt;/b&gt; &amp; y'))
  })
  test('imports TOC_MIN from constants.mjs, not toc.mjs, and is a client component', () => {
    const src = read('app/components/TableOfContents.tsx')
    assert.match(src, /^"use client";/)
    assert.match(src, /from "\.\.\/lib\/toc\/constants\.mjs"/)
    assert.doesNotMatch(src, /toc\.mjs/)
  })
})

describe('PrintButton', () => {
  test('renders a button that is hidden in print and labelled "Print or save as PDF"', () => {
    const html = renderToStaticMarkup(h(load('app/components/PrintButton.tsx').default))
    assert.match(html, /^<button type="button" data-print="hide" class="print:hidden /)
    assert.match(html, /<\/svg>Print or save as PDF<\/button>$/)
    assert.match(html, /<svg [^>]*aria-hidden="true"/)
  })
  test('calls window.print() on click and is a client component', () => {
    const src = read('app/components/PrintButton.tsx')
    assert.match(src, /^"use client";/)
    assert.match(src, /onClick=\{\(\) => window\.print\(\)\}/)
  })
})

describe('Footer', () => {
  test('lists "Word studies" (to /words) right after Glossary and before the Scripture index', () => {
    const html = renderToStaticMarkup(h(load('app/components/Footer.tsx').default))
    assert.match(html, /<a [^>]*href="\/words"[^>]*>Word studies<\/a>/)
    const at = (s) => html.indexOf(s)
    assert.ok(at('>Glossary<') > 0)
    assert.ok(at('>Glossary<') < at('>Word studies<'), 'Word studies follows Glossary')
    assert.ok(at('>Word studies<') < at('>Scripture index<'), 'Word studies precedes the Scripture index')
  })
})

describe('Word pages (stubbed posts)', () => {
  const POSTS = [
    { slug: 'alpha', title: 'Alpha Post', date: '2020-03-04', content: 'H6944 קֹדֶשׁ and H1 אָב and G9 λόγος and H2449.' },
    { slug: 'beta', title: 'Beta Post', date: '2021-05-06', content: 'H6944 again, G1456 and H5 plain.' },
  ]
  const service = (posts) => ({
    getPostMetadata: () => posts.map(({ slug, title, date }) => ({ slug, title, date })),
    getPostContent: (slug) => ({ content: posts.find((p) => p.slug === slug).content }),
  })
  const notFound = () => {
    const e = new Error('NEXT_NOT_FOUND')
    e.notFound = true
    throw e
  }
  const stubs = (posts) => ({ '../components/PostsService': service(posts), '../../components/PostsService': service(posts), 'next/navigation': { notFound } })
  const date = (iso) => load('app/components/formatDate.ts').formatDate(iso)

  describe('/words', () => {
    let mod
    before(() => {
      mod = load('app/words/page.tsx', stubs(POSTS))
    })
    const html = () => renderToStaticMarkup(h(mod.default))

    test('has Hebrew then Greek sections, each sorted by number', () => {
      const out = html()
      assert.ok(out.indexOf('id="hebrew"') > 0 && out.indexOf('id="hebrew"') < out.indexOf('id="greek"'))
      const ids = [...out.matchAll(/href="\/words\/([a-z0-9]+)"/g)].map((m) => m[1])
      assert.deepEqual(ids, ['h1', 'h5', 'h2449', 'h6944', 'g9', 'g1456'])
    })
    test('curated rows show lemma (lang he, rtl), transliteration and gloss', () => {
      const w = words.getWord('H6944')
      const out = html()
      assert.ok(out.includes(`<span lang="he" dir="rtl" class="text-lg text-ink">${w.lemma}</span>`))
      assert.ok(out.includes(`<span class="italic text-ink-muted">${w.translit}</span>`))
      const row = out.match(/<a href="\/words\/h6944"[\s\S]*?<\/a>/)[0]
      assert.match(row, new RegExp(`>H6944</span> <span lang="he" dir="rtl" class="text-lg text-ink">${w.lemma}</span> <span class="italic text-ink-muted">${w.translit}</span> <span class="text-base text-ink-muted">${w.gloss.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}</span> <span class="text-sm text-ink-subtle">2 posts</span>`))
      assert.ok(out.includes(w.gloss))
      const g = words.getWord('G1456')
      assert.ok(out.includes(`<span lang="grc" class="text-lg text-ink">${g.lemma}</span>`))
    })
    test('uncurated rows say "No definition yet"; with a scraped lemma it is shown, without one it is not', () => {
      const out = html()
      assert.equal(count(out, /No definition yet/g), 3)
      assert.ok(out.includes('lang="he" dir="rtl" class="text-lg text-ink">אָב</span>'))
      assert.ok(out.includes('lang="grc" class="text-lg text-ink">λόγος</span>'))
      const h5 = out.match(/<a href="\/words\/h5"[\s\S]*?<\/a>/)[0]
      assert.doesNotMatch(h5, /lang=/)
    })
    test('shows the post count with correct singular and plural', () => {
      const out = html()
      assert.match(out.match(/<a href="\/words\/h6944"[\s\S]*?<\/a>/)[0], /2 posts/)
      assert.match(out.match(/<a href="\/words\/h1"[\s\S]*?<\/a>/)[0], /1 post</)
    })
    test('shows "No word studies yet." and no sections when no post cites a number', () => {
      const empty = load('app/words/page.tsx', stubs([{ slug: 'x', title: 'X', date: '2020-01-01', content: 'nothing' }]))
      const out = renderToStaticMarkup(h(empty.default))
      assert.match(out, /No word studies yet\./)
      assert.doesNotMatch(out, /id="hebrew"|id="greek"/)
    })
    test('omits a section with no entries', () => {
      const only = load('app/words/page.tsx', stubs([{ slug: 'x', title: 'X', date: '2020-01-01', content: 'H1 only' }]))
      const out = renderToStaticMarkup(h(only.default))
      assert.match(out, /id="hebrew"/)
      assert.doesNotMatch(out, /id="greek"/)
    })
    test('metadata: title, description and canonical /words', () => {
      assert.equal(mod.metadata.title, 'Word studies')
      assert.match(mod.metadata.description, /Strong's number/)
      assert.equal(mod.metadata.alternates.canonical, '/words')
    })
  })

  describe('/words/[id]', () => {
    let mod
    before(() => {
      mod = load('app/words/[id]/page.tsx', stubs(POSTS))
    })
    const page = async (id) => renderToStaticMarkup(await mod.default({ params: Promise.resolve({ id }) }))

    test('dynamicParams is off and generateStaticParams lists every cited number id', () => {
      assert.equal(mod.dynamicParams, false)
      assert.deepEqual(mod.generateStaticParams(), ['h1', 'h5', 'h2449', 'h6944', 'g9', 'g1456'].map((id) => ({ id })))
    })
    test('curated Hebrew page: lemma with lang/dir, transliteration, number, gloss', async () => {
      const w = words.getWord('H6944')
      const out = await page('h6944')
      assert.match(out, new RegExp(`<h1[^>]*><span lang="he" dir="rtl">${w.lemma}</span> <span class="ml-3 [^"]*">${w.translit}</span></h1>`))
      assert.ok(out.includes(`<span class="font-medium text-ink">H6944</span> · ${w.gloss}`))
    })
    test('curated Greek page uses lang="grc" with no dir', async () => {
      const w = words.getWord('G1456')
      const out = await page('g1456')
      assert.ok(out.includes(`<span lang="grc">${w.lemma}</span>`))
      assert.doesNotMatch(out.match(/<h1[\s\S]*?<\/h1>/)[0], /dir=/)
    })
    test('has a Blue Letter Bible lexicon link that opens safely in a new tab', async () => {
      const out = await page('h6944')
      assert.match(out, new RegExp(`<a href="${words.lexiconUrl('H6944').replace(/[.*+?^${}()|[\]\\/]/g, '\\$&')}" target="_blank" rel="noopener noreferrer"[^>]*>Look up H6944 in Blue Letter Bible<span class="sr-only"> \\(opens in new tab\\)</span></a>`))
      assert.match(await page('g1456'), /blueletterbible\.org\/lexicon\/g1456\/kjv\/tr\//)
    })
    test('lists the posts that cite the word with links and formatted dates', async () => {
      const out = await page('h6944')
      assert.match(out, /Posts that cite H6944/)
      assert.match(out, /<a href="\/posts\/alpha"[^>]*>Alpha Post<\/a><span class="text-ink-muted"> · /)
      assert.ok(out.includes(date('2020-03-04')))
      assert.ok(out.includes(date('2021-05-06')))
      assert.ok(out.indexOf('Alpha Post') < out.indexOf('Beta Post'))
      assert.match(out, /<a href="\/words"[^>]*>All word studies<\/a>/)
    })
    test('an uncurated number with a lemma shows the lemma and "No definition yet" and still has the BLB link', async () => {
      const out = await page('h1')
      assert.ok(out.includes('<span lang="he" dir="rtl">אָב</span>'))
      assert.match(out, /<span class="font-medium text-ink">H1<\/span> · No definition yet/)
      assert.match(out, /Look up H1 in Blue Letter Bible/)
      assert.doesNotMatch(out.match(/<h1[\s\S]*?<\/h1>/)[0], /italic/, 'no transliteration for an uncurated number')
    })
    test('an uncurated number with no lemma uses the number as the heading', async () => {
      const out = await page('h5')
      assert.match(out, /<h1 [^>]*>H5<\/h1>/)
      assert.match(out, /No definition yet/)
    })
    test('no word page renders a note paragraph', async () => {
      for (const id of ['h2449', 'h6944', 'h1', 'h5', 'g9', 'g1456']) {
        assert.doesNotMatch(await page(id), /mt-2 text-sm text-ink-muted/, id)
      }
    })
    test('an unknown id is not found', async () => {
      await assert.rejects(() => page('h4'), (e) => e.notFound === true)
      await assert.rejects(() => page('nope'), (e) => e.notFound === true)
    })
    test('metadata: title from the transliteration, description from wordDescription, canonical per word', async () => {
      const m = await mod.generateMetadata({ params: Promise.resolve({ id: 'h6944' }) })
      const w = words.getWord('H6944')
      assert.equal(m.title, `H6944 ${w.translit}`)
      assert.match(m.description, /Strong's H6944/)
      assert.match(m.description, /Cited in/)
      assert.ok(m.description.length <= 160)
      assert.equal(m.alternates.canonical, '/words/h6944')
    })
    test('metadata: uncurated numbers fall back to the lemma or the number and a Strong\'s citation description', async () => {
      const withLemma = await mod.generateMetadata({ params: Promise.resolve({ id: 'h1' }) })
      assert.equal(withLemma.title, 'H1 אָב')
      assert.match(withLemma.description, /Strong's H1/)
      assert.match(withLemma.description, /Cited in/)
      assert.ok(withLemma.description.length <= 160)
      const bare = await mod.generateMetadata({ params: Promise.resolve({ id: 'h5' }) })
      assert.equal(bare.title, 'H5')
    })
    test('metadata for an unknown id is empty', async () => {
      assert.deepEqual(await mod.generateMetadata({ params: Promise.resolve({ id: 'zzz' }) }), {})
    })
  })
})

describe('Post page wiring (source)', () => {
  const src = () => read('app/posts/[slug]/page.tsx')
  test('builds the TOC entries from the post text', () => {
    assert.match(src(), /const toc = tocEntries\(post\.content\)/)
    assert.match(src(), /import \{ TOC_MIN, tocEntries \} from "\.\.\/\.\.\/lib\/toc\/toc\.mjs"/)
  })
  test('renders the inline TOC always and the sidebar TOC only from TOC_MIN entries', () => {
    assert.match(src(), /<TableOfContents entries=\{toc\} variant="inline" \/>/)
    assert.match(src(), /\{toc\.length >= TOC_MIN && \(\s*<div className="hidden xl:block [^"]*">\s*<TableOfContents entries=\{toc\} variant="sidebar" \/>/)
  })
  test('renders the print button in the header and a print-only URL line', () => {
    assert.match(src(), /<PrintButton \/>/)
    assert.match(src(), /<p className="hidden print:block [^"]*">\{printUrl\}<\/p>/)
    assert.match(src(), /const printUrl = `\$\{SITE_URL\.replace\(\/\^https\?:\\\/\\\/\/i, ""\)\}\/posts\/\$\{slug\}`/)
  })
  test('the post image is the generated og.png card, 1200x630 image/png, alt = title', () => {
    const s = src()
    assert.match(s, /image: `\/posts\/\$\{slug\}\/og\.png`/)
    assert.match(s, /imageWidth: 1200,\s*imageHeight: 630,\s*imageType: "image\/png",\s*imageAlt: post\.data\.title/)
  })
  test('emits two JSON-LD scripts, BlogPosting and BreadcrumbList, with the card image first', () => {
    const s = src()
    assert.equal(count(s, /<JsonLd\b/g), 2)
    assert.match(s, /<JsonLd\s+data=\{articleJsonLd\(\{[\s\S]*image: \[absoluteUrl\(`\/posts\/\$\{slug\}\/og\.png`\), \.\.\.\(cover \? \[cover\] : \[\]\)\]/)
    assert.match(s, /<JsonLd data=\{breadcrumbJsonLd\(crumbs\)\} \/>/)
  })
})

describe('Share card route (og.png)', () => {
  const SRC = 'app/posts/[slug]/og.png/route.tsx'
  const posts = [
    { slug: 'solo', title: 'A Short Title', date: '2020-03-04' },
    { slug: 'part-1', title: 'Part One', date: '2020-01-01', series: 'My Series' },
    { slug: 'part-2', title: 'Part Two', date: '2020-02-01', series: 'My Series' },
  ]
  class ImageResponse {
    constructor(element, options) {
      this.element = element
      this.options = options
    }
  }
  const mod = (list = posts, titleOverride) =>
    load(SRC, {
      'next/og': { ImageResponse },
      '../../../components/PostsService': {
        getPostMetadata: () => list,
        getPostContent: (slug) => ({ data: { ...list.find((p) => p.slug === slug), ...(titleOverride ? { title: titleOverride } : {}) } }),
        getSlugParams: () => list.map((p) => ({ slug: p.slug })),
      },
      '../../../components/formatDate': load('app/components/formatDate.ts'),
    })
  const walk = (node, out = { strings: [], nodes: [] }) => {
    if (typeof node === 'string') out.strings.push(node)
    else if (node && typeof node === 'object') {
      out.nodes.push(node)
      for (const c of [].concat(node.props?.children ?? [])) walk(c, out)
    }
    return out
  }
  const card = async (slug, list, title) => {
    const res = await mod(list, title).GET({}, { params: Promise.resolve({ slug }) })
    return { res, ...walk(res.element) }
  }

  test('is statically generated: force-static and generateStaticParams for every post', () => {
    const m = mod()
    assert.equal(m.dynamic, 'force-static')
    assert.deepEqual(m.generateStaticParams(), [{ slug: 'solo' }, { slug: 'part-1' }, { slug: 'part-2' }])
    assert.match(read(SRC), /export const dynamic = "force-static"/)
  })
  test('returns an ImageResponse sized 1200x630', async () => {
    const { res } = await card('solo')
    assert.ok(res instanceof ImageResponse)
    assert.deepEqual(res.options, { width: 1200, height: 630 })
  })
  test('shows the site name, the title and the date; no series line for a post outside a series', async () => {
    const { strings } = await card('solo')
    assert.ok(strings.includes('Moedim.dev'))
    assert.ok(strings.includes('A Short Title'))
    assert.ok(strings.includes(load('app/components/formatDate.ts').formatDate('2020-03-04')))
    assert.ok(!strings.includes('My Series'))
  })
  test('shows the series name for a post in a series', async () => {
    const { strings } = await card('part-2')
    assert.ok(strings.includes('My Series'))
  })
  test('the title block is display:block with a 3-line clamp and ellipsis', async () => {
    const { nodes } = await card('solo')
    const title = nodes.find((n) => n.props.children === 'A Short Title')
    assert.equal(title.props.style.display, 'block')
    assert.equal(title.props.style.lineClamp, 3)
    assert.equal(title.props.style.textOverflow, 'ellipsis')
  })
  test('the title font shrinks for long titles: 80 up to 50 characters, 68 up to 90, 56 beyond', async () => {
    const size = async (len) => {
      const t = 'x'.repeat(len)
      const { nodes } = await card('solo', posts, t)
      return nodes.find((n) => n.props.children === t).props.style.fontSize
    }
    assert.equal(await size(50), 80)
    assert.equal(await size(51), 68)
    assert.equal(await size(90), 68)
    assert.equal(await size(91), 56)
  })
  test('uses the site palette (amber accent, stone ink, warm canvas) from globals.css', async () => {
    const { nodes } = await card('solo')
    const root = nodes[0].props.style
    assert.equal(root.background, '#faf7f0')
    assert.equal(root.borderTop, '16px solid #b45309')
    assert.equal(root.color, '#292524')
  })
})

describe('print CSS (styles/globals.css)', () => {
  const css = read('styles/globals.css')
  // The body of the @media print block, found by brace matching.
  const printBlock = (() => {
    const start = css.indexOf('@media print')
    assert.ok(start >= 0, 'there is an @media print block')
    let depth = 0
    for (let i = css.indexOf('{', start); i < css.length; i++) {
      if (css[i] === '{') depth++
      else if (css[i] === '}' && --depth === 0) return css.slice(css.indexOf('{', start) + 1, i)
    }
    throw new Error('unterminated @media print block')
  })()
  const rules = [...printBlock.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map((m) => ({
    selectors: m[1].split(',').map((s) => s.trim()).filter(Boolean),
    body: m[2].replace(/\s+/g, ' ').trim(),
  }))
  // Every rule that lists the selector, merged (a selector such as body appears in several rules).
  const ruleFor = (selector) => {
    const all = rules.filter((r) => r.selectors.includes(selector))
    return all.length === 0 ? undefined : { selectors: all.flatMap((r) => r.selectors), body: all.map((r) => r.body).join(' ') }
  }

  test('there is exactly one @media print block', () => {
    assert.equal(count(css, /@media print/g), 1)
  })
  test('hides the site chrome, TOC, series nav, related posts, tag chips, scroll-to-top button, update notice and skip link', () => {
    const hidden = ruleFor('[data-print="hide"]')
    assert.ok(hidden, 'a rule lists [data-print="hide"]')
    assert.match(hidden.body, /display: none !important/)
    for (const sel of [
      'body > header', '#site-header', 'body > footer', '.skip-link', 'button[aria-label="Scroll to top"]',
      'body > div:has(> [role="status"])', 'section[aria-labelledby="read-next"]', 'nav[aria-label="More posts"]',
      'nav[aria-label^="Series:"]', 'a.chip',
    ]) {
      assert.ok(hidden.selectors.includes(sel), `hidden in print: ${sel}`)
    }
  })
  test('prints black text on white, including links inside the article', () => {
    const color = rules.find((r) => r.selectors.includes('article a'))
    assert.ok(color, 'article a is in the colour rule')
    for (const sel of ['body', '.prose', '.prose *', 'article h1', 'article h2', 'article p', 'article time', 'article span']) {
      assert.ok(color.selectors.includes(sel), sel)
    }
    assert.match(color.body, /color: #000 !important/)
    assert.match(ruleFor('body').body, /background: #fff !important/)
    assert.match(rules.find((r) => r.selectors.includes('body *')).body, /background: transparent !important/)
  })
  test('uses the full page width for the text', () => {
    assert.match(ruleFor('main').body, /max-width: none !important/)
    assert.match(ruleFor('.prose').body, /max-width: none !important/)
  })
  test('external links print their URL after the text; internal links do not', () => {
    const after = rules.find((r) => r.selectors.some((s) => s.includes('::after')))
    assert.deepEqual(after.selectors, ['.prose a[href^="http"]::after'])
    assert.match(after.body, /content: " \(" attr\(href\) "\)"/)
    assert.equal(rules.filter((r) => r.selectors.some((s) => s.includes('::after'))).length, 1)
  })
  test('headings stay with their next line', () => {
    const r = ruleFor('h1')
    for (const tag of ['h1', 'h2', 'h3', 'h4', 'h5', 'h6']) assert.ok(r.selectors.includes(tag), tag)
    assert.match(r.body, /break-after: avoid/)
  })
  test('images and figures do not split across pages', () => {
    const r = ruleFor('img')
    assert.ok(r.selectors.includes('figure'))
    assert.match(r.body, /break-inside: avoid/)
    assert.match(r.body, /max-height: 9in/)
  })
  test('the base font size is a print size', () => {
    assert.match(ruleFor('html').body, /font-size: 11pt/)
  })
})

describe('SEO image options and JSON-LD image list', () => {
  test('pageMetadata passes the share-card size, type and alt into the Open Graph image', () => {
    const m = seo.pageMetadata({
      path: '/posts/x', title: 'T', image: '/posts/x/og.png', imageWidth: 1200, imageHeight: 630, imageType: 'image/png', imageAlt: 'Alt',
    })
    assert.deepEqual(m.openGraph.images, [{ url: '/posts/x/og.png', alt: 'Alt', width: 1200, height: 630, type: 'image/png' }])
    assert.equal(m.twitter.card, 'summary_large_image')
  })
  test('pageMetadata omits size and type when not given, and alt defaults to the title', () => {
    const [img] = seo.pageMetadata({ path: '/p', title: 'Title', image: 'cover.png' }).openGraph.images
    assert.deepEqual(img, { url: '/cover.png', alt: 'Title' })
  })
  test('pageMetadata keeps an absolute http(s) image URL unchanged and does not mutate its input', () => {
    const input = Object.freeze({ path: '/p', image: 'https://cdn.test/i.png', imageWidth: 10, imageHeight: 20, imageType: 'image/png' })
    const [img] = seo.pageMetadata(input).openGraph.images
    assert.equal(img.url, 'https://cdn.test/i.png')
    assert.equal(img.width, 10)
    assert.equal(img.type, 'image/png')
  })
  test('pageMetadata without an image falls back to the default image with no size override', () => {
    const m = seo.pageMetadata({ path: '/p' })
    assert.deepEqual(m.openGraph.images, [{ ...seo.DEFAULT_IMAGE }])
    assert.equal(m.twitter.card, 'summary')
  })
  test('articleJsonLd lists every image as an absolute URL, in the order given (card first, then cover)', () => {
    const data = seo.articleJsonLd({
      slug: 'x', title: 'T', description: 'D', date: '2020/3/4',
      image: [seo.absoluteUrl('/posts/x/og.png'), '/images/cover.png'],
    })
    assert.deepEqual(data.image, [`${seo.SITE_URL}/posts/x/og.png`, `${seo.SITE_URL}/images/cover.png`])
    assert.equal(data['@type'], 'BlogPosting')
  })
  test('articleJsonLd accepts a single image string and falls back to the default image when none is given', () => {
    const base = { slug: 'x', title: 'T', description: 'D', date: '2020/3/4' }
    assert.deepEqual(seo.articleJsonLd({ ...base, image: '/a.png' }).image, [`${seo.SITE_URL}/a.png`])
    assert.deepEqual(seo.articleJsonLd({ ...base, image: [] }).image, [seo.absoluteUrl(seo.DEFAULT_IMAGE.url)])
    assert.deepEqual(seo.articleJsonLd(base).image, [seo.absoluteUrl(seo.DEFAULT_IMAGE.url)])
  })
})
