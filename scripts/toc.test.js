'use strict'
// Tests for the heading slug and table-of-contents module (app/lib/toc/toc.mjs). extractHeadings is checked against the
// real markdown-to-jsx render (a differential), not against hand-written grammar expectations. Read-only; no network.
// READER_POLISH_TEST_ROOT points at an alternate repo copy (used for mutation checks).
// Run: node --test scripts/toc.test.js
const { test, describe, before } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const { pathToFileURL } = require('node:url')

const REAL_ROOT = path.resolve(__dirname, '..')
const ROOT = process.env.READER_POLISH_TEST_ROOT ? path.resolve(process.env.READER_POLISH_TEST_ROOT) : REAL_ROOT
const real = (name) => require(path.join(REAL_ROOT, 'node_modules', name))
const matter = real('gray-matter')
const React = real('react')
const Markdown = real('markdown-to-jsx').default
const { renderToStaticMarkup } = real('react-dom/server')
const imp = (rel) => import(pathToFileURL(path.join(ROOT, rel)).href)

let T
let constants
before(async () => {
  T = await imp('app/lib/toc/toc.mjs')
  constants = await imp('app/lib/toc/constants.mjs')
})

const postBodies = () => {
  const dir = path.join(ROOT, 'posts')
  return fs
    .readdirSync(dir)
    .filter((f) => f.endsWith('.md'))
    .sort()
    .map((f) => ({ file: f, content: matter(fs.readFileSync(path.join(dir, f), 'utf8')).content }))
}
const ENTITIES = { '&amp;': '&', '&lt;': '<', '&gt;': '>', '&quot;': '"', '&#x27;': "'" }
// Headings as plain markdown-to-jsx renders them: level and text content, in document order.
const rendered = (md) => {
  const html = renderToStaticMarkup(React.createElement(Markdown, null, md))
  return [...html.matchAll(/<h([1-6])[^>]*>([\s\S]*?)<\/h\1>/g)].map((m) => ({
    depth: Number(m[1]),
    text: m[2].replace(/<[^>]*>/g, '').replace(/&(amp|lt|gt|quot|#x27);/g, (e) => ENTITIES[e]),
  }))
}

describe('TOC_MIN', () => {
  test('is 3, and toc.mjs re-exports the import-free constant', () => {
    assert.equal(constants.TOC_MIN, 3)
    assert.equal(T.TOC_MIN, constants.TOC_MIN)
  })
  test('constants.mjs has no imports, so client components can use it', () => {
    const src = fs.readFileSync(path.join(ROOT, 'app/lib/toc/constants.mjs'), 'utf8')
    assert.doesNotMatch(src, /^\s*import\b|\brequire\(/m)
  })
  test('no "use client" file imports toc.mjs (it pulls in the markdown parser)', () => {
    const offenders = []
    const walk = (d) => {
      for (const ent of fs.readdirSync(d, { withFileTypes: true })) {
        const p = path.join(d, ent.name)
        if (ent.isDirectory()) walk(p)
        else if (/\.(tsx?|jsx?|mjs)$/.test(ent.name)) {
          const src = fs.readFileSync(p, 'utf8')
          if (/^\s*(['"])use client\1/.test(src) && /lib\/toc\/toc\.mjs/.test(src)) offenders.push(path.relative(ROOT, p))
        }
      }
    }
    walk(path.join(ROOT, 'app'))
    assert.deepEqual(offenders, [])
  })
})

describe('headingSlug', () => {
  const cases = [
    ['Hello World', 'hello-world'],
    ['  Padded   spaces  ', 'padded-spaces'],
    ['Café Résumé', 'cafe-resume'],
    ['Hello, World! (Part 2): "Quoted"', 'hello-world-part-2-quoted'],
    ['2 Kings 5', '2-kings-5'],
    ['a - b -- c', 'a-b-c'],
    ['--Leading and trailing--', 'leading-and-trailing'],
    ["Moses' Staff", 'moses-staff'],
    ['Ἀβραάμ', 'αβρααμ'],
    ['שלום Shalom', 'שלום-shalom'],
    ['Tab\tand\nnewline', 'tab-and-newline'],
  ]
  for (const [input, expected] of cases) {
    test(`${JSON.stringify(input)} -> ${expected}`, () => assert.equal(T.headingSlug(input), expected))
  }
  test('keeps Hebrew letters and drops the vowel points (marks)', () => {
    assert.equal(T.headingSlug('שָׁלוֹם'), 'שלום')
  })
  test('empty or symbol-only text becomes "section"', () => {
    for (const input of ['', '   ', '!!!', '---', '***', '🔥']) assert.equal(T.headingSlug(input), 'section', JSON.stringify(input))
  })
})

describe('createSlugger', () => {
  test('repeats get -2, -3 in order', () => {
    const slug = T.createSlugger()
    assert.deepEqual(['A', 'A', 'A', 'B', 'A'].map(slug), ['a', 'a-2', 'a-3', 'b', 'a-4'])
  })
  test('a literal heading that collides with a repeat suffix never reuses a taken slug', () => {
    const slug = T.createSlugger()
    assert.deepEqual(['A', 'A', 'A-2', 'A'].map(slug), ['a', 'a-2', 'a-2-2', 'a-3'])
    const other = T.createSlugger()
    assert.deepEqual(['A-2', 'A', 'A'].map(other), ['a-2', 'a', 'a-3'])
  })
  test('empty headings repeat as section, section-2', () => {
    const slug = T.createSlugger()
    assert.deepEqual(['', '!!', 'section'].map(slug), ['section', 'section-2', 'section-3'])
  })
  test('two sluggers are independent', () => {
    const a = T.createSlugger()
    const b = T.createSlugger()
    assert.equal(a('X'), 'x')
    assert.equal(b('X'), 'x')
    assert.equal(a('X'), 'x-2')
  })
})

describe('headingPlainText', () => {
  const cases = [
    ['plain text', 'plain text'],
    ['**bold** and __bold2__', 'bold and bold2'],
    ['*em* and _em2_', 'em and em2'],
    ['***both***', 'both'],
    ['`code` here', 'code here'],
    ['`**not bold**` kept', '**not bold** kept'],
    ['~~gone~~ text', 'gone text'],
    ['[link text](https://example.com/x)', 'link text'],
    ['before ![alt text](img.png) after', 'before  after'],
    ['<https://example.com/a>', 'https://example.com/a'],
    ['<b>html</b> tags', 'html tags'],
    ['Fish &amp; Chips &lt;3', 'Fish & Chips <3'],
    ['&#65;&#x42; &mdash; &nbsp;x', 'AB — \u00a0x'],
    ['\\*literal\\* stars', '*literal* stars'],
    ['snake_case_word stays', 'snake_case_word stays'],
    ['  trimmed  ', 'trimmed'],
    ['', ''],
  ]
  for (const [input, expected] of cases) {
    test(`${JSON.stringify(input)} -> ${JSON.stringify(expected)}`, () => assert.equal(T.headingPlainText(input), expected))
  }
  test('an unknown entity and an out-of-range code point are left as written', () => {
    assert.equal(T.headingPlainText('&bogus; &#1114112;'), '&bogus; &#1114112;')
  })
})

describe('extractHeadings', () => {
  test('returns depth, text and unique id in document order', () => {
    assert.deepEqual(T.extractHeadings('# One\n\n## Two\n\ntext\n\n### Three'), [
      { depth: 1, text: 'One', id: 'one' },
      { depth: 2, text: 'Two', id: 'two' },
      { depth: 3, text: 'Three', id: 'three' },
    ])
  })
  test('ignores # lines inside fenced code and indented code', () => {
    const md = '```\n# no\n```\n\n    # nor this\n\n## Yes'
    assert.deepEqual(T.extractHeadings(md).map((h) => h.text), ['Yes'])
  })
  test('closing hashes are not part of the text', () => {
    assert.deepEqual(T.extractHeadings('## Yes ##\n\n#### H4 ####').map((h) => [h.depth, h.text]), [[2, 'Yes'], [4, 'H4']])
  })
  test('all six levels and a non-heading hash line', () => {
    const md = ['# a', '## b', '### c', '#### d', '##### e', '###### f', '####### seven', '#nospace'].join('\n\n')
    assert.deepEqual(T.extractHeadings(md).map((h) => h.depth), [1, 2, 3, 4, 5, 6])
  })
  test('setext, blockquote and list-item headings are extracted', () => {
    const md = 'Setext\n======\n\nbody\n\nSub\n---\n\n> ## Quoted\n\n- ## Listed\n'
    assert.deepEqual(T.extractHeadings(md).map((h) => [h.depth, h.text]), [[1, 'Setext'], [2, 'Sub'], [2, 'Quoted'], [2, 'Listed']])
  })
  test('text is what the heading renders: emphasis, code and link text kept, images dropped', () => {
    const [h] = T.extractHeadings('## Two **b** `c` [l](http://x) ![i](a.png)\n\nbody')
    assert.equal(h.text, 'Two b c l ')
    assert.equal(h.id, 'two-b-c-l')
  })
  test('a footnote reference contributes its number to the text', () => {
    const [h] = T.extractHeadings('## Foot[^1]\n\n[^1]: note')
    assert.deepEqual(h, { depth: 2, text: 'Foot1', id: 'foot1' })
  })
  test('repeated and colliding headings get unique ids', () => {
    const ids = T.extractHeadings('## A\n\n## A\n\n## A-2\n\n## A').map((h) => h.id)
    assert.deepEqual(ids, ['a', 'a-2', 'a-2-2', 'a-3'])
  })
  test('an image-only heading has empty text and the id "section"', () => {
    assert.deepEqual(T.extractHeadings('## ![x](y.png)\n\nbody'), [{ depth: 2, text: '', id: 'section' }])
  })
  test('a source that markdown-to-jsx renders inline has no headings', () => {
    assert.deepEqual(T.extractHeadings(''), [])
    assert.deepEqual(T.extractHeadings('just one plain line'), [])
  })
  test('a single-line heading is still a heading', () => {
    assert.deepEqual(T.extractHeadings('# only'), [{ depth: 1, text: 'only', id: 'only' }])
  })
  test('a raw HTML heading is not a markdown heading: it gets no id and no entry', () => {
    assert.deepEqual(T.extractHeadings('<h2>Raw html heading</h2>\n\n## After').map((h) => h.text), ['After'])
  })
  test('CRLF line endings give the same headings as LF', () => {
    const lf = '# One\n\n## Two\n\ntext'
    assert.deepEqual(T.extractHeadings(lf.replace(/\n/g, '\r\n')), T.extractHeadings(lf))
  })

  describe('differential against the real markdown-to-jsx render', () => {
    const sources = {
      mixed: '# One\n\n## Two **b** `c` [l](http://x) ![i](a.png)\n\ntext\n\n### Three & <b>four</b>',
      setext: 'Setext\n======\n\nbody\n\nSub\n---\n',
      nested: '> ## Quoted\n\n- ## Li\n\n## Foot[^1]\n\n[^1]: note',
      fences: '```\n# no\n```\n\n## Yes ##\n\n#### H4',
      entities: '## Fish &amp; Chips\n\n## 5 &lt; 6\n\n## Quote "q" and it\'s',
      escapes: '## \\*not em\\*\n\n## snake_case_name',
    }
    for (const [name, md] of Object.entries(sources)) {
      test(`${name}: depth and text equal what the renderer outputs`, () => {
        assert.deepEqual(T.extractHeadings(md).map(({ depth, text }) => ({ depth, text })), rendered(md))
      })
    }
    test('every real post: the same headings as the renderer, and unique ids', () => {
      for (const { file, content } of postBodies()) {
        const got = T.extractHeadings(content)
        assert.deepEqual(got.map(({ depth, text }) => ({ depth, text })), rendered(content), `${file}: headings differ from the render`)
        const ids = got.map((h) => h.id)
        assert.equal(new Set(ids).size, ids.length, `${file}: duplicate heading ids`)
      }
    })
    test('real posts have headings overall (the differential is not vacuous)', () => {
      const total = postBodies().reduce((n, p) => n + T.extractHeadings(p.content).length, 0)
      assert.ok(total >= 20, `only ${total} headings in all posts`)
    })
  })
})

describe('headingNodeText', () => {
  const { RuleType } = real('markdown-to-jsx')
  test('joins text, code and footnote-reference text through nested children and skips images', () => {
    const node = {
      type: RuleType.heading,
      children: [
        { type: RuleType.text, text: 'A ' },
        { type: RuleType.textFormatted, children: [{ type: RuleType.text, text: 'b' }] },
        { type: RuleType.codeInline, text: 'c' },
        { type: RuleType.image, alt: 'ignored', target: 'x' },
        { type: RuleType.footnoteReference, text: '1' },
      ],
    }
    assert.equal(T.headingNodeText(node), 'A bc1')
  })
  test('a node without children or text gives an empty string', () => {
    assert.equal(T.headingNodeText({ type: RuleType.heading }), '')
  })
})

describe('tocEntries', () => {
  test('keeps only h2 and h3 with non-empty text', () => {
    const md = '# Title\n\n## Two\n\n### Three\n\n#### Four\n\n## ![x](y.png)\n\n##### Five'
    assert.deepEqual(T.tocEntries(md), [
      { depth: 2, text: 'Two', id: 'two' },
      { depth: 3, text: 'Three', id: 'three' },
    ])
  })
  test('ids match extractHeadings ids, including repeats (so TOC links hit the rendered ids)', () => {
    const md = '## A\n\n# A\n\n### A'
    assert.deepEqual(T.tocEntries(md).map((e) => e.id), ['a', 'a-3'])
    assert.deepEqual(T.extractHeadings(md).map((e) => e.id), ['a', 'a-2', 'a-3'])
  })
  test('no headings gives an empty list', () => {
    assert.deepEqual(T.tocEntries('plain'), [])
    assert.deepEqual(T.tocEntries(''), [])
  })
})
