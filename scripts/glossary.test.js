'use strict'
// Tests for the glossary (app/lib/glossary/glossary.mjs), the /glossary page, the footer links, AnnotatedMarkdown and the
// UpcomingFeasts reference line. Components are transpiled with TypeScript and server-rendered with a stubbed next/link.
// Read-only for the repo; no network. GLOSSARY_TEST_ROOT points at an alternate repo copy (used for mutation checks).
// Run: node --test scripts/glossary.test.js
const { test, describe, before } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const { pathToFileURL } = require('node:url')

const REAL_ROOT = path.resolve(__dirname, '..')
const ROOT = process.env.GLOSSARY_TEST_ROOT ? path.resolve(process.env.GLOSSARY_TEST_ROOT) : REAL_ROOT
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8')
const real = (name) => require(path.join(REAL_ROOT, 'node_modules', name))
const TS = real('typescript')
const matter = real('gray-matter')
const React = real('react')
const { renderToStaticMarkup } = real('react-dom/server')
const imp = (rel) => import(pathToFileURL(path.join(ROOT, rel)).href)

let GLOSSARY
let findGlossaryTerms
let scripture
let cal
let refLinks
let seo
let words
let toc
before(async () => {
  ;({ GLOSSARY, findGlossaryTerms } = await imp('app/lib/glossary/glossary.mjs'))
  scripture = await imp('app/lib/scripture/scripture.mjs')
  cal = await imp('app/lib/feasts/calendar.mjs')
  refLinks = await imp('app/lib/feasts/reference-links.mjs')
  seo = await imp('app/lib/seo/seo.mjs')
  words = await imp('app/lib/words/words.mjs')
  toc = await imp('app/lib/toc/toc.mjs')
})

const Link = ({ href, children, className, title }) => React.createElement('a', { href, className, title }, children)
// Transpile a .tsx file and evaluate it with a strict require stub that throws on unexpected imports.
function load(rel, glossary, extra = {}) {
  const code = TS.transpileModule(read(rel), {
    fileName: path.basename(rel),
    compilerOptions: { module: TS.ModuleKind.CommonJS, target: TS.ScriptTarget.ES2019, jsx: TS.JsxEmit.ReactJSX },
  }).outputText
  const req = (id) => {
    if (id === 'react' || id === 'react/jsx-runtime' || id === 'markdown-to-jsx') return real(id)
    if (id === 'next/link') return { __esModule: true, default: Link }
    if (id.endsWith('lib/scripture/scripture.mjs')) return scripture
    if (id.endsWith('lib/glossary/glossary.mjs')) return glossary
    if (id.endsWith('lib/feasts/calendar.mjs')) return cal
    if (id.endsWith('lib/seo/seo.mjs')) return seo
    if (id.endsWith('lib/words/words.mjs')) return words
    if (id.endsWith('lib/toc/toc.mjs')) return toc
    if (extra[id]) return extra[id]
    throw new Error(`unexpected import ${id}`)
  }
  const m = { exports: {} }
  new Function('require', 'exports', 'module', code)(req, m.exports, m)
  return m.exports
}

const postBodies = () => {
  const dir = path.join(ROOT, 'posts')
  return fs.readdirSync(dir).filter((f) => f.endsWith('.md')).map((f) => matter(fs.readFileSync(path.join(dir, f), 'utf8')).content)
}
const esc = (t) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#x27;')
const wholeWord = (body, word) => new RegExp(`(?<![\\p{L}\\p{N}])${word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\p{L}\\p{N}])`, 'u').test(body)

describe('GLOSSARY data', () => {
  test('is frozen, 15-30 entries (20 expected), sorted by term', () => {
    assert.ok(Object.isFrozen(GLOSSARY))
    assert.ok(GLOSSARY.length >= 15 && GLOSSARY.length <= 30)
    assert.equal(GLOSSARY.length, 20)
    const terms = GLOSSARY.map((e) => e.term.toLowerCase())
    assert.deepEqual(terms, [...terms].sort((a, b) => a.localeCompare(b, 'en')))
    assert.ok(!GLOSSARY.some((e) => e.id === 'purim'))
  })
  test('ids are unique kebab-case of the term; torah and yeshua exist', () => {
    const ids = GLOSSARY.map((e) => e.id)
    assert.equal(new Set(ids).size, ids.length)
    for (const e of GLOSSARY) {
      assert.match(e.id, /^[a-z0-9]+(-[a-z0-9]+)*$/)
      assert.equal(e.id, e.term.toLowerCase().replace(/\s+/g, '-'))
      assert.ok(Object.isFrozen(e))
      assert.ok(e.definition.length > 20)
    }
    assert.equal(GLOSSARY.find((e) => e.id === 'torah').term, 'Torah')
    assert.equal(GLOSSARY.find((e) => e.id === 'yeshua').term, 'Yeshua')
  })
  test('hebrew, when present, is Hebrew script', () => {
    for (const e of GLOSSARY) if (e.hebrew !== undefined) assert.match(e.hebrew, /^[֐-׿\s"]+$/u, e.id)
  })
  test('every entry term or alias occurs as a whole word in some post body', () => {
    const bodies = postBodies()
    for (const e of GLOSSARY) {
      const hit = [e.term, ...e.aliases].some((w) => bodies.some((b) => wholeWord(b, w)))
      assert.ok(hit, `${e.id} is not used in any post`)
    }
  })
})

describe('findGlossaryTerms', () => {
  test('finds whole words with exact start/end/text/id', () => {
    const s = 'The Torah and Yeshua.'
    const r = findGlossaryTerms(s)
    assert.deepEqual(r.map((x) => [x.text, x.id]), [['Torah', 'torah'], ['Yeshua', 'yeshua']])
    for (const x of r) assert.equal(s.slice(x.start, x.end), x.text)
  })
  test('matches aliases to the entry id', () => {
    assert.deepEqual(findGlossaryTerms('Passover and Sabbath').map((x) => x.id), ['pesach', 'shabbat'])
  })
  test('whole-word only: no match inside a longer word', () => {
    assert.deepEqual(findGlossaryTerms('Torahs, Messiahship, preMoedim, Moedimx'), [])
    assert.equal(findGlossaryTerms('(Torah)').length, 1)
    assert.equal(findGlossaryTerms('Torah.').length, 1)
  })
  test('case-sensitive', () => {
    assert.deepEqual(findGlossaryTerms('torah TORAH yeshua'), [])
  })
  test('longest first: Yom Kippur is one span', () => {
    const r = findGlossaryTerms('On Yom Kippur we fast.')
    assert.deepEqual(r.map((x) => [x.text, x.id]), [['Yom Kippur', 'yom-kippur']])
  })
  test('spans are ordered and non-overlapping, repeats all returned without seen', () => {
    const r = findGlossaryTerms('Torah, Messiah, Torah')
    assert.equal(r.length, 3)
    for (let i = 1; i < r.length; i++) assert.ok(r[i].start >= r[i - 1].end)
  })
  test('seen: only the first occurrence per id, and ids are recorded', () => {
    const seen = new Set()
    const r = findGlossaryTerms('Torah and Torah', seen)
    assert.equal(r.length, 1)
    assert.equal(r[0].start, 0)
    assert.ok(seen.has('torah'))
    assert.deepEqual(findGlossaryTerms('Torah again', seen), [])
    assert.equal(findGlossaryTerms('Torah and Messiah', seen).length, 1)
    assert.ok(seen.has('messiah'))
  })
  test('seen skips alias occurrences of an already-seen id', () => {
    const seen = new Set(['pesach'])
    assert.deepEqual(findGlossaryTerms('Pesach and Passover', seen), [])
  })
  test('non-string input returns [] and never throws', () => {
    for (const v of [null, undefined, 7, {}, []]) assert.deepEqual(findGlossaryTerms(v), [])
  })
  test('empty string yields no terms', () => {
    assert.deepEqual(findGlossaryTerms(''), [])
  })
})

describe('/glossary page', () => {
  let html
  before(() => {
    const PageHero = ({ title, description }) => React.createElement('header', null, React.createElement('h1', null, title), React.createElement('p', null, description))
    const mod = load('app/glossary/page.tsx', { GLOSSARY, findGlossaryTerms }, { '../components/PageHero': { __esModule: true, default: PageHero } })
    html = renderToStaticMarkup(React.createElement(mod.default))
    assert.equal(mod.metadata.title, 'Glossary')
    assert.ok(mod.metadata.description.length > 10)
  })
  test('renders one dl with one dt id per entry and a dd definition', () => {
    assert.equal((html.match(/<dl[ >]/g) || []).length, 1)
    for (const e of GLOSSARY) {
      assert.equal((html.match(new RegExp(`<dt id="${e.id}"`, 'g')) || []).length, 1, e.id)
      assert.ok(html.includes(e.term))
      assert.ok(html.includes(esc(e.definition)), `${e.id} definition`)
    }
    assert.equal((html.match(/<dt /g) || []).length, GLOSSARY.length)
    assert.equal((html.match(/<dd[ >]/g) || []).length, GLOSSARY.length)
  })
  test('Hebrew renders with lang="he" dir="rtl"', () => {
    const withHebrew = GLOSSARY.filter((e) => e.hebrew).length
    assert.equal((html.match(/lang="he" dir="rtl"/g) || []).length, withHebrew)
    assert.ok(html.includes(GLOSSARY.find((e) => e.id === 'torah').hebrew))
  })
  test('notes that definitions describe how the site uses each term', () => {
    assert.match(html, /how this site uses each term/)
  })
})

describe('Footer links', () => {
  test('links /glossary and /search, not /tags', () => {
    const src = read('app/components/Footer.tsx')
    assert.match(src, /href="\/glossary"/)
    assert.match(src, /href="\/search"/)
    assert.doesNotMatch(src, /\/tags/)
    assert.ok(src.indexOf('href="/search"') < src.indexOf('href="/glossary"'), 'Glossary link follows Search')
  })
})

describe('AnnotatedMarkdown (server-rendered)', () => {
  let AnnotatedMarkdown
  before(() => {
    AnnotatedMarkdown = load('app/components/AnnotatedMarkdown.tsx', { GLOSSARY, findGlossaryTerms }).default
  })
  const render = (md) => renderToStaticMarkup(React.createElement(AnnotatedMarkdown, null, md))
  const count = (html, re) => (html.match(re) || []).length
  const bibleLinks = (html) => count(html, /href="https:\/\/bible\.moedim\.dev\//g)

  test('links only the first glossary occurrence and every Scripture reference with safe target/rel', () => {
    const html = render('Torah in Lev 23:5 and Torah again. See Acts 15.')
    assert.equal(count(html, /href="\/glossary#torah"/g), 1)
    assert.equal(bibleLinks(html), 2)
    assert.match(html, /<a href="https:\/\/bible\.moedim\.dev\/Leviticus\/23\/5" target="_blank" rel="noopener noreferrer" title="Read Lev 23:5 in the Hebrew Bible Reader"/)
    assert.equal(count(html, /target="_blank" rel="noopener noreferrer"/g), 2)
    assert.match(html, /Torah<\/a> in /)
    assert.ok(html.includes('Torah again'), 'second occurrence stays plain text')
  })
  test('first occurrence only holds across paragraphs, lists and emphasis (one Set per render)', () => {
    const html = render('Torah first.\n\nTorah second.\n\n- Torah third\n\n**Torah** fourth')
    assert.equal(count(html, /href="\/glossary#torah"/g), 1)
    assert.match(html, /<p><a [^>]*>Torah<\/a> first\./)
    assert.equal(count(render('Torah.'), /\/glossary#torah/g), 1)
    assert.equal(count(render('Torah.\n\nMessiah.'), /\/glossary#/g), 2)
  })
  test('glossary link carries the definition as title', () => {
    const html = render('Hello Yeshua')
    const def = GLOSSARY.find((e) => e.id === 'yeshua').definition
    assert.ok(html.includes(`title="${esc(def)}"`))
  })
  test('no annotation inside inline code, existing links or headings', () => {
    const html = render('`Lev 23:5` and `Torah` [Acts 15 Torah](https://x)\n\n## Torah Lev 23:5\n\nplain')
    assert.equal(bibleLinks(html), 0)
    assert.equal(count(html, /\/glossary#/g), 0)
    assert.match(html, /<code>Lev 23:5<\/code>/)
    assert.match(html, /<a href="https:\/\/x">Acts 15 Torah<\/a>/)
    assert.match(html, /<h2[^>]*>Torah Lev 23:5<a [^>]*>#<\/a><\/h2>/)
  })
  test('no annotation inside fenced code blocks', () => {
    const html = render('```\nTorah Lev 23:5\n```\n')
    assert.equal(count(html, /<a /g), 0)
    assert.match(html, /<pre>/)
  })
  test('no annotation inside raw HTML a, h1-h6, pre and code', () => {
    for (const tag of ['a href="https://x"', 'h1', 'h3', 'h6', 'pre', 'code']) {
      const name = tag.split(' ')[0]
      const html = render(`<${tag}>Torah Lev 23:5</${name}>\n\nTorah after`)
      assert.equal(bibleLinks(html), 0, `${name}: scripture annotated inside raw html`)
      assert.equal(count(html, /\/glossary#torah/g), 1, `${name}: glossary only in the text after`)
      assert.match(html, new RegExp(`${name}[^>]*>Torah Lev 23:5</${name}>`), name)
    }
  })
  test('a heading does not consume the once-per-post glossary slot', () => {
    const html = render('## Torah\n\nTorah text')
    assert.equal(count(html, /\/glossary#torah/g), 1)
  })
  test('Scripture wins on overlap and the term keeps its glossary slot', () => {
    const html = render('Read Leviticus 23:5 then Passover.')
    assert.equal(bibleLinks(html), 1)
    assert.equal(count(html, /href="\/glossary#pesach"/g), 1)
    assert.match(html, /Passover<\/a>\./)
    // A stub term that overlaps a Scripture span loses to it and does not consume the once-per-post slot.
    const stub = {
      GLOSSARY: [{ id: 'acts', term: 'Acts', aliases: [], definition: 'stub' }],
      findGlossaryTerms: (t, seen) => [...t.matchAll(/\bActs\b/g)].filter(() => !(seen && seen.has('acts')) && (seen ? seen.add('acts') : true)).map((m) => ({ start: m.index, end: m.index + 4, text: 'Acts', id: 'acts' })),
    }
    const Stubbed = load('app/components/AnnotatedMarkdown.tsx', stub).default
    const overlap = renderToStaticMarkup(React.createElement(Stubbed, null, 'Acts 15:1 here.\n\nThe book of Acts.'))
    assert.match(overlap, /<a href="https:\/\/bible\.moedim\.dev\/[^>]*>Acts 15:1<\/a> here\./)
    assert.equal(count(overlap, /\/glossary#acts/g), 1)
    assert.match(overlap, /book of <a href="\/glossary#acts"[^>]*>Acts<\/a>\./)
  })
  test('a glossary term overlapping a Scripture span keeps its slot for a later use in the same text node', () => {
    const stub = {
      GLOSSARY: [{ id: 'acts', term: 'Acts', aliases: [], definition: 'stub' }],
      findGlossaryTerms: (t, seen) => [...t.matchAll(/\bActs\b/g)].filter(() => !(seen && seen.has('acts')) && (seen ? seen.add('acts') : true)).map((m) => ({ start: m.index, end: m.index + 4, text: 'Acts', id: 'acts' })),
    }
    const Stubbed = load('app/components/AnnotatedMarkdown.tsx', stub).default
    const html = renderToStaticMarkup(React.createElement(Stubbed, null, 'Acts 15:1 and the book of Acts.'))
    assert.match(html, /<a href="https:\/\/bible\.moedim\.dev\/[^>]*>Acts 15:1<\/a> and the book of /)
    assert.equal(count(html, /\/glossary#acts/g), 1)
    assert.match(html, /book of <a href="\/glossary#acts"[^>]*>Acts<\/a>\./)
  })
  test('other markdown output is the same as plain markdown-to-jsx', () => {
    const Markdown = real('markdown-to-jsx').default
    const md = 'Title\n\n- one\n- two\n\n**bold** and *em* with no refs\n'
    assert.equal(render(md), renderToStaticMarkup(React.createElement(Markdown, null, md)))
  })
})

describe('UpcomingFeasts reference line', () => {
  test('renders the feast reference as a Hebrew Bible Reader link', () => {
    const mod = load('app/components/feasts/UpcomingFeasts.tsx', { GLOSSARY, findGlossaryTerms })
    const html = renderToStaticMarkup(
      React.createElement(mod.default, { initial: cal.upcomingFeasts(new Date(Date.UTC(2026, 0, 1)), 12), posts: {}, references: refLinks.feastReferenceLinks(cal.FEASTS) }),
    )
    assert.match(html, /<a href="https:\/\/bible\.moedim\.dev\/Leviticus\/23\/5" target="_blank" rel="noopener noreferrer" title="Read Leviticus 23:5 in the Hebrew Bible Reader"[^>]*>Leviticus 23:5<\/a>/)
    assert.match(html, /href="https:\/\/bible\.moedim\.dev\/Leviticus\/23\/6-8"/)
  })
})
