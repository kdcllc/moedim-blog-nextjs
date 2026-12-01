'use strict'
// Tests for the word study data module (app/lib/words/words.mjs): Strong's number finding, curated entries, the lexicon
// URL and the word index built from posts. Read-only for the repo; no network.
// READER_POLISH_TEST_ROOT points at an alternate repo copy (used for mutation checks).
// Run: node --test scripts/words.test.js
const { test, describe, before } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const { pathToFileURL } = require('node:url')

const REAL_ROOT = path.resolve(__dirname, '..')
const ROOT = process.env.READER_POLISH_TEST_ROOT ? path.resolve(process.env.READER_POLISH_TEST_ROOT) : REAL_ROOT
const matter = require(path.join(REAL_ROOT, 'node_modules', 'gray-matter'))

let W
before(async () => {
  W = await import(pathToFileURL(path.join(ROOT, 'app/lib/words/words.mjs')).href)
})

const HEBREW = /[֐-׿]/
const GREEK = /[Ͱ-Ͽἀ-῿]/
const realPosts = () => {
  const dir = path.join(ROOT, 'posts')
  return fs
    .readdirSync(dir)
    .filter((f) => f.endsWith('.md'))
    .sort()
    .map((f) => {
      const { data, content } = matter(fs.readFileSync(path.join(dir, f), 'utf8'))
      return { slug: f.replace(/\.md$/, ''), title: String(data.title), date: data.date ? String(data.date) : undefined, content }
    })
}
const strongsOf = (text) => W.findStrongsRefs(text).map((r) => r.strongs)

describe('findStrongsRefs', () => {
  test('finds H and G numbers in text order with exact offsets', () => {
    const text = 'See H430 and then G1456.'
    const refs = W.findStrongsRefs(text)
    assert.deepEqual(refs, [
      { start: 4, end: 8, strongs: 'H430' },
      { start: 18, end: 23, strongs: 'G1456' },
    ])
    for (const r of refs) assert.equal(text.slice(r.start, r.end), r.strongs)
  })
  test('matches next to punctuation, brackets, quotes and line ends', () => {
    assert.deepEqual(strongsOf('(H430), "G11"; [H1]. H2\nG3'), ['H430', 'G11', 'H1', 'H2', 'G3'])
  })
  test('requires a whole word: letters or digits on either side reject the match', () => {
    assert.deepEqual(strongsOf('aH430 H430a 1H430 H4301x'), [])
    assert.deepEqual(strongsOf('ÉH430 H430é'), [])
    assert.deepEqual(strongsOf('H123456'), [])
  })
  test('case matters: lowercase h or g is not a reference', () => {
    assert.deepEqual(strongsOf('h430 g11 h1'), [])
  })
  test('drops leading zeros from strongs but keeps them in the span', () => {
    const text = 'x H0430 y'
    const [ref] = W.findStrongsRefs(text)
    assert.equal(ref.strongs, 'H430')
    assert.equal(text.slice(ref.start, ref.end), 'H0430')
    assert.deepEqual(strongsOf('G00011 H08674'), ['G11', 'H8674'])
  })
  test('zero is out of range, including with zeros', () => {
    assert.deepEqual(strongsOf('H0 G0 H00 G000 H00000'), [])
  })
  test('Hebrew range is 1-8674 and Greek range is 1-5624', () => {
    assert.deepEqual(strongsOf('H1 H8674 G1 G5624'), ['H1', 'H8674', 'G1', 'G5624'])
    assert.deepEqual(strongsOf('H8675 H9999 H99999 G5625 G9999 G99999'), [])
  })
  test('an out-of-range number does not hide an in-range one after it', () => {
    assert.deepEqual(strongsOf('H9999 H430 G6000 G11'), ['H430', 'G11'])
  })
  test('the same number twice yields two refs', () => {
    assert.deepEqual(strongsOf('H430 and H430'), ['H430', 'H430'])
  })
  test('empty string and non-strings give an empty list', () => {
    assert.deepEqual(W.findStrongsRefs(''), [])
    for (const bad of [undefined, null, 5, {}, ['H430']]) assert.deepEqual(W.findStrongsRefs(bad), [])
  })
  test('is repeatable (no shared regex state between calls)', () => {
    assert.deepEqual(strongsOf('H430'), ['H430'])
    assert.deepEqual(strongsOf('H430'), ['H430'])
  })
})

describe('wordId and lexiconUrl', () => {
  test('wordId lower-cases the number', () => {
    assert.equal(W.wordId('H6944'), 'h6944')
    assert.equal(W.wordId('G1456'), 'g1456')
    assert.equal(W.wordId('h1'), 'h1')
  })
  test('Hebrew numbers link to the Blue Letter Bible WLC lexicon', () => {
    assert.equal(W.lexiconUrl('H6944'), 'https://www.blueletterbible.org/lexicon/h6944/kjv/wlc/0-1/')
  })
  test('Greek numbers link to the Blue Letter Bible TR lexicon', () => {
    assert.equal(W.lexiconUrl('G1456'), 'https://www.blueletterbible.org/lexicon/g1456/kjv/tr/0-1/')
  })
  test('lower-case input gives the same URL as upper-case', () => {
    assert.equal(W.lexiconUrl('h6944'), W.lexiconUrl('H6944'))
    assert.equal(W.lexiconUrl('g1456'), W.lexiconUrl('G1456'))
  })
  test('an empty string does not throw and gets no Hebrew text', () => {
    assert.equal(W.lexiconUrl(''), 'https://www.blueletterbible.org/lexicon//kjv/tr/0-1/')
  })
})

describe('WORDS curated data', () => {
  test('is frozen, with frozen entries', () => {
    assert.ok(Object.isFrozen(W.WORDS))
    assert.ok(W.WORDS.length > 0)
    for (const e of W.WORDS) assert.ok(Object.isFrozen(e), e.strongs)
  })
  test('is sorted Hebrew first then Greek, each by ascending number', () => {
    const key = (e) => [e.strongs[0] === 'H' ? 0 : 1, Number(e.strongs.slice(1))]
    const keys = W.WORDS.map(key)
    const sorted = [...keys].sort((a, b) => a[0] - b[0] || a[1] - b[1])
    assert.deepEqual(keys, sorted)
    assert.equal(new Set(W.WORDS.map((e) => e.strongs)).size, W.WORDS.length, 'no duplicate numbers')
    assert.equal(W.WORDS[0].lang, 'hebrew')
    assert.equal(W.WORDS[W.WORDS.length - 1].lang, 'greek')
  })
  test('every entry is complete, in range and in its own script', () => {
    for (const e of W.WORDS) {
      assert.deepEqual(strongsOf(e.strongs), [e.strongs], `${e.strongs} is a valid Strong's number`)
      assert.equal(e.id, e.strongs.toLowerCase())
      assert.equal(e.lang, e.strongs[0] === 'H' ? 'hebrew' : 'greek')
      assert.ok(e.lemma.length > 0 && e.translit.length > 0 && e.gloss.length > 0, e.strongs)
      assert.ok(e.gloss.length <= 80, `${e.strongs} gloss is at most 80 characters`)
      assert.match(e.lemma, e.lang === 'hebrew' ? HEBREW : GREEK, e.strongs)
      assert.doesNotMatch(e.lemma, /[A-Za-z0-9]/, `${e.strongs} lemma has no markup or digits`)
    }
  })
  test('only H2429 carries a note, and it names the standard number', () => {
    const noted = W.WORDS.filter((e) => e.note !== undefined)
    assert.deepEqual(noted.map((e) => e.strongs), ['H2429'])
    assert.match(noted[0].note, /H2429/)
    assert.match(noted[0].note, /H2449/)
  })
  test('every curated number is cited by at least one real post', () => {
    const cited = new Set(realPosts().flatMap((p) => strongsOf(p.content)))
    const missing = W.WORDS.filter((e) => !cited.has(e.strongs)).map((e) => e.strongs)
    assert.deepEqual(missing, [], `curated numbers no post cites: ${missing.join(', ')}`)
  })
})

describe('getWord', () => {
  test('returns the curated entry', () => {
    const e = W.getWord('H430')
    assert.equal(e.lemma, 'אֱלֹהִים')
    assert.equal(e.id, 'h430')
    assert.equal(W.getWord('G1456').lang, 'greek')
  })
  test('returns undefined for uncurated numbers and other input', () => {
    assert.equal(W.getWord('H1'), undefined)
    assert.equal(W.getWord('h430'), undefined, 'lookup is by the upper-case number')
    assert.equal(W.getWord(''), undefined)
  })
})

describe('buildWordIndex (synthetic posts)', () => {
  const post = (slug, content, extra = {}) => ({ slug, title: `Title ${slug}`, content, ...extra })

  test('empty input gives an empty index', () => {
    assert.deepEqual(W.buildWordIndex([]), [])
    assert.deepEqual(W.buildWordIndex([post('a', 'no numbers here')]), [])
  })
  test('a curated number copies lemma, translit and gloss from the curated entry', () => {
    const [e] = W.buildWordIndex([post('a', 'H6944 קֹדֶשׁ here')])
    const w = W.getWord('H6944')
    assert.deepEqual(e, {
      strongs: 'H6944', id: 'h6944', lang: 'hebrew',
      lemma: w.lemma, translit: w.translit, gloss: w.gloss, curated: true,
      posts: [{ slug: 'a', title: 'Title a' }],
    })
  })
  test('an uncurated number has the lemma scraped from the text after it and no translit or gloss', () => {
    const [h, g] = W.buildWordIndex([post('a', 'H1 אָב is father and G9 λόγος is word')])
    assert.deepEqual(h, { strongs: 'H1', id: 'h1', lang: 'hebrew', curated: false, lemma: 'אָב', posts: [{ slug: 'a', title: 'Title a' }] })
    assert.equal(g.strongs, 'G9')
    assert.equal(g.lemma, 'λόγος')
    assert.equal(g.curated, false)
    assert.ok(!('translit' in g) && !('gloss' in g))
  })
  test('lemma fallback skips up to 3 spaces, quotes or opening brackets, and no more', () => {
    const lemma = (text) => W.buildWordIndex([post('a', text)])[0].lemma
    assert.equal(lemma('H1 "אָב"'), 'אָב')
    assert.equal(lemma('H1 (אָב)'), 'אָב')
    assert.equal(lemma('H1 “אָב'), 'אָב')
    assert.equal(lemma('H1    אָב'), undefined, 'four skippable characters is too far')
    assert.equal(lemma('H1 is אָב'), undefined, 'a Latin word in between stops the search')
    assert.equal(lemma('H1'), undefined, 'end of text')
    assert.equal(lemma('H1 א ב'), 'א', 'stops at the end of the first run')
  })
  test('an uncurated number with no lemma nearby has no lemma key', () => {
    const [e] = W.buildWordIndex([post('a', 'H1 stands alone')])
    assert.ok(!('lemma' in e))
  })
  test('the first lemma found wins; a later post cannot replace it', () => {
    const [e] = W.buildWordIndex([post('a', 'H1 no lemma'), post('b', 'H1 אָב'), post('c', 'H1 בֵּן')])
    assert.equal(e.lemma, 'אָב')
    assert.deepEqual(e.posts.map((p) => p.slug), ['a', 'b', 'c'])
  })
  test('dedupes a post that cites a number more than once', () => {
    const [e] = W.buildWordIndex([post('a', 'H1 and H1 again'), post('b', 'H1')])
    assert.deepEqual(e.posts.map((p) => p.slug), ['a', 'b'])
  })
  test('post refs carry the date only when the post has one', () => {
    const [e] = W.buildWordIndex([post('a', 'H1', { date: '2020-01-02' }), post('b', 'H1')])
    assert.deepEqual(e.posts, [
      { slug: 'a', title: 'Title a', date: '2020-01-02' },
      { slug: 'b', title: 'Title b' },
    ])
  })
  test('orders Hebrew before Greek and each by number, whatever the text order', () => {
    const idx = W.buildWordIndex([post('a', 'G1456 G11 H430 H9 H2'), post('b', 'H1000')])
    assert.deepEqual(idx.map((e) => e.strongs), ['H2', 'H9', 'H430', 'H1000', 'G11', 'G1456'])
    assert.deepEqual(idx.map((e) => e.id), ['h2', 'h9', 'h430', 'h1000', 'g11', 'g1456'])
  })
  test('does not mutate its input', () => {
    const posts = [post('a', 'H1 אָב G11 H430', { date: '2020-01-02' }), post('b', 'H1')]
    const copy = structuredClone(posts)
    W.buildWordIndex(posts)
    assert.deepEqual(posts, copy)
  })
  test('a post with missing or non-string content is skipped without error', () => {
    const idx = W.buildWordIndex([{ slug: 'x', title: 'X' }, { slug: 'y', title: 'Y', content: 7 }, post('a', 'H1')])
    assert.deepEqual(idx.map((e) => e.strongs), ['H1'])
  })
  test('note is copied only from the curated entry that has one', () => {
    const [e2429, e430] = W.buildWordIndex([post('a', 'H430 H2429')]).sort((a, b) => b.strongs.length - a.strongs.length)
    assert.equal(e2429.strongs, 'H2429')
    assert.equal(e2429.note, W.getWord('H2429').note)
    assert.ok(!('note' in e430))
    const [u] = W.buildWordIndex([post('a', 'H2430')])
    assert.ok(!('note' in u))
  })
  test('out-of-range numbers never reach the index', () => {
    assert.deepEqual(W.buildWordIndex([post('a', 'H9999 G9999 H0')]), [])
  })
})

describe('buildWordIndex (real posts)', () => {
  let posts
  let index
  before(() => {
    posts = realPosts()
    index = W.buildWordIndex(posts)
  })
  test('has an entry for every number cited by any post, curated or not', () => {
    const cited = [...new Set(posts.flatMap((p) => strongsOf(p.content)))]
    assert.deepEqual(new Set(index.map((e) => e.strongs)), new Set(cited))
    assert.equal(index.length, cited.length)
  })
  test('entries are unique, ordered and each cites at least one real post', () => {
    assert.equal(new Set(index.map((e) => e.id)).size, index.length)
    const rank = (e) => [e.lang === 'hebrew' ? 0 : 1, Number(e.strongs.slice(1))]
    const keys = index.map(rank)
    assert.deepEqual(keys, [...keys].sort((a, b) => a[0] - b[0] || a[1] - b[1]))
    const slugs = new Set(posts.map((p) => p.slug))
    for (const e of index) {
      assert.ok(e.posts.length > 0, e.strongs)
      for (const p of e.posts) assert.ok(slugs.has(p.slug), `${e.strongs} cites unknown post ${p.slug}`)
    }
  })
  test('every curated entry is flagged curated and every other entry is not (a new uncurated citation never fails)', () => {
    for (const e of index) {
      const word = W.getWord(e.strongs)
      assert.equal(e.curated, word !== undefined, e.strongs)
      if (word) assert.equal(e.gloss, word.gloss)
      else assert.ok(!('gloss' in e) && !('translit' in e), e.strongs)
    }
    assert.equal(index.filter((e) => e.curated).length, W.WORDS.length)
  })
  test('the H2429 index entry carries the curated note', () => {
    const e = index.find((x) => x.strongs === 'H2429')
    assert.ok(e, 'H2429 is cited by a post')
    assert.equal(e.note, W.getWord('H2429').note)
    assert.deepEqual(index.filter((x) => x.note !== undefined).map((x) => x.strongs), ['H2429'])
  })
})
