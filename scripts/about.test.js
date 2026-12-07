'use strict'
// Tests that the About page text lives in app/about/about.md and is rendered from it.
// ABOUT_TEST_ROOT points at an alternate repo copy (used for mutation checks).
// Run: node --test scripts/about.test.js
const { test, describe, before } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const os = require('node:os')
const { pathToFileURL } = require('node:url')
const path = require('node:path')

const REAL_ROOT = path.resolve(__dirname, '..')
const ROOT = process.env.ABOUT_TEST_ROOT ? path.resolve(process.env.ABOUT_TEST_ROOT) : REAL_ROOT
const matter = require(path.join(REAL_ROOT, 'node_modules', 'gray-matter'))
const real = (name) => require(path.join(REAL_ROOT, 'node_modules', name))
const TS = real('typescript')
const React = real('react')
const { renderToStaticMarkup } = real('react-dom/server')
const escRe = (t) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8')

const about = matter(read('app/about/about.md'))

// Transpile a .tsx file (from ROOT) and evaluate it with a strict require stub.
let libs
function loadTsx(rel, req) {
  const code = TS.transpileModule(read(rel), {
    fileName: path.basename(rel),
    compilerOptions: { module: TS.ModuleKind.CommonJS, target: TS.ScriptTarget.ES2019, jsx: TS.JsxEmit.ReactJSX },
  }).outputText
  const m = { exports: {} }
  new Function('require', 'exports', 'module', code)(req, m.exports, m)
  return m.exports
}

// Loads app/about/page.tsx with process.cwd() set to `cwd`, so it reads that tree's app/about/about.md.
function loadPage(cwd) {
  const Link = ({ href, children, className, title }) => React.createElement('a', { href, className, title }, children)
  const PageHero = ({ title, description }) => React.createElement('section', null, React.createElement('h1', null, title), React.createElement('p', null, description))
  const reqAnnotated = (id) => {
    if (id === 'react' || id === 'react/jsx-runtime' || id === 'markdown-to-jsx') return real(id)
    if (id === 'next/link') return { __esModule: true, default: Link }
    for (const k of ['scripture/scripture', 'glossary/glossary', 'words/words', 'toc/toc']) if (id.endsWith(`lib/${k}.mjs`)) return libs[k]
    throw new Error(`unexpected import ${id}`)
  }
  const Annotated = loadTsx('app/components/AnnotatedMarkdown.tsx', reqAnnotated)
  const req = (id) => {
    if (id === 'react' || id === 'react/jsx-runtime') return real(id)
    if (id === 'fs' || id === 'path') return { __esModule: true, default: require(id) }
    if (id === 'gray-matter') return { __esModule: true, default: matter }
    if (id.endsWith('lib/seo/seo.mjs')) return { pageMetadata: () => ({}), absoluteUrl: (p) => `https://moedim.dev${p}` }
    if (id.endsWith('components/JsonLd')) return { __esModule: true, default: ({ data }) => React.createElement('script', { type: 'application/ld+json' }, JSON.stringify(data)) }
    if (id.endsWith('components/PageHero')) return { __esModule: true, default: PageHero }
    if (id.endsWith('components/AnnotatedMarkdown')) return Annotated
    throw new Error(`unexpected import ${id}`)
  }
  const prev = process.cwd()
  process.chdir(cwd)
  try {
    const mod = loadTsx('app/about/page.tsx', req)
    return { Page: mod.default, metadata: mod.metadata }
  } finally {
    process.chdir(prev)
  }
}

describe('About page markdown source', () => {
  before(async () => {
    const imp = (rel) => import(pathToFileURL(path.join(ROOT, rel)).href)
    libs = {
      'scripture/scripture': await imp('app/lib/scripture/scripture.mjs'),
      'glossary/glossary': await imp('app/lib/glossary/glossary.mjs'),
      'words/words': await imp('app/lib/words/words.mjs'),
      'toc/toc': await imp('app/lib/toc/toc.mjs'),
    }
  })

  for (const field of ['title', 'description', 'summaryTitle', 'summary']) {
    test(`about.md has a non-empty "${field}" frontmatter field`, () => {
      assert.equal(typeof about.data[field], 'string')
      assert.ok(about.data[field].trim().length > 0)
    })
  }

  test('the rendered page contains every h2, the card and the metadata description', () => {
    const { Page, metadata } = loadPage(ROOT)
    const html = renderToStaticMarkup(React.createElement(Page))
    const h2s = [...about.content.matchAll(/^## (.+)$/gm)].map((m) => m[1].trim())
    assert.ok(h2s.length >= 4, 'about.md should have h2 sections')
    for (const h of h2s) assert.match(html, new RegExp('<h2[^>]*>' + escRe(h)), `h2 "${h}" not rendered`)
    assert.ok(html.includes(about.data.summaryTitle))
    assert.ok(html.includes(about.data.summary.replace(/'/g, '&#x27;')))
    assert.ok(html.includes(about.data.title))
    assert.equal(metadata.description, about.data.description)
    assert.equal(metadata.title, 'About')
  })

  test('page.tsx has no hard-coded paragraph text', () => {
    const page = read('app/about/page.tsx')
    assert.ok(!page.includes('Messianic Judaism is a movement'))
    assert.ok(!page.includes(about.data.summary))
    assert.ok(!page.includes(about.data.description))
  })

  test('loading the page against an about.md missing "summary" throws loudly', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'about-test-'))
    try {
      fs.mkdirSync(path.join(dir, 'app/about'), { recursive: true })
      const { summary, ...rest } = about.data
      fs.writeFileSync(path.join(dir, 'app/about/about.md'), matter.stringify(about.content, rest))
      assert.throws(() => loadPage(dir), /missing or empty frontmatter field "summary"/)
    } finally {
      fs.rmSync(dir, { recursive: true, force: true })
    }
  })
})
