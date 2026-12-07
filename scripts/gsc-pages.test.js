'use strict'
// Tests for the Search Console indexing fixes: wordDescription (meta description for /words/[id]), the word page intro
// paragraph, and the ContactPage / AboutPage JSON-LD. Pages are transpiled with TypeScript and server-rendered with
// stubbed imports (the loaders throw on any import they do not know). Fully offline; read-only for the repo.
// Run: node --test scripts/gsc-pages.test.js
const { test, describe, before } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const { pathToFileURL } = require('node:url')

const ROOT = path.resolve(__dirname, '..')
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8')
const real = (name) => require(path.join(ROOT, 'node_modules', name))
const TS = real('typescript')
const React = real('react')
const matter = real('gray-matter')
const { renderToStaticMarkup } = real('react-dom/server')
const imp = (rel) => import(pathToFileURL(path.join(ROOT, rel)).href)
const h = React.createElement

let words, seo, seoMod
before(async () => {
  words = await imp('app/lib/words/words.mjs')
  seo = await imp('app/lib/seo/seo.mjs')
  seoMod = seo
})

function loadTsx(rel, req) {
  const code = TS.transpileModule(read(rel), {
    fileName: path.basename(rel),
    compilerOptions: { module: TS.ModuleKind.CommonJS, target: TS.ScriptTarget.ES2019, jsx: TS.JsxEmit.ReactJSX },
  }).outputText
  const m = { exports: {} }
  new Function('require', 'exports', 'module', code)(req, m.exports, m)
  return m.exports
}
const Link = ({ href, children, className }) => h('a', { href, className }, children)
// The real JsonLd component, so seo.mjs jsonLdString is exercised.
const loadJsonLd = () => loadTsx('app/components/JsonLd.tsx', (id) => {
  if (id === 'react/jsx-runtime' || id === 'react') return real(id)
  if (id.endsWith('lib/seo/seo.mjs')) return seoMod
  throw new Error(`unexpected import ${id}`)
}).default
const JsonLd = (props) => loadJsonLd()(props)
const PageHero = ({ title, description }) => h('section', null, h('h1', null, title), h('p', null, description))
const stubRequire = (extra) => (id) => {
  if (id === 'react' || id === 'react/jsx-runtime') return real(id)
  if (id === 'next/link') return { __esModule: true, default: Link }
  if (id.endsWith('lib/seo/seo.mjs')) return seo
  if (id.endsWith('components/JsonLd')) return { __esModule: true, default: JsonLd }
  if (id.endsWith('components/PageHero')) return { __esModule: true, default: PageHero }
  for (const [suffix, mod] of Object.entries(extra)) if (id.endsWith(suffix)) return mod
  throw new Error(`unexpected import ${id}`)
}
// JSON-LD is rendered as JSON text inside a script tag; pull it back out.
const jsonLd = (out) => JSON.parse(out.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)[1].replace(/&quot;/g, '"'))

describe('wordDescription', () => {
  const entry = (over = {}) => ({
    strongs: 'H3068', lang: 'hebrew', lemma: 'יְהֹוָה', translit: 'Yᵉhôvâh', gloss: 'the LORD',
    posts: [{ slug: 'a', title: 'A' }], ...over,
  })
  const posts = (...titles) => titles.map((t, i) => ({ slug: 's' + i, title: t }))

  test('exact string for a 1-post fixture', () => {
    assert.equal(words.wordDescription(entry()), "Yᵉhôvâh (יְהֹוָה), Strong's H3068: the LORD. Cited in 1 Moedim.dev post: A.")
  })
  test('2 and 3 posts use "posts" and a "; " title list', () => {
    assert.equal(words.wordDescription(entry({ posts: posts('A', 'B') })), "Yᵉhôvâh (יְהֹוָה), Strong's H3068: the LORD. Cited in 2 Moedim.dev posts: A; B.")
    assert.equal(words.wordDescription(entry({ posts: posts('A', 'B', 'C') })), "Yᵉhôvâh (יְהֹוָה), Strong's H3068: the LORD. Cited in 3 Moedim.dev posts: A; B; C.")
  })
  test('0 posts and more than 3 posts give no title list', () => {
    assert.equal(words.wordDescription(entry({ posts: [] })), "Yᵉhôvâh (יְהֹוָה), Strong's H3068: the LORD. Cited in 0 Moedim.dev posts.")
    const d = words.wordDescription(entry({ posts: posts('A', 'B', 'C', 'D') }))
    assert.equal(d, "Yᵉhôvâh (יְהֹוָה), Strong's H3068: the LORD. Cited in 4 Moedim.dev posts.")
    assert.doesNotMatch(d, /;/)
  })
  test('falls back when translit, lemma or gloss is missing', () => {
    const d = words.wordDescription(entry({ translit: undefined, lemma: undefined, gloss: undefined }))
    assert.equal(d, "H3068, Strong's H3068: a word studied on Moedim.dev. Cited in 1 Moedim.dev post: A.")
  })
  test('each single missing field falls back on its own', () => {
    assert.equal(words.wordDescription(entry({ translit: undefined })), "H3068 (יְהֹוָה), Strong's H3068: the LORD. Cited in 1 Moedim.dev post: A.")
    assert.equal(words.wordDescription(entry({ lemma: undefined })), "Yᵉhôvâh, Strong's H3068: the LORD. Cited in 1 Moedim.dev post: A.")
    assert.equal(words.wordDescription(entry({ gloss: undefined })), "Yᵉhôvâh (יְהֹוָה), Strong's H3068: a word studied on Moedim.dev. Cited in 1 Moedim.dev post: A.")
  })
  test('a long input is cut at a word boundary, ends in an ellipsis and is at most 160 chars', () => {
    const words160 = Array.from({ length: 40 }, (_, i) => 'wordnumber' + i).join(' ')
    const d = words.wordDescription(entry({ gloss: words160 }))
    assert.ok(d.length <= 160, String(d.length))
    assert.ok(d.endsWith('…'))
    const lastWord = d.slice(0, -1).split(' ').pop()
    assert.match(lastWord, /^wordnumber\d+$/, 'last kept word is whole')
    assert.ok(words160.split(' ').includes(lastWord))
  })
  test('does not mutate its input', () => {
    const e = entry({ posts: posts('A.', 'B') })
    const copy = structuredClone(e)
    words.wordDescription(e)
    assert.deepEqual(e, copy)
  })
  test('a non-last title loses a trailing "." (no ".;"), keeps "?" and "!", and the last title is untouched', () => {
    const d = words.wordDescription(entry({ posts: posts('One.', 'Two?', 'Three!') }))
    assert.ok(d.includes('One; Two?; Three!'), d)
    assert.doesNotMatch(d, /\.;/)
    const last = words.wordDescription(entry({ posts: posts('One', 'End.') }))
    assert.ok(last.endsWith('One; End.'), last)
  })
  test('H3068 and H1961 are curated entries', () => {
    assert.equal(words.getWord('H3068').translit, 'Yᵉhôvâh')
    assert.ok(words.getWord('H3068').gloss)
    assert.equal(words.getWord('H1961').translit, 'hâyâh')
    assert.ok(words.getWord('H1961').gloss)
  })
})

describe('/words/[id] page', () => {
  const POSTS = [
    { slug: 'alpha', title: 'Alpha Post', date: '2020-03-04', content: 'H3068 and H1961 here.' },
    { slug: 'beta', title: 'Beta Post', date: '2021-05-06', content: 'H3068 again.' },
  ]
  let mod
  before(() => {
    const service = {
      getPostMetadata: () => POSTS.map(({ slug, title, date }) => ({ slug, title, date })),
      getPostContent: (slug) => ({ content: POSTS.find((p) => p.slug === slug).content }),
    }
    const notFound = () => { throw new Error('NEXT_NOT_FOUND') }
    const formatDate = { formatDate: (d) => String(d) }
    const req = stubRequire({
      'components/PostsService': service,
      'components/formatDate': formatDate,
      'next/navigation': { notFound },
      'lib/words/words.mjs': words,
    })
    mod = loadTsx('app/words/[id]/page.tsx', req)
  })
  const page = async (id) => renderToStaticMarkup(await mod.default({ params: Promise.resolve({ id }) }))

  test('intro paragraph states the number and a plural post count', async () => {
    const out = await page('h3068')
    assert.match(out, /<p [^>]*>Strong&#x27;s H3068 is cited in 2 posts on Moedim\.dev\.<\/p>/)
  })
  test('intro paragraph uses the singular for one post', async () => {
    const out = await page('h1961')
    assert.match(out, /Strong&#x27;s H1961 is cited in 1 post on Moedim\.dev\./)
  })
  test('generateMetadata uses wordDescription', async () => {
    const md = await mod.generateMetadata({ params: Promise.resolve({ id: 'h3068' }) })
    const entry = words.buildWordIndex(POSTS.map((p) => ({ ...p }))).find((e) => e.id === 'h3068')
    assert.equal(md.description, words.wordDescription(entry))
    assert.match(md.description, /^Yᵉhôvâh .*Cited in 2 Moedim\.dev posts: /)
  })
})

describe('ContactPage JSON-LD', () => {
  test('renders ContactPage with the contact url and the metadata description', () => {
    const mod = loadTsx('app/contact/page.tsx', stubRequire({
      'components/contact/ContactForm': { __esModule: true, default: () => null },
      'components/contact/SubscribeForm': { __esModule: true, default: () => null },
      'shared/contract.mjs': { TOPICS: [{ id: 't', label: 'A topic' }] },
    }))
    const out = renderToStaticMarkup(h(mod.default))
    const ld = jsonLd(out)
    assert.ok(out.includes('"@type":"ContactPage"'), 'literal @type in markup')
    assert.equal(ld['@type'], 'ContactPage')
    assert.equal(ld.url, 'https://moedim.dev/contact')
    assert.ok(mod.metadata.description.length > 20)
    assert.equal(ld.description, mod.metadata.description)
  })
})

describe('AboutPage JSON-LD', () => {
  test('renders AboutPage with the about url and the metadata description', () => {
    const req = stubRequire({
      'components/AnnotatedMarkdown': { __esModule: true, default: ({ children }) => h('div', null, children) },
      fs: { __esModule: true, default: fs },
      path: { __esModule: true, default: path },
      'gray-matter': { __esModule: true, default: matter },
    })
    // The page reads app/about/about.md relative to process.cwd() at module load.
    const prev = process.cwd()
    process.chdir(ROOT)
    let mod
    let out
    try {
      mod = loadTsx('app/about/page.tsx', req)
      out = renderToStaticMarkup(h(mod.default))
    } finally {
      process.chdir(prev)
    }
    const ld = jsonLd(out)
    assert.ok(out.includes('"@type":"AboutPage"'), 'literal @type in markup')
    assert.equal(ld['@type'], 'AboutPage')
    assert.equal(ld.url, 'https://moedim.dev/about')
    assert.ok(mod.metadata.description.length > 20)
    assert.equal(ld.description, mod.metadata.description)
    assert.equal(mod.metadata.description, matter(read('app/about/about.md')).data.description)
  })
})
