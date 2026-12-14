'use strict'
// Tests for the Apocrypha finder (app/lib/scripture/apocrypha.mjs), the merged findPassageRefs (scripture.mjs), rendering through
// AnnotatedMarkdown, buildApocryphaIndex, the /scripture Apocrypha section and the apocrypha-refs helper CLI.
// Read-only for the repo; no network. APOCRYPHA_TEST_ROOT points at an alternate repo copy (used for mutation checks).
// Run: node --test scripts/apocrypha.test.js
const { test, describe, before } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const vm = require('node:vm')
const { pathToFileURL } = require('node:url')
const { spawnSync } = require('node:child_process')

const REAL_ROOT = path.resolve(__dirname, '..')
const ROOT = process.env.APOCRYPHA_TEST_ROOT ? path.resolve(process.env.APOCRYPHA_TEST_ROOT) : REAL_ROOT
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8')
const real = (name) => require(path.join(REAL_ROOT, 'node_modules', name))
const TS = real('typescript')
const matter = real('gray-matter')
const React = real('react')
const { renderToStaticMarkup } = real('react-dom/server')
const imp = (rel) => import(pathToFileURL(path.join(ROOT, rel)).href)
const HELPER = path.join(ROOT, '.claude/skills/apocrypha-refs/apocrypharef.mjs')
const BATCH = 40

// The pinned table (task 02), written literally: [name, chapters, short].
const TABLE = [
  ['1 Esdras', 9, '1 Esd'],
  ['2 Esdras', 16, '2 Esd'],
  ['Tobit', 14, 'Tob'],
  ['Judith', 16, 'Jdt'],
  ['Greek Esther', 10, 'Add Esth'],
  ['Wisdom of Solomon', 19, 'Wis'],
  ['Sirach', 51, 'Sir'],
  ['Baruch', 5, 'Bar'],
  ['Letter of Jeremiah', 1, 'Ep Jer'],
  ['Prayer of Azariah', 1, 'Pr Azar'],
  ['Susanna', 1, 'Sus'],
  ['Bel and the Dragon', 1, 'Bel'],
  ['Prayer of Manasseh', 1, 'Pr Man'],
  ['1 Maccabees', 16, '1 Macc'],
  ['2 Maccabees', 15, '2 Macc'],
  ['3 Maccabees', 7, '3 Macc'],
  ['4 Maccabees', 18, '4 Macc'],
]

let apo
let scripture
let idx
let svc
let posts // [{ file, slug, title, date, content }]
let distinct // distinct Apocrypha refs across posts, by text

const inRoot = (fn) => {
  const prev = process.cwd()
  process.chdir(ROOT)
  try {
    return fn()
  } finally {
    process.chdir(prev)
  }
}

// The REAL app/components/PostsService.ts, transpiled and run in a vm (pattern of scripture-index.test.js), rooted at ROOT.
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

before(async () => {
  apo = await imp('app/lib/scripture/apocrypha.mjs')
  scripture = await imp('app/lib/scripture/scripture.mjs')
  idx = await imp('app/lib/scripture/scripture-index.mjs')
  svc = loadPostsService()
  posts = inRoot(() => svc.getPostMetadata('asc').map((p) => ({ file: `posts/${p.slug}.md`, slug: p.slug, title: p.title, date: p.date, content: svc.getPostContent(p.slug).content })))
  // The service lists published posts only; drafts are held to the same Apocrypha rules, so add them from disk.
  const { isDraft } = require(path.join(REAL_ROOT, 'app/lib/posts/draft.mjs'))
  for (const f of fs.readdirSync(path.join(ROOT, 'posts')).filter((n) => n.endsWith('.md')).sort()) {
    const { data, content } = matter(fs.readFileSync(path.join(ROOT, 'posts', f), 'utf8'))
    if (isDraft(data)) posts.push({ file: `posts/${f}`, slug: f.replace(/\.md$/, ''), title: String(data.title), date: String(data.date), content })
  }
  distinct = new Map()
  for (const p of posts) for (const r of apo.findApocryphaRefs(idx.citableText(p.content))) if (!distinct.has(r.text)) distinct.set(r.text, r)
})

const one = (text) => {
  const refs = apo.findApocryphaRefs(text)
  assert.equal(refs.length, 1, `${text} -> ${JSON.stringify(refs.map((r) => r.text))}`)
  return refs[0]
}
const gw = (search) => `https://www.biblegateway.com/passage/?search=${search}&version=NRSVUE`

describe('APOCRYPHA table', () => {
  test('is frozen and matches the pinned 17-row table (names, order, chapters, short)', () => {
    assert.ok(Object.isFrozen(apo.APOCRYPHA))
    assert.deepEqual(apo.APOCRYPHA.map((b) => [b.name, b.chapters, b.short]), TABLE)
  })

  test('entries are frozen, gateway equals name, short is an abbreviation, aliases pinned', () => {
    for (const b of apo.APOCRYPHA) {
      assert.ok(Object.isFrozen(b), b.name)
      assert.equal(b.gateway, b.name)
      assert.ok(b.abbrevs.includes(b.short), b.name)
    }
    const aliases = Object.fromEntries(apo.APOCRYPHA.map((b) => [b.name, [...b.aliases]]))
    assert.deepEqual(aliases['Sirach'], ['Ecclesiasticus', 'Ben Sira'])
    assert.deepEqual(aliases['Wisdom of Solomon'], ['Wisdom'])
    assert.deepEqual(aliases['Greek Esther'], ['Additions to Esther'])
    assert.deepEqual(aliases['Prayer of Azariah'], ['Song of the Three Jews'])
    assert.deepEqual(aliases['Letter of Jeremiah'], ['Epistle of Jeremiah'])
    assert.deepEqual(aliases['Tobit'], [])
  })

  test('abbrevs include N Macc plus N Mac for 1-4 Maccabees', () => {
    for (const [n, name] of [['1', '1 Maccabees'], ['2', '2 Maccabees'], ['3', '3 Maccabees'], ['4', '4 Maccabees']]) {
      const b = apo.APOCRYPHA.find((x) => x.name === name)
      assert.ok(b.abbrevs.includes(`${n} Macc`), name)
      assert.ok(b.abbrevs.includes(`${n} Mac`), name)
    }
  })
})

describe('findApocryphaRefs positives', () => {
  test('AC1: verse range with a list is one ref with full shape', () => {
    const r = one('(1 Maccabees 4:52-56,59)')
    assert.deepEqual(r, {
      start: 1,
      end: 23,
      text: '1 Maccabees 4:52-56,59',
      book: '1 Maccabees',
      chapter: 4,
      verse: 52,
      verseEnd: 56,
      verses: '52-56,59',
      url: gw('1%20Maccabees%204%3A52-56%2C59'),
      source: 'apocrypha',
    })
  })

  test('every short abbreviation resolves to its book with chapter:verse', () => {
    for (const [name, , short] of TABLE) {
      const r = one(`See ${short} 1:1 now`)
      assert.equal(r.book, name, short)
      assert.equal(r.text, `${short} 1:1`)
      assert.equal(r.chapter, 1)
      assert.equal(r.verse, 1)
    }
  })

  test('N Mac, Roman numerals, dot after abbreviation, no-space numeral', () => {
    assert.equal(one('2 Macc 10:5-7').book, '2 Maccabees')
    assert.equal(one('3 Mac 1:1').book, '3 Maccabees')
    assert.equal(one('II Maccabees 10:5').book, '2 Maccabees')
    assert.equal(one('IV Maccabees 1:1').book, '4 Maccabees')
    assert.equal(one('III Macc 2:1').book, '3 Maccabees')
    assert.equal(one('II Maccabees 10:5').url, gw('2%20Maccabees%2010%3A5'))
    const dot = one('see 1 Macc. 4:59 here')
    assert.equal(dot.text, '1 Macc. 4:59')
    assert.equal(dot.book, '1 Maccabees')
    assert.equal(dot.url, gw('1%20Maccabees%204%3A59'))
    assert.equal(one('1Macc 4:59').book, '1 Maccabees')
  })

  test('aliases', () => {
    assert.equal(one('Ecclesiasticus 24:8').book, 'Sirach')
    assert.equal(one('Ben Sira 3:1').book, 'Sirach')
    assert.equal(one('Wisdom 7:1').book, 'Wisdom of Solomon')
    assert.equal(one('Additions to Esther 1:1').book, 'Greek Esther')
    assert.equal(one('Epistle of Jeremiah 1:5').book, 'Letter of Jeremiah')
    assert.equal(one('Song of the Three Jews 1:3').book, 'Prayer of Azariah')
    assert.equal(one('Sir 24:8').url, gw('Sirach%2024%3A8'))
  })

  test('chapter-only: numbered and multi-word names, with chapter range', () => {
    const a = one('1 Maccabees 4')
    assert.equal(a.chapter, 4)
    assert.equal(a.verse, undefined)
    assert.equal(a.verses, undefined)
    assert.equal(a.url, gw('1%20Maccabees%204'))
    const w = one('Wisdom of Solomon 7')
    assert.equal(w.book, 'Wisdom of Solomon')
    assert.equal(w.chapter, 7)
    assert.equal(w.url, gw('Wisdom%20of%20Solomon%207'))
    const range = one('Read 1 Maccabees 4-6 today')
    assert.equal(range.text, '1 Maccabees 4-6')
    assert.equal(range.chapter, 4)
    assert.equal(range.chapterEnd, 6)
    assert.equal(range.url, gw('1%20Maccabees%204'))
  })

  test('one-chapter books: a bare number is a verse in chapter 1', () => {
    const sus = one('Sus 45')
    assert.deepEqual([sus.book, sus.chapter, sus.verse, sus.verses, sus.url], ['Susanna', 1, 45, '45', gw('Susanna%201%3A45')])
    const man = one('Prayer of Manasseh 12')
    assert.deepEqual([man.book, man.chapter, man.verse, man.url], ['Prayer of Manasseh', 1, 12, gw('Prayer%20of%20Manasseh%201%3A12')])
    const rng = one('Prayer of Manasseh 12-15')
    assert.deepEqual([rng.chapter, rng.verse, rng.verseEnd, rng.verses], [1, 12, 15, '12-15'])
    const bel = one('Bel 1:3')
    assert.deepEqual([bel.book, bel.chapter, bel.verse], ['Bel and the Dragon', 1, 3])
    assert.equal(one('Susanna 1:45').book, 'Susanna')
  })

  test('verse lists and ranges', () => {
    const r = one('1 Maccabees 4:52-56,59')
    assert.equal(r.verses, '52-56,59')
    assert.equal(r.verseEnd, 56)
    const list = one('Sir 24:8, 10, 12.')
    assert.equal(list.verses, '8,10,12')
    assert.equal(list.text, 'Sir 24:8, 10, 12')
    const en = one('1 Macc. 4:45–46')
    assert.deepEqual([en.verse, en.verseEnd, en.verses], [45, 46, '45-46'])
    assert.equal(one('Sir 24:8-3 x').verses, '8')
  })

  test('multiple refs come out ordered, non-overlapping', () => {
    const refs = apo.findApocryphaRefs('Sir 1:1 and Tob 2:3; also 2 Maccabees 7')
    assert.deepEqual(refs.map((r) => r.text), ['Sir 1:1', 'Tob 2:3', '2 Maccabees 7'])
    for (let i = 1; i < refs.length; i++) assert.ok(refs[i].start >= refs[i - 1].end)
  })

  test('non-string input gives []', () => {
    for (const bad of [undefined, null, 5, {}, []]) assert.deepEqual(apo.findApocryphaRefs(bad), [])
    assert.deepEqual(apo.findApocryphaRefs(''), [])
  })
})

describe('findApocryphaRefs negatives (default-deny)', () => {
  const none = [
    'Baruch Hashem!',
    'the wisdom 3 times',
    'Judith 4 says',
    'Susanna 45',
    '1 Maccabees 17:1',
    'Baruch 6:1',
    '1 Maccabees 4:0',
    'Judith 0:1',
    'Wisdom 7',
    'Sir 24',
    'Tobit 3',
    'Sirach 24',
    'Baruch 3',
    'Tob 2',
    '1 Maccabees',
    '5 Maccabees 1:1',
  ]
  for (const text of none) {
    test(`no ref in "${text}"`, () => assert.deepEqual(apo.findApocryphaRefs(text), []))
  }
  test('a trailing colon-digit or letter run is not a ref boundary', () => {
    assert.deepEqual(apo.findApocryphaRefs('Sir 24x'), [])
    assert.equal(apo.findApocryphaRefs('Sir 24:8x').length, 0)
  })
})

describe('apocryphaUrl', () => {
  test('exact strings with encoding and NRSVUE', () => {
    assert.equal(apo.apocryphaUrl('1 Maccabees', 4, '52-56,59'), 'https://www.biblegateway.com/passage/?search=1%20Maccabees%204%3A52-56%2C59&version=NRSVUE')
    assert.equal(apo.apocryphaUrl('Sirach', 24, 8), gw('Sirach%2024%3A8'))
    assert.equal(apo.apocryphaUrl('Sirach', 24, 8, 10), gw('Sirach%2024%3A8-10'))
    assert.equal(apo.apocryphaUrl('Sirach', 24, 8, 8), gw('Sirach%2024%3A8'))
  })
  test('chapter-only form and invalid verse spec fall back to the chapter', () => {
    assert.equal(apo.apocryphaUrl('1 Maccabees', 4), gw('1%20Maccabees%204'))
    assert.equal(apo.apocryphaUrl('Wisdom of Solomon', 7), gw('Wisdom%20of%20Solomon%207'))
    assert.equal(apo.apocryphaUrl('Sirach', 24, 'abc'), gw('Sirach%2024'))
  })
  test('unknown book gives null', () => {
    assert.equal(apo.apocryphaUrl('Genesis', 1), null)
    assert.equal(apo.apocryphaUrl('Maccabees', 1), null)
    assert.equal(apo.apocryphaUrl(undefined, 1), null)
  })
})

describe('findPassageRefs (merged finder)', () => {
  test('AC5: ordering and source tags', () => {
    const refs = scripture.findPassageRefs('See John 10:22 and 1 Macc 4:59.')
    assert.deepEqual(refs.map((r) => [r.text, r.source]), [['John 10:22', 'bible'], ['1 Macc 4:59', 'apocrypha']])
    const reversed = scripture.findPassageRefs('1 Macc 4:59 then John 10:22')
    assert.deepEqual(reversed.map((r) => r.source), ['apocrypha', 'bible'])
    assert.ok(reversed[0].start < reversed[1].start)
  })

  test('overlap: the longer span wins (Ep Jer 1:5 beats canonical Jer 1:5)', () => {
    const refs = scripture.findPassageRefs('Ep Jer 1:5')
    assert.deepEqual(refs.map((r) => [r.text, r.source, r.book]), [['Ep Jer 1:5', 'apocrypha', 'Letter of Jeremiah']])
    assert.ok(scripture.findScriptureRefs('Ep Jer 1:5').some((r) => r.text === 'Jer 1:5'), 'canonical finder alone does see Jer 1:5')
    const plain = scripture.findPassageRefs('Jer 1:5')
    assert.deepEqual(plain.map((r) => [r.text, r.source]), [['Jer 1:5', 'bible']])
  })

  test('non-string gives [] and canonical refs are copies carrying source', () => {
    for (const bad of [undefined, null, 5, {}]) assert.deepEqual(scripture.findPassageRefs(bad), [])
    const canon = scripture.findScriptureRefs('John 10:22')
    assert.equal(canon[0].source, undefined)
    assert.equal(scripture.findPassageRefs('John 10:22')[0].source, 'bible')
  })

  test('canonical non-regression over every post: bible subset equals findScriptureRefs plus source', () => {
    assert.ok(posts.length > 0)
    for (const p of posts) {
      const text = idx.citableText(p.content)
      const expected = scripture.findScriptureRefs(text).map((r) => ({ ...r, source: 'bible' }))
      const got = scripture.findPassageRefs(text).filter((r) => r.source === 'bible')
      assert.deepEqual(got, expected, p.file)
    }
  })
})

describe('live posts: Apocrypha refs', () => {
  test('story_of_hanukkah and hanukkah-feast-of-dedication contain Apocrypha refs', () => {
    for (const slug of ['story_of_hanukkah', 'hanukkah-feast-of-dedication']) {
      const p = posts.find((x) => x.slug === slug)
      assert.ok(p, slug)
      assert.ok(apo.findApocryphaRefs(idx.citableText(p.content)).length >= 1, slug)
    }
    assert.ok(distinct.has('1 Maccabees 4:52-56,59'))
    assert.ok(distinct.has('2 Maccabees 10:5-7'))
  })

  test('every distinct ref text begins with a book form and has a Bible Gateway NRSVUE url', () => {
    const forms = apo.APOCRYPHA.flatMap((b) => [b.name, ...b.aliases, ...b.abbrevs]).map((f) => f.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
    const begin = new RegExp(`^(?:${forms.join('|')})\\.? \\d`)
    for (const [text, r] of distinct) {
      assert.match(text, begin)
      assert.ok(r.url.startsWith('https://www.biblegateway.com/passage/?search='), text)
      assert.ok(r.url.endsWith('&version=NRSVUE'), text)
    }
  })
})

// ---- rendering through AnnotatedMarkdown ----
const Link = ({ href, children, className, title }) => React.createElement('a', { href, className, title }, children)
const stubGlossary = { GLOSSARY: [], findGlossaryTerms: () => [] }
function loadAnnotated(glossary = stubGlossary) {
  const code = TS.transpileModule(read('app/components/AnnotatedMarkdown.tsx'), {
    fileName: 'AnnotatedMarkdown.tsx',
    compilerOptions: { module: TS.ModuleKind.CommonJS, target: TS.ScriptTarget.ES2019, jsx: TS.JsxEmit.ReactJSX },
  }).outputText
  const req = (id) => {
    if (id === 'react' || id === 'react/jsx-runtime' || id === 'markdown-to-jsx') return real(id)
    if (id === 'next/link') return { __esModule: true, default: Link }
    if (id.endsWith('lib/scripture/scripture.mjs')) return scripture
    if (id.endsWith('lib/glossary/glossary.mjs')) return glossary
    if (id.endsWith('lib/words/words.mjs')) return wordsMod
    if (id.endsWith('lib/toc/toc.mjs')) return tocMod
    throw new Error(`unexpected import ${id}`)
  }
  const m = { exports: {} }
  new Function('require', 'exports', 'module', code)(req, m.exports, m)
  return m.exports.default
}
let wordsMod
let tocMod
let AnnotatedMarkdown
const renderMd = (md) => renderToStaticMarkup(React.createElement(AnnotatedMarkdown, null, md))
const escAttr = (s) => s.replace(/&/g, '&amp;')
const anchors = (html) => [...html.matchAll(/<a ([^>]*)>(.*?)<\/a>/g)].map((m) => ({ attrs: m[1], text: m[2] }))

describe('AnnotatedMarkdown rendering', () => {
  before(async () => {
    wordsMod = await imp('app/lib/words/words.mjs')
    tocMod = await imp('app/lib/toc/toc.mjs')
    AnnotatedMarkdown = loadAnnotated()
  })

  test('every Apocrypha ref in the posts renders as a Bible Gateway link with the right title and target', () => {
    assert.ok(distinct.size > 5)
    for (const [text, r] of distinct) {
      const html = renderMd(`See ${text}.`)
      const a = anchors(html).find((x) => x.text === text)
      assert.ok(a, `no anchor for ${text}: ${html}`)
      assert.ok(a.attrs.includes(`href="${escAttr(r.url)}"`), `${text}: ${a.attrs}`)
      assert.ok(a.attrs.includes(`title="Read ${text} on Bible Gateway"`), `${text}: ${a.attrs}`)
      assert.ok(a.attrs.includes('target="_blank"'), text)
      assert.ok(a.attrs.includes('rel="noopener noreferrer"'), text)
      assert.ok(!a.attrs.includes('Hebrew Bible Reader'), text)
    }
  })

  test('full post bodies with the real glossary: every Apocrypha ref links with the Bible Gateway title', async () => {
    const Full = loadAnnotated(await imp('app/lib/glossary/glossary.mjs'))
    for (const slug of ['story_of_hanukkah', 'hanukkah-feast-of-dedication']) {
      const body = matter(fs.readFileSync(path.join(ROOT, 'posts', `${slug}.md`), 'utf8')).content
      const html = renderToStaticMarkup(React.createElement(Full, null, body))
      const as = anchors(html)
      const refs = apo.findApocryphaRefs(idx.citableText(body))
      assert.ok(refs.length >= 1, slug)
      for (const r of refs) {
        const a = as.find((x) => x.text === r.text && x.attrs.includes(`title="Read ${r.text} on Bible Gateway"`))
        assert.ok(a, `${slug}: no Bible Gateway anchor for ${r.text}`)
      }
      for (const a of as) if (a.attrs.includes('biblegateway.com')) assert.ok(!a.attrs.includes('Hebrew Bible Reader'), `${slug}: ${a.attrs}`)
    }
  })

  test('a canonical ref beside an Apocrypha ref keeps the Hebrew Bible Reader title', () => {
    const html = renderMd('Compare John 10:22 with 1 Macc 4:59 today.')
    const as = anchors(html)
    assert.equal(as.length, 2)
    assert.ok(as[0].attrs.includes('title="Read John 10:22 in the Hebrew Bible Reader"'), as[0].attrs)
    assert.ok(as[0].attrs.includes('href="https://bible.moedim.dev/'), as[0].attrs)
    assert.ok(as[1].attrs.includes('title="Read 1 Macc 4:59 on Bible Gateway"'), as[1].attrs)
    assert.ok(as[1].attrs.includes(`href="${escAttr(gw('1%20Maccabees%204%3A59'))}"`), as[1].attrs)
  })

  test('text with no Apocrypha ref produces no Bible Gateway link', () => {
    assert.ok(!renderMd('Baruch Hashem, John 10:22.').includes('biblegateway.com'))
  })

  test('refs inside markdown links and code are not re-linked', () => {
    const html = renderMd('[1 Macc 4:59](https://example.test) and `Sir 24:8`')
    assert.ok(!html.includes('biblegateway.com'))
  })
})

// ---- buildApocryphaIndex and /scripture ----
const post = (slug, date, content, title = slug) => ({ slug, title, date, content })

describe('buildApocryphaIndex', () => {
  test('non-array, empty and no-ref input give []', () => {
    for (const bad of [undefined, null, 'x', 5, {}]) assert.deepEqual(idx.buildApocryphaIndex(bad), [])
    assert.deepEqual(idx.buildApocryphaIndex([]), [])
    assert.deepEqual(idx.buildApocryphaIndex([post('a', '2024-01-01', 'John 10:22 only')]), [])
  })

  test('synthetic: books in table order with ids, chapter urls, labels', () => {
    const out = idx.buildApocryphaIndex([post('a', '2024-01-01', 'Sir 24:8, then 1 Maccabees 4:52-56,59. Also 1 Maccabees 4 and John 3:16.', 'A')])
    assert.deepEqual(out.map((b) => b.book), ['Sirach', '1 Maccabees'])
    for (const b of out) assert.equal(typeof b.id, 'string')
    const mac = out.find((b) => b.book === '1 Maccabees')
    assert.equal(mac.id, '1-maccabees')
    assert.deepEqual(mac.chapters.map((c) => c.chapter), [4])
    assert.equal(mac.chapters[0].url, gw('1%20Maccabees%204'))
    assert.deepEqual(mac.chapters[0].posts.map((p) => [p.slug, p.refs]), [['a', ['4', '4:52–56, 59']]])
    assert.equal(out.find((b) => b.book === 'Sirach').chapters[0].url, gw('Sirach%2024'))
  })

  test('live posts: 1 Maccabees 4 lists story_of_hanukkah and hanukkah-feast-of-dedication', () => {
    const out = idx.buildApocryphaIndex(posts)
    const mac = out.find((b) => b.book === '1 Maccabees')
    assert.ok(mac)
    const ch4 = mac.chapters.find((c) => c.chapter === 4)
    assert.ok(ch4)
    const slugs = ch4.posts.map((p) => p.slug)
    assert.ok(slugs.includes('story_of_hanukkah'))
    assert.ok(slugs.includes('hanukkah-feast-of-dedication'))
    assert.equal(ch4.url, gw('1%20Maccabees%204'))
    assert.ok(out.some((b) => b.book === '2 Maccabees'))
    assert.ok(out.every((b) => b.chapters.length > 0 && b.chapters.every((c) => c.posts.length > 0)))
  })
})

describe('/scripture Apocrypha section', () => {
  const PageHero = ({ title, description }) => React.createElement('header', null, React.createElement('h1', null, title), React.createElement('p', null, description))
  let seo
  before(async () => {
    seo = await imp('app/lib/seo/seo.mjs')
  })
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
      if (id.endsWith('lib/scripture/scripture-index.mjs')) return idx
      if (id.endsWith('lib/seo/seo.mjs')) return seo
      throw new Error(`unexpected import ${id}`)
    }
    const m = { exports: {} }
    new Function('require', 'exports', 'module', code)(req, m.exports, m)
    return inRoot(() => renderToStaticMarkup(React.createElement(m.exports.default)))
  }
  const fake = (list) => ({
    getPostMetadata: () => list.map(({ slug, title, date }) => ({ slug, title, date })),
    getPostContent: (slug) => ({ content: list.find((p) => p.slug === slug).content }),
  })

  test('real posts: apocrypha section, nav link, after the last canonical book h2', () => {
    const html = render(svc)
    assert.ok(html.includes('id="apocrypha"'))
    assert.ok(html.includes('href="#apocrypha"'))
    assert.match(html, /<h2 id="apocrypha"[^>]*>Apocrypha<\/h2>/)
    const canonicalH2 = [...html.matchAll(/<h2 id="([^"]+)"/g)].map((m) => ({ id: m[1], at: m.index }))
    const apoAt = canonicalH2.find((h) => h.id === 'apocrypha').at
    const others = canonicalH2.filter((h) => h.id !== 'apocrypha')
    assert.ok(others.length > 0)
    assert.ok(others.every((h) => h.at < apoAt), 'apocrypha h2 must follow every canonical book h2')
    assert.ok(html.includes('id="1-maccabees"'))
    assert.ok(html.includes(escAttr(gw('1%20Maccabees%204'))))
    assert.ok(html.includes('/posts/story_of_hanukkah'))
  })

  test('posts citing only canonical Scripture render no Apocrypha markup', () => {
    const html = render(fake([post('a', '2024-01-01', 'See John 10:22.', 'A')]))
    assert.ok(html.includes('id="john"'))
    assert.ok(!html.includes('apocrypha'))
    assert.ok(!html.includes('Apocrypha'))
    assert.ok(!html.includes('biblegateway.com'))
  })

  test('posts citing only the Apocrypha still render the index with the section and nav entry', () => {
    const html = render(fake([post('a', '2024-01-01', 'Read Sir 24:8.', 'A')]))
    assert.ok(html.includes('id="apocrypha"'))
    assert.ok(html.includes('href="#apocrypha"'))
    assert.ok(!html.includes('No Scripture references yet.'))
  })

  test('no refs at all shows the empty message', () => {
    const html = render(fake([post('a', '2024-01-01', 'nothing here', 'A')]))
    assert.ok(html.includes('No Scripture references yet.'))
    assert.ok(!html.includes('id="apocrypha"'))
  })
})

// ---- apocrypha-refs helper CLI ----
function runHelper(args) {
  const r = spawnSync(process.execPath, [HELPER, ...args], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 })
  return { status: r.status, stdout: r.stdout, stderr: r.stderr }
}
const helperJson = (items) => {
  const r = runHelper([items.join('; '), '--json'])
  return { status: r.status, results: JSON.parse(r.stdout) }
}

describe('apocrypha-refs helper CLI', () => {
  test('helper exists', () => assert.ok(fs.existsSync(HELPER)))

  test('valid reference: exit 0, url and Short label', () => {
    const r = runHelper(['1 Maccabees 4:52-56,59'])
    assert.equal(r.status, 0, r.stderr)
    assert.match(r.stdout, /^Short  1 Macc 4:52–56, 59$/m)
    assert.match(r.stdout, /^Full   1 Maccabees 4:52–56, 59$/m)
    assert.ok(r.stdout.includes(`Link   ${gw('1%20Maccabees%204%3A52-56%2C59')}`))
    const j = helperJson(['Sir 24:8'])
    assert.equal(j.status, 0)
    assert.deepEqual(j.results, [{ input: 'Sir 24:8', book: 'Sirach', full: 'Sirach 24:8', short: 'Sir 24:8', url: gw('Sirach%2024%3A8') }])
  })

  test('chapter-only and one-chapter forms get correct labels', () => {
    const { results } = helperJson(['1 Maccabees 4', 'Sus 45', 'Wisdom of Solomon 7'])
    assert.deepEqual(results.map((r) => r.short), ['1 Macc 4', 'Sus 1:45', 'Wis 7'])
    assert.deepEqual(results.map((r) => r.full), ['1 Maccabees 4', 'Susanna 1:45', 'Wisdom of Solomon 7'])
  })

  test('Judith 4: exit 1 with an error item', () => {
    const j = helperJson(['Judith 4'])
    assert.equal(j.status, 1)
    assert.equal(j.results.length, 1)
    assert.equal(j.results[0].input, 'Judith 4')
    assert.match(j.results[0].error, /Unknown or unparseable/)
    assert.equal(j.results[0].url, undefined)
    const text = runHelper(['Judith 4'])
    assert.equal(text.status, 1)
    assert.match(text.stdout, /^ERROR /m)
  })

  test('full-match rule: trailing or leading words are errors, exit 1', () => {
    for (const bad of ['Sir 24:8 foo', 'see Sir 24:8']) {
      const j = helperJson([bad])
      assert.equal(j.status, 1, bad)
      assert.equal(j.results.length, 1, bad)
      assert.ok(j.results[0].error, bad)
      assert.equal(j.results[0].url, undefined, bad)
    }
    const mixed = helperJson(['Sir 24:8', 'Sir 24:8 foo'])
    assert.equal(mixed.status, 1)
    assert.ok(!mixed.results[0].error)
    assert.ok(mixed.results[1].error)
  })

  test('no arguments: exit 2 with usage on stderr', () => {
    const r = runHelper([])
    assert.equal(r.status, 2)
    assert.match(r.stderr, /Usage/)
    assert.equal(r.stdout, '')
    assert.equal(runHelper(['   ']).status, 2)
    assert.equal(runHelper(['--help']).status, 2)
  })

  test('empty reference list (only separators): exit 2 with usage', () => {
    for (const arg of [';', ' ; ; ']) {
      const r = runHelper([arg])
      assert.equal(r.status, 2, JSON.stringify(arg))
      assert.match(r.stderr, /Usage/)
      assert.equal(r.stdout, '')
    }
  })

  test('unknown option: exit 2 with Unknown option on stderr', () => {
    const r = runHelper(['Sir 24:8', '--bogus'])
    assert.equal(r.status, 2)
    assert.match(r.stderr, /Unknown option "--bogus"/)
    assert.match(r.stderr, /Usage/)
    assert.equal(r.stdout, '')
  })

  test('unquoted words are space-joined; ";" separates items inside one argument', () => {
    const one = runHelper(['Sir', '24:8', '--json'])
    assert.equal(one.status, 0, one.stderr)
    const items = JSON.parse(one.stdout)
    assert.equal(items.length, 1)
    assert.equal(items[0].url, gw('Sirach%2024%3A8'))
    const two = runHelper(['Sir 24:8; Tob 2:1', '--json'])
    assert.equal(two.status, 0, two.stderr)
    assert.equal(JSON.parse(two.stdout).length, 2)
  })

  test('helper url equals findApocryphaRefs url for every distinct post ref', () => {
    const refs = [...distinct.values()]
    assert.ok(refs.length > 5)
    let checked = 0
    for (let i = 0; i < refs.length; i += BATCH) {
      const slice = refs.slice(i, i + BATCH)
      const { status, results } = helperJson(slice.map((r) => r.text))
      assert.equal(status, 0)
      assert.equal(results.length, slice.length)
      slice.forEach((r, k) => {
        assert.equal(results[k].error, undefined, r.text)
        assert.equal(results[k].url, r.url, r.text)
        assert.equal(results[k].book, r.book, r.text)
        checked++
      })
    }
    assert.equal(checked, refs.length)
  })
})
