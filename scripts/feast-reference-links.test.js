'use strict'
// Tests for feastReferenceLinks (app/lib/feasts/reference-links.mjs), the UpcomingFeasts reference line rendered from
// its output, and the /feasts wiring. Read-only for the repo; no network.
// Run: node --test scripts/feast-reference-links.test.js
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
const { renderToStaticMarkup } = real('react-dom/server')
const imp = (rel) => import(pathToFileURL(path.join(ROOT, rel)).href)

let cal
let scripture
let feastReferenceLinks
before(async () => {
  cal = await imp('app/lib/feasts/calendar.mjs')
  scripture = await imp('app/lib/scripture/scripture.mjs')
  ;({ feastReferenceLinks } = await imp('app/lib/feasts/reference-links.mjs'))
})

const Link = ({ href, children, className }) => React.createElement('a', { href, className }, children)
// Transpile UpcomingFeasts.tsx; the require stub THROWS on scripture.mjs (and anything unexpected), proving the
// client component never needs the lookbehind-bearing scripture module.
function loadUpcomingFeasts() {
  const code = TS.transpileModule(read('app/components/feasts/UpcomingFeasts.tsx'), {
    fileName: 'UpcomingFeasts.tsx',
    compilerOptions: { module: TS.ModuleKind.CommonJS, target: TS.ScriptTarget.ES2019, jsx: TS.JsxEmit.ReactJSX },
  }).outputText
  const req = (id) => {
    if (id === 'react' || id === 'react/jsx-runtime') return real(id)
    if (id === 'next/link') return { __esModule: true, default: Link }
    if (id.endsWith('lib/feasts/calendar.mjs')) return cal
    throw new Error(`unexpected import ${id}`)
  }
  const m = { exports: {} }
  new Function('require', 'exports', 'module', code)(req, m.exports, m)
  return m.exports
}
const esc = (t) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#x27;')

describe('feastReferenceLinks', () => {
  test('every feast id has an entry whose text joins back to feast.reference', () => {
    const out = feastReferenceLinks(cal.FEASTS)
    assert.ok(cal.FEASTS.length > 0)
    assert.deepEqual(Object.keys(out).sort(), cal.FEASTS.map((f) => f.id).sort())
    for (const feast of cal.FEASTS) {
      assert.equal(out[feast.id].map((s) => s.text).join(''), feast.reference, feast.id)
    }
  })

  test('link segments have https url and exact title; plain segments have only text', () => {
    const out = feastReferenceLinks(cal.FEASTS)
    let links = 0
    for (const segments of Object.values(out)) {
      for (const seg of segments) {
        if ('url' in seg) {
          links++
          assert.match(seg.url, /^https:\/\//)
          const bg = seg.url.startsWith('https://www.biblegateway.com')
          assert.equal(seg.title, bg ? `Read ${seg.text} on Bible Gateway` : `Read ${seg.text} in the Hebrew Bible Reader`)
          assert.deepEqual(Object.keys(seg).sort(), ['text', 'title', 'url'])
        } else {
          assert.deepEqual(Object.keys(seg), ['text'])
          assert.ok(seg.text.length > 0)
        }
      }
    }
    assert.ok(links > 0, 'at least one link produced')
  })

  test('result is JSON-serialisable (survives the server-to-client boundary)', () => {
    const out = feastReferenceLinks(cal.FEASTS)
    assert.deepEqual(JSON.parse(JSON.stringify(out)), out)
  })

  test('Leviticus 23 reference links to the Hebrew Bible Reader', () => {
    const out = feastReferenceLinks([{ id: 'x', reference: 'Leviticus 23:5' }])
    assert.deepEqual(out.x, [
      { text: 'Leviticus 23:5', url: 'https://bible.moedim.dev/Leviticus/23/5', title: 'Read Leviticus 23:5 in the Hebrew Bible Reader' },
    ])
    const links = feastReferenceLinks(cal.FEASTS)
    const all = Object.values(links).flat()
    assert.ok(all.some((s) => s.url && s.url.startsWith('https://bible.moedim.dev/Leviticus/23/')))
  })

  test('Apocrypha reference links to Bible Gateway with the Bible Gateway title', () => {
    const ref = scripture.findPassageRefs('1 Macc 4:52-59')[0]
    assert.equal(ref.source, 'apocrypha')
    const out = feastReferenceLinks([{ id: 'h', reference: '1 Macc 4:52-59' }])
    assert.equal(out.h.length, 1)
    assert.equal(out.h[0].url, ref.url)
    assert.match(out.h[0].url, /^https:\/\/www\.biblegateway\.com\//)
    assert.equal(out.h[0].title, `Read ${ref.text} on Bible Gateway`)
  })

  test('keeps surrounding plain text around a link', () => {
    const out = feastReferenceLinks([{ id: 'm', reference: 'See Leviticus 23:5 today' }])
    assert.equal(out.m.length, 3)
    assert.deepEqual(out.m[0], { text: 'See ' })
    assert.equal(out.m[1].text, 'Leviticus 23:5')
    assert.deepEqual(out.m[2], { text: ' today' })
  })

  test('non-array input returns an empty object', () => {
    for (const bad of [null, undefined, 'x', 5, {}, { id: 'a' }]) assert.deepEqual(feastReferenceLinks(bad), {})
  })

  test('non-string reference gives an empty segment list', () => {
    const out = feastReferenceLinks([{ id: 'a' }, { id: 'b', reference: 7 }, { id: 'c', reference: null }])
    assert.deepEqual(out, { a: [], b: [], c: [] })
  })

  test('reference with no passage gives one plain segment', () => {
    assert.deepEqual(feastReferenceLinks([{ id: 'p', reference: 'Tradition only' }]), { p: [{ text: 'Tradition only' }] })
  })

  test('malformed array elements get no entry and do not throw', () => {
    const out = feastReferenceLinks([null, undefined, 5, {}, { id: 3 }, { id: 'ok', reference: 'plain' }])
    assert.deepEqual(out, { ok: [{ text: 'plain' }] })
  })
})

describe('UpcomingFeasts rendered reference line', () => {
  const initial = () => cal.upcomingFeasts(new Date(Date.UTC(2026, 0, 1)), 12)
  const refLine = (reference) => {
    const parts = []
    let pos = 0
    for (const ref of scripture.findPassageRefs(reference)) {
      if (ref.start > pos) parts.push(esc(reference.slice(pos, ref.start)))
      const title = ref.source === 'apocrypha' ? `Read ${ref.text} on Bible Gateway` : `Read ${ref.text} in the Hebrew Bible Reader`
      parts.push(`<a href="${esc(ref.url)}" target="_blank" rel="noopener noreferrer" title="${esc(title)}" class="text-accent underline underline-offset-2 hover:text-ink">${esc(ref.text)}</a>`)
      pos = ref.end
    }
    if (pos < reference.length) parts.push(esc(reference.slice(pos)))
    return `<p class="text-sm font-medium text-ink-muted">${parts.join('')}</p>`
  }

  test('with references, every feast line matches the pre-change findPassageRefs rendering', () => {
    const mod = loadUpcomingFeasts()
    const items = initial()
    assert.ok(items.length > 0)
    const html = renderToStaticMarkup(React.createElement(mod.default, { initial: items, posts: {}, references: feastReferenceLinks(cal.FEASTS) }))
    for (const item of items) {
      const feast = cal.FEASTS.find((f) => f.id === item.id)
      assert.ok(html.includes(refLine(feast.reference)), `reference line for ${item.id}`)
    }
    assert.match(html, /href="https:\/\/bible\.moedim\.dev\/Leviticus\/23\//)
  })

  test('without references, shows plain reference text and no Hebrew Bible Reader anchor', () => {
    const mod = loadUpcomingFeasts()
    const items = initial()
    const html = renderToStaticMarkup(React.createElement(mod.default, { initial: items, posts: {} }))
    assert.ok(!html.includes('bible.moedim.dev'))
    for (const item of items) {
      const feast = cal.FEASTS.find((f) => f.id === item.id)
      assert.ok(html.includes(`<p class="text-sm font-medium text-ink-muted">${esc(feast.reference)}</p>`), item.id)
    }
  })
})

describe('/feasts wiring', () => {
  test('page builds references at build time and passes them down', () => {
    const page = read('app/feasts/page.tsx')
    assert.ok(page.includes('feastReferenceLinks(FEASTS)'))
    assert.ok(page.includes('references={references}'))
  })

  test('UpcomingFeasts has no scripture.mjs import and only type-imports reference-links', () => {
    const src = read('app/components/feasts/UpcomingFeasts.tsx')
    assert.ok(!/scripture\.mjs/.test(src))
    const lines = src.split('\n').filter((l) => /reference-links/.test(l) && /^\s*import\b/.test(l))
    assert.ok(lines.length > 0)
    for (const l of lines) assert.match(l, /^\s*import type\b/)
  })
})
