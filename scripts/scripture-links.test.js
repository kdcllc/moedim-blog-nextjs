'use strict'
// Guard: every canonical Scripture link generated from posts/*.md and FEASTS[].reference matches the vendored
// bible-refs helper (.claude/skills/bible-refs/bibleref.mjs), plus the /scripture index verse-list labels.
// Read-only; no network (the helper is a local script). SCRIPTURE_LINKS_TEST_ROOT points at a repo copy (mutation checks).
// Run: node --test scripts/scripture-links.test.js
const { test, describe, before } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const { pathToFileURL } = require('node:url')
const { execFileSync } = require('node:child_process')

const REAL_ROOT = path.resolve(__dirname, '..')
const ROOT = process.env.SCRIPTURE_LINKS_TEST_ROOT ? path.resolve(process.env.SCRIPTURE_LINKS_TEST_ROOT) : REAL_ROOT
const HELPER = path.join(ROOT, '.claude/skills/bible-refs/bibleref.mjs')
const matter = require(path.join(REAL_ROOT, 'node_modules', 'gray-matter'))
const imp = (rel) => import(pathToFileURL(path.join(ROOT, rel)).href)
const BATCH = 40

const input = (r) => `${r.book} ${r.chapter}` + (r.verses ? `:${r.verses}` : '')

function runBatch(batch) {
  let out
  try {
    out = execFileSync(process.execPath, [HELPER, batch.join('; '), '--json'], { maxBuffer: 64 * 1024 * 1024 }).toString()
  } catch (err) {
    // The helper exits 1 when any item errors but still prints the JSON.
    if (err.stdout === undefined || err.stdout === null || err.stdout.length === 0) throw err
    out = err.stdout.toString()
  }
  try {
    const j = JSON.parse(out)
    return Array.isArray(j) ? j : (j.results ?? [j])
  } catch (e) {
    throw new Error(`bible-refs output not parseable for batch "${batch[0]}" .. "${batch[batch.length - 1]}" (${Buffer.byteLength(out)} bytes): ${e.message}`)
  }
}

let checked = [] // { file, text, url, input, helper }
let setupError = null

before(async () => {
  try {
    if (!fs.existsSync(HELPER)) {
      throw new Error('vendored bible-refs skill is required: .claude/skills/bible-refs/bibleref.mjs is missing')
    }
    const scripture = await imp('app/lib/scripture/scripture.mjs')
    const idx = await imp('app/lib/scripture/scripture-index.mjs')
    const cal = await imp('app/lib/feasts/calendar.mjs')
    const items = []
    const dir = path.join(ROOT, 'posts')
    for (const f of fs.readdirSync(dir).filter((n) => n.endsWith('.md')).sort()) {
      const body = matter(fs.readFileSync(path.join(dir, f), 'utf8')).content
      for (const r of scripture.findScriptureRefs(idx.citableText(body))) items.push({ file: `posts/${f}`, r })
    }
    for (const fe of cal.FEASTS) {
      for (const r of scripture.findScriptureRefs(fe.reference)) items.push({ file: `FEASTS[${fe.id}].reference`, r })
    }
    for (let i = 0; i < items.length; i += BATCH) {
      const slice = items.slice(i, i + BATCH)
      const res = runBatch(slice.map((x) => input(x.r)))
      if (res.length !== slice.length) {
        throw new Error(`bible-refs returned ${res.length} results for ${slice.length} inputs (batch "${input(slice[0].r)}" .. "${input(slice[slice.length - 1].r)}")`)
      }
      slice.forEach((x, k) => checked.push({ file: x.file, text: x.r.text, url: x.r.url, input: input(x.r), helper: res[k] }))
    }
  } catch (e) {
    setupError = e
  }
})

describe('canonical Scripture links vs bible-refs helper', () => {
  test('vendored bibleref.mjs exists and refs were collected', () => {
    if (setupError) throw setupError
    assert.ok(fs.existsSync(HELPER), 'vendored bible-refs skill is required (.claude/skills/bible-refs/bibleref.mjs)')
  })

  test('at least 400 refs are checked', () => {
    if (setupError) throw setupError
    assert.ok(checked.length >= 400, `only ${checked.length} refs checked`)
  })

  test('bible-refs reports no error for any generated reference', () => {
    if (setupError) throw setupError
    const bad = checked.filter((c) => c.helper.error).map((c) => `${c.file}: ${c.text} — bible-refs: ${c.helper.error}`)
    assert.deepEqual(bad, [])
  })

  test('every ref url equals the helper English link', () => {
    if (setupError) throw setupError
    const bad = checked
      .filter((c) => !c.helper.error && c.helper.links?.en !== c.url)
      .map((c) => `${c.file}: ${c.text} — url ${c.url} !== bible-refs ${c.helper.links?.en}`)
    assert.deepEqual(bad, [])
  })

  test('no generated url contains a # anchor', () => {
    if (setupError) throw setupError
    assert.deepEqual(checked.filter((c) => c.url.includes('#')).map((c) => `${c.file}: ${c.text} — ${c.url}`), [])
  })
})

describe('/scripture index list labels', () => {
  test('verse lists keep the comma list with an en-dash range', async () => {
    const index = await imp('app/lib/scripture/scripture-index.mjs') // independent of the helper setup
    const out = index.buildScriptureIndex([
      { slug: 'a', title: 'A', date: '2024-01-01', content: 'Rom 8:28, 31-39; Leviticus 23:34,39' },
    ])
    const refsOf = (book, chapter) => out.find((b) => b.book === book).chapters.find((c) => c.chapter === chapter).posts[0].refs
    assert.deepEqual(refsOf('Romans', 8), ['8:28, 31–39'])
    assert.deepEqual(refsOf('Leviticus', 23), ['23:34, 39'])
  })
})
