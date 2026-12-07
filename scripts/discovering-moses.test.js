'use strict'
// Style contract for the "Discovering Moses" series (15 posts) and its index post (posts/monroe-mens-bible-study.md).
// Encodes rules R1-R7, R9 (mechanical part) and R10 of _memory/work/goals/discovering-moses-series-polish/style-spec.md.
// Every failure names the file (and line) so a content worker can act on it. Read-only for the repo; no network.
// READER_POLISH_TEST_ROOT points at an alternate repo copy (used for mutation checks).
// Run: node --test scripts/discovering-moses.test.js
const { test, describe, before } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const { pathToFileURL } = require('node:url')

const REAL_ROOT = path.resolve(__dirname, '..')
const ROOT = process.env.READER_POLISH_TEST_ROOT ? path.resolve(process.env.READER_POLISH_TEST_ROOT) : REAL_ROOT
const matter = require(path.join(REAL_ROOT, 'node_modules', 'gray-matter'))
const postsDir = path.join(ROOT, 'posts')

const TITLE_PREFIX = 'Discovering Moses: '
const TAG = "bible study, men's bible study, moses, messianic judaism, discovering moses"
const SERIES = 'Discovering Moses'
const AUTHOR = 'Moedim.dev'
const KEYS = ['author', 'coverImage', 'date', 'description', 'series', 'tag', 'title']
const BLESSINGS = ['*Shalom.*', '*Baruch HaShem.*', '*Shabbat Shalom.*']
const INDEX_FILE = 'monroe-mens-bible-study.md'
const NEW_SLUG = 'discovering-moses-second-excuse-moses'

// style-spec.md table (slug, date, title) + frozen R1 coverImage values read from HEAD at authoring time.
const SERIES_POSTS = [
  ['discovering-moses-session-1', '2016/1/19', "Discovering Moses: G-d's Leadership Manual", '/images/joshua_tree_national_park_split_rock.jpg'],
  ['discovering-moses-session-2', '2016/2/2', "Discovering Moses: Sh'mot: Names, Exodus and Stephen's Defense", '/images/joshua_tree_national_park_rocks.jpg'],
  ['discovering-moses-session-3', '2016/2/16', 'Discovering Moses: As the Time of the Promise Drew Near', '/images/jerusalem-1.jpg'],
  ['discovering-moses-session-4', '2016/3/1', 'Discovering Moses: These Are the Names of the Sons of Israel', '/images/joshua_tree_park_tree.jpg'],
  ['discovering-moses-session-5', '2016/3/15', 'Discovering Moses: A New King Who Did Not Know Joseph', '/images/middle-east_nasa-egypt.jpg'],
  ['discovering-moses-session-6', '2016/4/3', 'Discovering Moses: The Midwives Who Feared G-d', '/images/discovering-moses-slavery.jpg'],
  ['discovering-moses-rescue-of-the-deliverer', '2016/4/12', 'Discovering Moses: Rescue of the Deliverer', '/images/reeds_and_nile_river.jpg'],
  ['discovering-moses-fail-attempt-rescue-children-israel', '2016/5/9', 'Discovering Moses: Preparation of Moses through the Failure', '/images/moses-nile-river.jpg'],
  ['discovering-moses-from-wealth-to-wastland', '2016/5/17', 'Discovering Moses: From Wealth to Wasteland', '/images/moses-in-sinai-camels.jpg'],
  ['discovering-moses-burning-bush', '2016/6/3', 'Discovering Moses: Burning Bush', '/images/burning-bush-lessons.jpg'],
  ['discovering-moses-first-excuse-of-moses', '2016/6/20', 'Discovering Moses: First Excuse of Moses', '/images/first-excuse-of-moses.jpg'],
  [NEW_SLUG, '2016/7/6', 'Discovering Moses: Second Excuse of Moses', '/images/moses_bush.jpg'],
  ['discovering-moses-third-excuse-moses', '2016/7/20', 'Discovering Moses: Third Excuse of Moses', '/images/third_excuse_of_moses.jpg'],
  ['discovering-moses-fourth-excuse-moses', '2016/8/26', 'Discovering Moses: Fourth Excuse of Moses', '/images/4th-excuse-of-moses.jpg'],
  ['discovering-moses-fifth-excuse-moses', '2016/9/2', 'Discovering Moses: Fifth Excuse of Moses', '/images/moses-fifth-excuse.jpg'],
].map(([slug, date, title, coverImage], i) => ({ n: i + 1, slug, date, title, coverImage, file: `${slug}.md` }))
const BY_SLUG = new Map(SERIES_POSTS.map((p) => [p.slug, p]))

// House abbreviations allowed inside parentheses (style-spec R7).
const HOUSE_ABBREVS = [
  'Gen.', 'Ex.', 'Lev.', 'Num.', 'Deut.', 'Josh.', 'Judg.', 'Ruth', '1 Sam.', '2 Sam.', '1 Kgs.', '2 Kgs.', '1 Chr.', '2 Chr.',
  'Ezra', 'Neh.', 'Esth.', 'Job', 'Ps.', 'Prov.', 'Eccl.', 'Song', 'Isa.', 'Jer.', 'Lam.', 'Ezek.', 'Dan.', 'Hos.', 'Joel', 'Amos',
  'Obad.', 'Jonah', 'Mic.', 'Nah.', 'Hab.', 'Zeph.', 'Hag.', 'Zech.', 'Mal.', 'Mt.', 'Mk.', 'Lk.', 'Jn.', 'Acts', 'Rom.', '1 Cor.',
  '2 Cor.', 'Gal.', 'Eph.', 'Phil.', 'Col.', '1 Thess.', '2 Thess.', '1 Tim.', '2 Tim.', 'Titus', 'Philemon', 'Heb.', 'Jas.',
  '1 Pet.', '2 Pet.', '1 Jn.', '2 Jn.', '3 Jn.', 'Jude', 'Rev.',
]
const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
const HOUSE_START = new RegExp(`^(?:${HOUSE_ABBREVS.map(escapeRe).join('|')})\\s+\\d+:\\d+`)

// ---------- helpers ----------

function load(file) {
  const full = path.join(postsDir, file)
  if (!fs.existsSync(full)) return null
  const raw = fs.readFileSync(full, 'utf8')
  const lines = raw.split(/\r?\n/)
  let bodyStart = 0 // index of the first body line
  if (lines[0].trim() === '---') {
    const close = lines.findIndex((l, i) => i > 0 && l.trim() === '---')
    if (close > 0) bodyStart = close + 1
  }
  const parsed = matter(raw)
  return { file, raw, lines, bodyStart, data: parsed.data, body: parsed.content }
}

function need(file) {
  const post = load(file)
  assert.ok(post, `${file}: missing post (expected posts/${file})`)
  return post
}

const blank = (m) => m.replace(/[^\n]/g, ' ')

// R5 quoted-region stripping, position-preserving (same line count and column positions as the input), so line
// numbers stay valid. Removed (replaced by spaces): `>` block-quote lines; inline code; link URLs `](...)`;
// curly quote spans “...”; straight double-quote spans "..." within one line. With dropLinkText the whole
// `[text](url)` link (text too) is removed - used only to locate the first prose "Moses" (R6: not link text).
// With keepBlockquotes the `>` lines are kept (marker blanked) so the parenthetical reference after a block quote can
// be checked (R7); the other strippers still apply. A curly span never crosses a blank line, so a stray “ cannot
// swallow later prose.
function stripQuoted(lines, { dropLinkText = false, keepBlockquotes = false } = {}) {
  let text = lines
    .map((l) => (/^\s{0,3}>/.test(l) ? (keepBlockquotes ? l.replace(/^(\s{0,3})>/, '$1 ') : ' '.repeat(l.length)) : l))
    .join('\n')
  text = text.replace(/`[^`\n]*`/g, blank)
  text = dropLinkText ? text.replace(/!?\[[^\]\n]*\]\([^)\n]*\)/g, blank) : text.replace(/\]\([^)\n]*\)/g, blank)
  text = text.replace(/“(?:(?!\n\s*\n)[^”])*”/g, blank)
  text = text.replace(/"[^"\n]*"/g, blank)
  return text.split('\n')
}

const excerpt = (line, index, len = 0) => {
  const from = Math.max(0, index - 25)
  return `…${line.slice(from, index + len + 25).trim()}…`
}

// All matches of re over an array of lines -> "file:LINE: excerpt" strings. lineOffset maps array index to file line.
function findAll(file, lines, re, lineOffset = 0) {
  const out = []
  lines.forEach((line, i) => {
    const g = new RegExp(re.source, re.flags.includes('g') ? re.flags : re.flags + 'g')
    let m
    while ((m = g.exec(line)) !== null) {
      out.push(`${file}:${i + 1 + lineOffset}: ${excerpt(line, m.index, m[0].length)}`)
      if (m[0].length === 0) g.lastIndex++
    }
  })
  return out
}

function bodyLines(post) {
  return post.lines.slice(post.bodyStart)
}

function sectionAfterLastH2(post) {
  let last = -1
  post.lines.forEach((l, i) => {
    if (i >= post.bodyStart && /^##(?!#)\s/.test(l)) last = i
  })
  return last
}

// ---------- tests ----------

describe('Discovering Moses series style contract', () => {
  let findRefs
  let isDraft
  before(async () => {
    isDraft = (await import(pathToFileURL(path.join(REAL_ROOT, 'app', 'lib', 'posts', 'draft.mjs')).href)).isDraft
    const mod = await import(pathToFileURL(path.join(REAL_ROOT, 'app', 'lib', 'scripture', 'scripture.mjs')).href)
    findRefs = mod.findScriptureRefs
  })

  test('the posts with series "Discovering Moses" are exactly the 15 table slugs', () => {
    const found = fs
      .readdirSync(postsDir)
      .filter((f) => f.endsWith('.md'))
      .filter((f) => {
        const data = matter(fs.readFileSync(path.join(postsDir, f), 'utf8')).data
        return data.series === SERIES && !isDraft(data)
      })
      .map((f) => f.replace(/\.md$/, ''))
      .sort()
    const expected = SERIES_POSTS.map((p) => p.slug).sort()
    const missing = expected.filter((s) => !found.includes(s))
    const extra = found.filter((s) => !expected.includes(s))
    assert.deepEqual({ missing, extra }, { missing: [], extra: [] }, `series "${SERIES}" membership differs from the style-spec table: missing ${missing.join(', ') || '-'}; unexpected ${extra.join(', ') || '-'}`)
  })

  for (const row of SERIES_POSTS) {
    describe(row.file, () => {
      test('R1: frontmatter keys are exactly title, date, description, tag, author, coverImage, series', () => {
        const { data } = need(row.file)
        assert.deepEqual(Object.keys(data).sort(), KEYS, `${row.file}: frontmatter key set differs from ${KEYS.join(', ')}`)
      })
      test('R1: date, tag, author, coverImage, series keep their frozen values', () => {
        const { data } = need(row.file)
        assert.equal(String(data.date), row.date, `${row.file}: date must stay ${row.date}`)
        assert.equal(data.tag, TAG, `${row.file}: tag must stay "${TAG}"`)
        assert.equal(data.author, AUTHOR, `${row.file}: author must stay ${AUTHOR}`)
        assert.equal(data.coverImage, row.coverImage, `${row.file}: coverImage must stay ${row.coverImage}`)
        assert.equal(data.series, SERIES, `${row.file}: series must stay "${SERIES}"`)
      })
      test('R2: title equals the style-spec table value', () => {
        const { data } = need(row.file)
        assert.equal(data.title, row.title, `${row.file}: title must be exactly "${row.title}"`)
      })
      test('R3: description is 50-160 chars, has no "Session", does not start with "Discovering Moses"', () => {
        const { data } = need(row.file)
        const d = data.description
        assert.equal(typeof d, 'string', `${row.file}: description must be a string`)
        assert.ok(d.length >= 50 && d.length <= 160, `${row.file}: description is ${d.length} chars, must be 50-160 ("${d}")`)
        assert.ok(!/session/i.test(d), `${row.file}: description must not contain "Session" ("${d}")`)
        assert.ok(!d.startsWith('Discovering Moses'), `${row.file}: description must not start with "Discovering Moses" ("${d}")`)
      })
      test('R4: no "session <number>" anywhere in the file', () => {
        const post = need(row.file)
        const hits = findAll(row.file, post.lines, /session\s*\d+/i)
        assert.deepEqual(hits, [], `${row.file}: "Session N" numbering must go:\n${hits.join('\n')}`)
      })
      test('R5: the word "God" does not appear outside quoted regions (write G-d)', () => {
        const post = need(row.file)
        const hits = [
          ...findAll(row.file, stripQuoted([String(post.data.title ?? '')]), /\bGod\b/).map((h) => h.replace(/:1:/, ' (title):')),
          ...findAll(row.file, stripQuoted([String(post.data.description ?? '')]), /\bGod\b/).map((h) => h.replace(/:1:/, ' (description):')),
          ...findAll(row.file, stripQuoted(bodyLines(post)), /\bGod\b/, post.bodyStart),
        ]
        assert.deepEqual(hits, [], `${row.file}: write G-d outside quotations:\n${hits.join('\n')}`)
      })
      test('R6: no "Old Testament"/"New Testament" and no "Christ" outside quoted regions', () => {
        const post = need(row.file)
        const un = stripQuoted(bodyLines(post))
        const hits = [
          ...findAll(row.file, un, /\b(?:Old|New) Testament\b/, post.bodyStart),
          ...findAll(row.file, un, /\bChrist\b/, post.bodyStart),
          ...findAll(row.file, stripQuoted([String(post.data.description ?? '')]), /\b(?:(?:Old|New) Testament|Christ)\b/).map((h) => h.replace(/:1:/, ' (description):')),
        ]
        assert.deepEqual(hits, [], `${row.file}: use Tanakh / Messianic Writings and Yeshua, not:\n${hits.join('\n')}`)
      })
      test('R6: outside quotes "Jesus" appears at most once, only as the first mention "Yeshua (Jesus)"', () => {
        const post = need(row.file)
        const un = stripQuoted(bodyLines(post))
        const hits = findAll(row.file, un, /\bJesus\b/, post.bodyStart)
        assert.ok(hits.length <= 1, `${row.file}: "Jesus" outside quotes at most once, found ${hits.length}:\n${hits.join('\n')}`)
        const named = stripQuoted(bodyLines(post), { dropLinkText: true }).join('\n')
        const y = named.search(/\bYeshua\b/)
        if (y >= 0 && hits.length === 0) {
          assert.fail(`${row.file}:${named.slice(0, y).split('\n').length + post.bodyStart}: the first "Yeshua" outside quotes must read "Yeshua (Jesus)"`)
        }
        if (hits.length === 1) {
          const joined = un.join('\n')
          const at = joined.search(/\bJesus\b/)
          assert.ok(/Yeshua \($/.test(joined.slice(0, at)) && joined.slice(at).startsWith('Jesus)'), `${row.file}: the only "Jesus" outside quotes must read "Yeshua (Jesus)":\n${hits[0]}`)
          assert.ok(!/\bYeshua\b/.test(joined.slice(0, at - 'Yeshua ('.length)), `${row.file}: "Yeshua (Jesus)" must be the FIRST mention of Yeshua outside quotes:\n${hits[0]}`)
        }
      })
      test('R6: first prose "Moses" is written "Moses (*Moshe*)"', () => {
        const post = need(row.file)
        const un = stripQuoted(bodyLines(post), { dropLinkText: true })
        for (let i = 0; i < un.length; i++) {
          const line = un[i]
          if (/^\s*#{1,6}\s/.test(line) || /^\s*\|/.test(line)) continue // headings and table rows are not prose
          const m = /\bMoses\b/.exec(line)
          if (!m) continue
          const after = line.slice(m.index + m[0].length)
          assert.ok(after.startsWith(' (*Moshe*)'), `${row.file}:${i + 1 + post.bodyStart}: first prose "Moses" must be followed by " (*Moshe*)": ${excerpt(line, m.index, m[0].length)}`)
          return
        }
      })
      test('R7: parenthesized citations use house abbreviations and are fully recognized scripture references', () => {
        const post = need(row.file)
        const un = stripQuoted(bodyLines(post), { keepBlockquotes: true }) // prose lines AND `>` lines
        const bad = []
        un.forEach((line, i) => {
          for (const g of line.matchAll(/\(([^()\n]*)\)/g)) {
            if (!/\d+:\d+/.test(g[1])) continue
            for (const rawPart of g[1].split(';')) {
              const part = rawPart.trim().replace(/^(?:cf\.|see)\s+/i, '')
              const refs = findRefs(part)
              const where = `${row.file}:${i + 1 + post.bodyStart}`
              if (refs.length === 0) bad.push(`${where}: "${part}" in "${g[0]}" is not a recognized reference`)
              else if (refs[0].start === 0 && !HOUSE_START.test(part)) bad.push(`${where}: "${part}" in "${g[0]}" must start with a house abbreviation (e.g. Ex., Gen., Lev., Jn.)`)
            }
          }
        })
        assert.deepEqual(bad, [], `${row.file}: fix parenthesized citations:\n${bad.join('\n')}`)
      })
      test('R7: no hand-written Markdown link to bible.moedim.dev or biblegateway.com', () => {
        const post = need(row.file)
        const hits = findAll(row.file, post.lines, /\]\([^)\n]*(?:bible\.moedim\.dev|biblegateway\.com)[^)\n]*\)/i)
        assert.deepEqual(hits, [], `${row.file}: the renderer auto-links references; remove these links (keep the plain reference text):\n${hits.join('\n')}`)
      })
      test('R9: no heading uses an escaped number like "1\\."', () => {
        const post = need(row.file)
        const hits = findAll(row.file, post.lines, /^#{1,6}\s*\d+\\\./)
        assert.deepEqual(hits, [], `${row.file}: write "## 1. Heading" (no backslash):\n${hits.join('\n')}`)
      })
      test('R10: ends with a Conclusion H2 section holding a Scripture reference and a question', () => {
        const post = need(row.file)
        const h2 = sectionAfterLastH2(post)
        assert.ok(h2 >= 0, `${row.file}: no H2 heading found; the last H2 must be "## Conclusion"`)
        assert.ok(/^##\s+Conclusion\s*$/.test(post.lines[h2]), `${row.file}:${h2 + 1}: the last H2 must be "## Conclusion", found "${post.lines[h2].trim()}"`)
        const section = post.lines.slice(h2 + 1).filter((l) => !/^Next in this series:/.test(l)).join('\n')
        assert.ok(findRefs(section).length >= 1, `${row.file}:${h2 + 1}: the Conclusion needs at least one recognized Scripture reference (R10a)`)
        assert.ok(/\?["”’)*_]*(?:\s|$)/.test(section), `${row.file}:${h2 + 1}: the Conclusion needs at least one reflective question ending in "?" (R10b)`)
      })
      test('R10: "Next in this series" line is correct (parts 1-14) or absent (part 15)', () => {
        const post = need(row.file)
        const h2 = sectionAfterLastH2(post)
        const start = h2 >= 0 && /^##\s+Conclusion\s*$/.test(post.lines[h2]) ? h2 + 1 : null
        assert.ok(start !== null, `${row.file}: no "## Conclusion" section to hold the "Next in this series" line`)
        const next = SERIES_POSTS[row.n] // row.n is 1-based, so this is the following part
        const found = []
        post.lines.slice(start).forEach((l, i) => {
          if (/^\s*Next in this series/i.test(l)) found.push({ line: start + i + 1, text: l.replace(/\r$/, '') })
        })
        if (!next) {
          assert.deepEqual(found, [], `${row.file}: part 15 must have no "Next in this series" line:\n${found.map((f) => `${row.file}:${f.line}`).join('\n')}`)
          return
        }
        const expected = `Next in this series: [${next.title.slice(TITLE_PREFIX.length)}](/posts/${next.slug})`
        assert.equal(found.length, 1, `${row.file}: the Conclusion needs exactly one "Next in this series" line, found ${found.length}; expected:\n${expected}`)
        assert.equal(found[0].text, expected, `${row.file}:${found[0].line}: the line must read exactly:\n${expected}`)
      })
      test('R10: last non-empty line is an italic Hebrew blessing; no "Until next time" sign-off', () => {
        const post = need(row.file)
        let last = post.lines.length - 1
        while (last >= 0 && post.lines[last].trim() === '') last--
        assert.ok(BLESSINGS.includes(post.lines[last].trim()), `${row.file}:${last + 1}: the last line must be one of ${BLESSINGS.join(' ')}; found "${post.lines[last].trim()}"`)
        const hits = findAll(row.file, post.lines, /until next time/i)
        assert.deepEqual(hits, [], `${row.file}: remove the "Until next time" sign-off:\n${hits.join('\n')}`)
      })
    })
  }

  describe('index post pins (R7)', () => {
    for (const slug of ['discovering-moses-session-2', 'discovering-moses-rescue-of-the-deliverer']) {
      test(`${slug}.md still cites Leviticus 23`, () => {
        const post = need(`${slug}.md`)
        assert.ok(findRefs(post.body).some((r) => r.book === 'Leviticus' && r.chapter === 23), `${slug}.md: must still contain a reference resolving to Leviticus 23 (scripts/scripture-index.test.js)`)
      })
    }
  })

  describe(`${INDEX_FILE} series links`, () => {
    test('every link to a Discovering Moses post uses the table title, has no trailing "/", and is not a "Session N" label', () => {
      const post = need(INDEX_FILE)
      const bad = []
      post.lines.forEach((line, i) => {
        for (const m of line.matchAll(/\[([^\]\n]*)\]\(([^)\s]*)\)/g)) {
          const [, text, href] = m
          const slugMatch = /\/posts\/(discovering-moses-[^/)#?\s]*)/.exec(href)
          if (!slugMatch) continue
          const where = `${INDEX_FILE}:${i + 1}`
          const row = BY_SLUG.get(slugMatch[1])
          if (!row) {
            bad.push(`${where}: link to "${slugMatch[1]}" is not one of the 15 series slugs`)
            continue
          }
          if (href.endsWith('/')) bad.push(`${where}: href "${href}" must not end with "/"`)
          if (/^Session/i.test(text)) bad.push(`${where}: link text "${text}" must not start with "Session"`)
          const want = row.title.slice(TITLE_PREFIX.length)
          if (text !== want) bad.push(`${where}: link text for ${row.slug} must be "${want}", found "${text}"`)
        }
      })
      assert.deepEqual(bad, [], `${INDEX_FILE}: fix the series outline links:\n${bad.join('\n')}`)
    })
    test('every one of the 15 series slugs is linked as /posts/<slug>', () => {
      const post = need(INDEX_FILE)
      const missing = SERIES_POSTS.filter((p) => !post.raw.includes(`](/posts/${p.slug})`)).map((p) => p.slug)
      assert.deepEqual(missing, [], `${INDEX_FILE}: series outline is missing links to: ${missing.join(', ')}`)
    })
  })

  describe(`${NEW_SLUG}.md (new post extras)`, () => {
    test('body is 1,800-3,200 words', () => {
      const post = need(`${NEW_SLUG}.md`)
      const words = post.body.split(/\s+/).filter(Boolean).length
      assert.ok(words >= 1800 && words <= 3200, `${NEW_SLUG}.md: body has ${words} words, must be 1,800-3,200`)
    })
    test('cites Exodus 3 with a verse in 13-22', () => {
      const post = need(`${NEW_SLUG}.md`)
      const ok = findRefs(post.body).some((r) => r.book === 'Exodus' && r.chapter === 3 && r.verse >= 13 && r.verse <= 22)
      assert.ok(ok, `${NEW_SLUG}.md: must contain a reference resolving to Exodus 3:13-22`)
    })
  })
})
