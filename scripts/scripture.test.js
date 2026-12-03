'use strict'
// Tests for the Scripture reference finder (app/lib/scripture/scripture.mjs): book table, URLs, matching rules and a sweep of the real posts.
// Read-only for the repo; no network. SCRIPTURE_TEST_ROOT points at an alternate repo copy (used for mutation checks).
// Run: node --test scripts/scripture.test.js
const { test, describe, before } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const { pathToFileURL } = require('node:url')

const ROOT = process.env.SCRIPTURE_TEST_ROOT ? path.resolve(process.env.SCRIPTURE_TEST_ROOT) : path.resolve(__dirname, '..')

let BOOKS
let scriptureUrl
let findScriptureRefs
let findPassageRefs
let apocryphaUrl
before(async () => {
  const mod = await import(pathToFileURL(path.join(ROOT, 'app/lib/scripture/scripture.mjs')).href)
  ;({ BOOKS, scriptureUrl, findScriptureRefs, findPassageRefs } = mod)
  ;({ apocryphaUrl } = await import(pathToFileURL(path.join(ROOT, 'app/lib/scripture/apocrypha.mjs')).href))
})

const texts = (s) => findScriptureRefs(s).map((r) => r.text)
const APP = 'https://bible.moedim.dev'

describe('BOOKS', () => {
  test('has the 66 books in canonical order, frozen', () => {
    assert.equal(BOOKS.length, 66)
    assert.ok(Object.isFrozen(BOOKS))
    assert.equal(BOOKS[0].name, 'Genesis')
    assert.equal(BOOKS[38].name, 'Malachi')
    assert.equal(BOOKS[39].name, 'Matthew')
    assert.equal(BOOKS[65].name, 'Revelation')
    assert.equal(new Set(BOOKS.map((b) => b.name)).size, 66)
  })
  test('chapter counts for a sample', () => {
    const ch = Object.fromEntries(BOOKS.map((b) => [b.name, b.chapters]))
    assert.equal(ch.Genesis, 50)
    assert.equal(ch.Psalms, 150)
    assert.equal(ch.Isaiah, 66)
    assert.equal(ch.Obadiah, 1)
    assert.equal(ch['3 John'], 1)
    assert.equal(ch.Revelation, 22)
    assert.equal(ch['1 Corinthians'], 16)
  })
  test('entries are frozen with aliases and abbrevs', () => {
    for (const b of BOOKS) {
      assert.ok(Object.isFrozen(b), b.name)
      assert.ok(Array.isArray(b.aliases) && Array.isArray(b.abbrevs), b.name)
      assert.ok(Number.isInteger(b.chapters) && b.chapters >= 1, b.name)
    }
    assert.deepEqual([...BOOKS.find((b) => b.name === 'Song of Songs').aliases], ['Song of Solomon'])
  })
})

describe('scriptureUrl', () => {
  test('builds path-form URLs: chapter, verse, verse range, verse list spec', () => {
    assert.equal(scriptureUrl('Leviticus', 23, 5), `${APP}/Leviticus/23/5`)
    assert.equal(scriptureUrl('1 Corinthians', 5, 7, 8), `${APP}/1-Corinthians/5/7-8`)
    assert.equal(scriptureUrl('Romans', 8, '28,31-39'), `${APP}/Romans/8/28,31-39`)
    assert.equal(scriptureUrl('Romans', 8, 'x'), `${APP}/Romans/8`)
    assert.equal(scriptureUrl('Acts', 15), `${APP}/Acts/15`)
    assert.equal(scriptureUrl('Song of Songs', 2, 4), `${APP}/Song-of-Solomon/2/4`)
  })
  test('scriptureUrl does not throw on a non-string book name', () => {
    assert.ok(String(scriptureUrl(undefined, 1)).startsWith('https://bible.moedim.dev/'))
  })
  test('verseEnd without verse is ignored', () => {
    assert.equal(scriptureUrl('Acts', 15, undefined, 9), `${APP}/Acts/15`)
  })
})

describe('findScriptureRefs positives', () => {
  test('full names with verse, and chapter-only full names', () => {
    const r = findScriptureRefs('See Leviticus 23:5 and Acts 15 today.')
    assert.deepEqual(r.map((x) => [x.text, x.book, x.chapter, x.verse]), [
      ['Leviticus 23:5', 'Leviticus', 23, 5],
      ['Acts 15', 'Acts', 15, undefined],
    ])
    assert.equal(r[0].url, `${APP}/Leviticus/23/5`)
    assert.equal(r[1].url, `${APP}/Acts/15`)
  })
  test('abbreviations with and without the dot', () => {
    assert.deepEqual(texts('Lev 23:5, Jer. 31:31, Gen. 1:1'), ['Lev 23:5', 'Jer. 31:31', 'Gen. 1:1'])
  })
  test('numbered books with 1 and I, spaced or not', () => {
    const r = findScriptureRefs('1 Cor 5:7; I Cor 5:7; 1Cor 5:7; II Kings 2:11; 1 John 3:16')
    assert.deepEqual(r.map((x) => x.book), ['1 Corinthians', '1 Corinthians', '1 Corinthians', '2 Kings', '1 John'])
  })
  test('verse ranges with hyphen and en dash', () => {
    const r = findScriptureRefs('1 Cor 5:7–8 and Exodus 12:1-3')
    assert.deepEqual(r.map((x) => [x.verse, x.verseEnd]), [[7, 8], [1, 3]])
    assert.ok(r[0].url.endsWith('/1-Corinthians/5/7-8'))
    assert.ok(r[1].url.endsWith('/Exodus/12/1-3'))
  })
  test('a range whose end is not past the start is dropped from the match', () => {
    assert.deepEqual(texts('Genesis 1:5-3 is odd'), ['Genesis 1:5'])
  })
  test('aliases stand with a chapter only', () => {
    const r = findScriptureRefs('Psalm 23 and Song of Solomon 2')
    assert.deepEqual(r.map((x) => x.book), ['Psalms', 'Song of Songs'])
  })
  test('start/end slice the input exactly', () => {
    const s = 'Intro, Jer. 31:31 outro.'
    const [r] = findScriptureRefs(s)
    assert.equal(s.slice(r.start, r.end), r.text)
    assert.equal(r.text, 'Jer. 31:31')
    assert.equal(r.start, 7)
  })
  test('results are ordered and non-overlapping', () => {
    const r = findScriptureRefs('Gen 1:1 Exodus 3:14-15, Isaiah 53 and Rev 22:21.')
    assert.equal(r.length, 4)
    for (let i = 1; i < r.length; i++) assert.ok(r[i].start >= r[i - 1].end)
  })
  test('longest name wins: 1 John is not John', () => {
    const [r] = findScriptureRefs('1 John 3:16')
    assert.equal(r.book, '1 John')
    assert.equal(r.text, '1 John 3:16')
    assert.equal(findScriptureRefs('John 3:16')[0].book, 'John')
  })
  test('A3: optional space after an abbreviation dot', () => {
    const r = findScriptureRefs('Jn.19:19 and Ex.3:14-15')
    assert.deepEqual(r.map((x) => [x.text, x.book]), [['Jn.19:19', 'John'], ['Ex.3:14-15', 'Exodus']])
  })
  test('A3: Is. needs its dot; Mat works without one', () => {
    assert.deepEqual(texts('Is. 53:5'), ['Is. 53:5'])
    assert.deepEqual(texts('Is 53:5'), [])
    assert.equal(findScriptureRefs('Mat 5:17')[0].book, 'Matthew')
  })
  test('A3: a/b/c verse suffix stays in text, not in the URL', () => {
    const [r] = findScriptureRefs('Exodus 3:8b says')
    assert.equal(r.text, 'Exodus 3:8b')
    assert.equal(r.verse, 8)
    assert.equal(r.url, `${APP}/Exodus/3/8`)
  })
  test('A3: a space after the colon is allowed', () => {
    const [r] = findScriptureRefs('Genesis 30: 2')
    assert.equal(r.text, 'Genesis 30: 2')
    assert.equal(r.verse, 2)
    assert.equal(r.url, `${APP}/Genesis/30/2`)
  })
  test('A3: full-name chapter ranges link to their first chapter', () => {
    const [r] = findScriptureRefs('Genesis 15-17 is long')
    assert.equal(r.text, 'Genesis 15-17')
    assert.equal(r.chapterEnd, 17)
    assert.equal(r.url, `${APP}/Genesis/15`)
  })
  test('A3: invalid chapter ranges fall back to the chapter', () => {
    assert.deepEqual(texts('Genesis 17-15'), ['Genesis 17'])
    assert.deepEqual(texts('Genesis 49-51'), ['Genesis 49'])
    assert.equal(findScriptureRefs('Genesis 49-51')[0].chapterEnd, undefined)
    assert.deepEqual(texts('Gen 15-17'), [])
  })
  test('A3: no bare-book fallback for numbered books', () => {
    assert.deepEqual(findScriptureRefs('3 John 2'), [])
    assert.deepEqual(findScriptureRefs('2 John 7'), [])
    assert.equal(findScriptureRefs('1 John 3:16')[0].book, '1 John')
    assert.equal(findScriptureRefs('3 John 1:4')[0].book, '3 John')
  })
})

describe('findScriptureRefs negatives', () => {
  test('abbreviation without a verse', () => {
    assert.deepEqual(findScriptureRefs('Lev 23'), [])
    assert.deepEqual(findScriptureRefs('Jer. 31'), [])
    assert.deepEqual(findScriptureRefs('1 Cor 5'), [])
  })
  test('chapter out of range or zero', () => {
    assert.deepEqual(findScriptureRefs('Genesis 51'), [])
    assert.deepEqual(findScriptureRefs('Jude 2'), [])
    assert.deepEqual(findScriptureRefs('Acts 29'), [])
    assert.deepEqual(findScriptureRefs('Genesis 0'), [])
  })
  test('chapter exactly at the book limit matches', () => {
    assert.deepEqual(texts('Genesis 50 and Jude 1 and Psalm 150'), ['Genesis 50', 'Jude 1', 'Psalm 150'])
  })
  test('lowercase names', () => {
    assert.deepEqual(findScriptureRefs('mark 2 and genesis 1:1 and lev 23:5'), [])
  })
  test('inside a word', () => {
    assert.deepEqual(findScriptureRefs('Bacts 15 and Xgenesis 1:1 and Reruth 2'), [])
  })
  test('followed by a letter or digit', () => {
    assert.deepEqual(findScriptureRefs('Genesis 1a'), [])
    assert.deepEqual(findScriptureRefs('Acts 15x'), [])
    assert.deepEqual(findScriptureRefs('Genesis 1:1d'), [])
  })
  test('a trailing colon is not part of the reference', () => {
    assert.deepEqual(texts('Acts 15:'), ['Acts 15'])
  })
  test('prose that is not a reference', () => {
    assert.deepEqual(findScriptureRefs("Job's 3 sons, the Mark of 2 men"), [])
  })
  test('empty string yields no refs', () => {
    assert.deepEqual(findScriptureRefs(''), [])
  })
  test('non-string input returns [] and never throws', () => {
    for (const v of [null, undefined, 42, {}, [], ['Gen 1:1'], true]) assert.deepEqual(findScriptureRefs(v), [])
  })
})

describe('findScriptureRefs over the real posts', () => {
  test('finds at least 20 references and none with a chapter beyond the book', () => {
    const dir = path.join(ROOT, 'posts')
    const files = fs.readdirSync(dir).filter((f) => f.endsWith('.md'))
    assert.ok(files.length > 0)
    const chapters = new Map(BOOKS.map((b) => [b.name, b.chapters]))
    let total = 0
    for (const f of files) {
      const body = fs.readFileSync(path.join(dir, f), 'utf8')
      for (const r of findScriptureRefs(body)) {
        total++
        assert.ok(chapters.has(r.book), `${f}: unknown book ${r.book}`)
        assert.ok(r.chapter >= 1 && r.chapter <= chapters.get(r.book), `${f}: ${r.text} chapter out of range`)
        if (r.chapterEnd !== undefined) assert.ok(r.chapterEnd <= chapters.get(r.book), `${f}: ${r.text}`)
        assert.equal(body.slice(r.start, r.end), r.text, `${f}: slice mismatch`)
      }
    }
    assert.ok(total >= 20, `expected >= 20 matches, got ${total}`)
  })
})

describe('bible.moedim.dev links', () => {
  const APP_SLUGS = [
    'Genesis', 'Exodus', 'Leviticus', 'Numbers', 'Deuteronomy', 'Joshua', 'Judges', '1-Samuel', '2-Samuel',
    '1-Kings', '2-Kings', 'Isaiah', 'Jeremiah', 'Ezekiel', 'Hosea', 'Joel', 'Amos', 'Obadiah', 'Jonah', 'Micah',
    'Nahum', 'Habakkuk', 'Zephaniah', 'Haggai', 'Zechariah', 'Malachi', 'Psalms', 'Proverbs', 'Job',
    'Song-of-Solomon', 'Ruth', 'Lamentations', 'Ecclesiastes', 'Esther', 'Daniel', 'Ezra', 'Nehemiah',
    '1-Chronicles', '2-Chronicles', 'Matthew', 'Mark', 'Luke', 'John', 'Acts', 'Romans', '1-Corinthians',
    '2-Corinthians', 'Galatians', 'Ephesians', 'Philippians', 'Colossians', '1-Thessalonians', '2-Thessalonians',
    '1-Timothy', '2-Timothy', 'Titus', 'Philemon', 'Hebrews', 'James', '1-Peter', '2-Peter', '1-John', '2-John',
    '3-John', 'Jude', 'Revelation',
  ]
  const urls = (s) => findScriptureRefs(s).map((r) => r.url)

  test('the 66 BOOKS map exactly onto the 66 app slugs', () => {
    assert.equal(APP_SLUGS.length, 66)
    assert.equal(new Set(APP_SLUGS).size, 66)
    const slugs = BOOKS.map((b) => new URL(scriptureUrl(b.name, 1)).pathname.split('/')[1])
    assert.equal(new Set(slugs).size, 66)
    assert.deepEqual([...new Set(slugs)].sort(), [...APP_SLUGS].sort())
  })
  test('every URL is on bible.moedim.dev with no query string', () => {
    for (const b of BOOKS) {
      for (const u of [scriptureUrl(b.name, 1), scriptureUrl(b.name, 2, 3), scriptureUrl(b.name, 2, 3, 5)]) {
        assert.ok(u.startsWith('https://bible.moedim.dev/'), u)
        assert.equal(new URL(u).search, '', u)
        assert.ok(!u.includes('?'), u) // a bare trailing "?" leaves URL.search empty
      }
    }
  })
  test('anchors: verse, verse range, chapter-only, verseEnd without verse', () => {
    assert.equal(scriptureUrl('John', 3, 16), `${APP}/John/3/16`)
    assert.equal(scriptureUrl('John', 3, 16, 18), `${APP}/John/3/16-18`)
    assert.equal(scriptureUrl('John', 3), `${APP}/John/3`)
    assert.equal(scriptureUrl('John', 3, undefined, 18), `${APP}/John/3`)
    assert.deepEqual(urls('John 3:16-18'), [`${APP}/John/3/16-18`])
    assert.deepEqual(urls('John 3'), [`${APP}/John/3`])
  })
  test('finder resolves aliases and abbreviations to app URLs', () => {
    assert.deepEqual(urls('Song of Songs 2:4'), [`${APP}/Song-of-Solomon/2/4`])
    assert.deepEqual(urls('Song of Solomon 2:4'), [`${APP}/Song-of-Solomon/2/4`])
    assert.deepEqual(urls('Ps 23:1'), [`${APP}/Psalms/23/1`])
    assert.deepEqual(urls('1 Cor 5:7–8'), [`${APP}/1-Corinthians/5/7-8`])
    assert.deepEqual(urls('Gen 1:1'), [`${APP}/Genesis/1/1`])
    assert.deepEqual(urls('Genesis 15-17'), [`${APP}/Genesis/15`])
    assert.deepEqual(urls('Jn.19:19'), [`${APP}/John/19/19`])
  })
  test('same-chapter verse lists are captured into text, verses and url', () => {
    const r = findScriptureRefs('Rom 8:28, 31-39; 12:1')
    assert.equal(r[0].text, 'Rom 8:28, 31-39')
    assert.equal(r[0].verses, '28,31-39')
    assert.ok(r[0].url.endsWith('/Romans/8/28,31-39'))
    assert.deepEqual(findScriptureRefs('Exodus 12:1, 2 Kings 3:4').map((x) => x.text), ['Exodus 12:1', '2 Kings 3:4'])
    assert.deepEqual(findScriptureRefs('John 3:16, 17 and').map((x) => x.text), ['John 3:16'])
    assert.equal(findScriptureRefs('Leviticus 23:34,39:')[0].verses, '34,39')
    assert.equal(findScriptureRefs('Ps 23:1a')[0].verses, '1')
    assert.equal(findScriptureRefs('1 Cor 5:7–8')[0].verses, '7-8')
    assert.equal('verses' in findScriptureRefs('Genesis 15-17')[0], false)
    assert.deepEqual(texts('Rom 8:28, 28'), ['Rom 8:28'])
    assert.deepEqual(texts('Rom 8:28, 27'), ['Rom 8:28'])
    assert.deepEqual(texts('John 3:16-18, 18'), ['John 3:16-18'])
    assert.deepEqual(texts('Rom 8:28, 31-31, 35'), ['Rom 8:28'])
    assert.deepEqual(texts('Rom 8:28, 30-29'), ['Rom 8:28'])
    assert.deepEqual(texts('Gen 1:1, 2:3'), ['Gen 1:1'])
    assert.equal(findScriptureRefs('Ps 23:1a, 3b-4c.')[0].verses, '1,3-4')
    assert.deepEqual(texts('Rom 8:28,\u00a031-39'), ['Rom 8:28,\u00a031-39'])
  })
  test('non-references still produce no links', () => {
    assert.deepEqual(findScriptureRefs('Section 2 Xyz'), [])
  })
  test('slug overrides apply to own keys only (no Object.prototype members)', () => {
    assert.equal(scriptureUrl('constructor', 1), `${APP}/constructor/1`)
    assert.equal(scriptureUrl('toString', 2, 3), `${APP}/toString/2/3`)
    assert.equal(scriptureUrl('__proto__', 1), `${APP}/__proto__/1`)
    assert.equal(scriptureUrl('Song of Songs', 1), `${APP}/Song-of-Solomon/1`)
  })
})

describe('URL builder hardening (B3, B4)', () => {
  test('scriptureUrl: non-positive-integer numeric verses give the chapter URL', () => {
    for (const v of [NaN, 0, -1, 1.5]) assert.ok(scriptureUrl('John', 3, v).endsWith('/John/3'), String(v))
    assert.ok(scriptureUrl('John', 3, 16, 16.5).endsWith('/John/3/16'))
    assert.ok(scriptureUrl('John', 3, 16, 18).endsWith('/John/3/16-18'))
  })
  test('scriptureUrl: only strictly ascending verse specs are used', () => {
    for (const v of ['5-3', '0', '3,2', '1-4,4', '3-3']) assert.ok(scriptureUrl('Romans', 8, v).endsWith('/Romans/8'), v)
    assert.ok(scriptureUrl('Romans', 8, '28,31-39').endsWith('/Romans/8/28,31-39'))
  })
  test('apocryphaUrl: same rules, falling back to the chapter URL', () => {
    const chapter = apocryphaUrl('Sirach', 24)
    for (const v of [NaN, 0, -1, 1.5, '5-3', '0', '3,2', '1-4,4']) assert.equal(apocryphaUrl('Sirach', 24, v), chapter, String(v))
    assert.equal(apocryphaUrl('Sirach', 24, 8, 8.5), apocryphaUrl('Sirach', 24, 8))
    assert.notEqual(apocryphaUrl('Sirach', 24, '8,10-12'), chapter)
    assert.notEqual(apocryphaUrl('Sirach', 24, 8, 10), chapter)
  })
})

describe('findPassageRefs invariant (B13)', () => {
  const check = (label, text) => {
    const refs = findPassageRefs(text)
    for (let i = 1; i < refs.length; i++) {
      assert.ok(refs[i].start >= refs[i - 1].start, `${label}: unsorted at ${i}`)
      assert.ok(refs[i].start >= refs[i - 1].end, `${label}: overlap at ${i}`)
    }
  }
  test('output is sorted and non-overlapping for crafted strings', () => {
    for (const s of ['Ep Jer 1:3', 'Greek Esther 3:1', 'Sir 24:8 and John 1:14']) check(s, s)
    // Both refs must survive in order: without the sort the earlier Sir ref is dropped as an "overlap" of John.
    assert.deepEqual(findPassageRefs('Sir 24:8 and John 1:14').map((r) => r.text), ['Sir 24:8', 'John 1:14'])
  })
  test('output is sorted and non-overlapping for every post body', () => {
    const matter = require('gray-matter')
    const dir = path.join(ROOT, 'posts')
    for (const f of fs.readdirSync(dir).filter((n) => n.endsWith('.md'))) {
      check(f, matter(fs.readFileSync(path.join(dir, f), 'utf8')).content)
    }
  })
})
