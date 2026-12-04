'use strict'
// Structure tests for the paged homepage: routes, LatestPosts, ViewSwitcher, Pager, PostViews,
// the panel-visibility CSS and the SWA redirect. Read-only for the repo; no network.
// HOME_LATEST_ROOT points at an alternate repo copy (used for mutation checks).
// Run: node --test scripts/home-latest.test.js
const { test, describe } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')

const ROOT = process.env.HOME_LATEST_ROOT ? path.resolve(process.env.HOME_LATEST_ROOT) : path.resolve(__dirname, '..')
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8')
const exists = (rel) => fs.existsSync(path.join(ROOT, rel))

// ---------- panel CSS evaluator ----------
// Each state is a fake attribute map for <html>; each rule becomes a predicate over (attrs, panelId).
const VIEWS = ['magazine', 'grid', 'list', 'compact']
const STATES = [undefined, 'magazine', 'grid', 'list', 'compact', 'bogus']

// Reads one attribute test such as [data-post-view="grid"] at `pos`; returns {name, value, end}.
function readAttr(text, pos) {
  const close = text.indexOf(']', pos)
  if (text[pos] !== '[' || close < 0) throw new Error(`bad attribute test at ${pos} in ${text}`)
  const inner = text.slice(pos + 1, close)
  const eq = inner.indexOf('=')
  const name = (eq < 0 ? inner : inner.slice(0, eq)).trim()
  const value = eq < 0 ? undefined : inner.slice(eq + 1).trim().replace(/^["']|["']$/g, '')
  return { name, value, end: close + 1 }
}

// Compiles one selector of the form `[<root>] <target>`; throws for anything outside that grammar.
function compileSelector(selector) {
  const words = selector.trim().split(/\s+/)
  if (words.length > 2) throw new Error(`unsupported selector: ${selector}`)
  const target = readAttr(words[words.length - 1], 0)
  if (target.name !== 'data-view-panel' || target.end !== words[words.length - 1].length) {
    throw new Error(`unsupported target: ${selector}`)
  }
  let ids = 1 // attribute selector on the panel
  let tags = 0
  const tests = []
  if (words.length === 2) {
    const root = words[0]
    let pos
    if (root.startsWith(':root')) { ids += 1; pos = ':root'.length }
    else if (root.startsWith('html')) { tags += 1; pos = 'html'.length }
    else throw new Error(`unsupported root: ${selector}`)
    while (pos < root.length) {
      const negate = root.startsWith(':not(', pos)
      const at = readAttr(root, negate ? pos + 5 : pos)
      if (at.name !== 'data-post-view') throw new Error(`unsupported attribute: ${selector}`)
      pos = at.end
      if (negate) {
        if (root[pos] !== ')') throw new Error(`unterminated :not in ${selector}`)
        pos += 1
      }
      ids += 1
      tests.push((attrs) => {
        const have = attrs['data-post-view']
        const hit = at.value === undefined ? have !== undefined : have === at.value
        return negate ? !hit : hit
      })
    }
  }
  return {
    weight: ids * 100 + tags,
    matches: (attrs, panel) => (target.value === undefined || target.value === panel) && tests.every((t) => t(attrs)),
  }
}

// display produced by a rule body: 'none', a shown keyword, or null when it does not set display.
function displayOf(body) {
  const plain = /(?:^|[;\s])display\s*:\s*([\w-]+)/.exec(body)
  if (plain) return plain[1]
  const apply = /@apply\s+([^;]*)/.exec(body)
  if (!apply) return null
  const words = apply[1].split(/\s+/).filter(Boolean)
  if (words.includes('hidden')) return 'none'
  return words.includes('block') ? 'block' : null
}

function collectPanelRules(css) {
  const clean = css.replace(/\/\*[\s\S]*?\*\//g, '')
  const out = []
  let cursor = 0
  for (;;) {
    const open = clean.indexOf('{', cursor)
    if (open < 0) break
    const close = clean.indexOf('}', open)
    const inner = clean.indexOf('{', open + 1)
    if (inner >= 0 && inner < close) { cursor = open + 1; continue }
    const head = clean.slice(cursor, open)
    const prelude = head.slice(Math.max(head.lastIndexOf(';'), head.lastIndexOf('}')) + 1).trim()
    const display = displayOf(clean.slice(open + 1, close))
    if (prelude.includes('data-view-panel') && display !== null) {
      for (const sel of prelude.split(',')) {
        out.push({ selector: sel.trim(), display, ...compileSelector(sel) })
      }
    }
    cursor = close + 1
  }
  return out
}

// Cascade: highest weight wins, later rule wins ties; no matching rule means the default (visible).
function visibleFor(rules, state) {
  const attrs = state === undefined ? {} : { 'data-post-view': state }
  return VIEWS.filter((panel) => {
    const hits = rules.map((r, order) => ({ r, order })).filter(({ r }) => r.matches(attrs, panel))
    if (hits.length === 0) return true
    hits.sort((x, y) => x.r.weight - y.r.weight || x.order - y.order)
    return hits[hits.length - 1].r.display !== 'none'
  })
}

describe('panel visibility CSS (styles/globals.css)', () => {
  const css = read('styles/globals.css')
  const rules = collectPanelRules(css)

  test('has a base [data-view-panel] rule that hides', () => {
    assert.ok(rules.some((r) => r.selector === '[data-view-panel]' && r.display === 'none'))
  })

  const expectations = [
    [undefined, 'magazine'],
    ['magazine', 'magazine'],
    ['grid', 'grid'],
    ['list', 'list'],
    ['compact', 'compact'],
    ['bogus', 'magazine'],
  ]
  for (const [state, expected] of expectations) {
    test(`data-post-view=${state === undefined ? '(absent)' : state} shows only the ${expected} panel`, () => {
      assert.deepEqual(visibleFor(rules, state), [expected])
    })
  }

  test('self-check: without the base hidden rule more than one panel is visible for some state', () => {
    const noBase = rules.filter((r) => !(r.selector === '[data-view-panel]' && r.display === 'none'))
    assert.ok(STATES.some((state) => visibleFor(noBase, state).length > 1))
  })

  test('self-check: without the compact rule the compact state shows no panel', () => {
    const noCompact = rules.filter((r) => !r.selector.endsWith('[data-view-panel="compact"]'))
    assert.deepEqual(visibleFor(noCompact, 'compact'), [])
  })
})

// ---------- routes ----------
describe('routes', () => {
  test('app/page.tsx renders LatestPosts for page 1 and no PostPreview', () => {
    const src = read('app/page.tsx')
    assert.match(src, /import LatestPosts from ["']\.\/components\/latest\/LatestPosts["']/)
    assert.match(src, /paginate\(\s*posts\s*,\s*1\s*\)/)
    assert.match(src, /<LatestPosts\b/)
    assert.doesNotMatch(src, /PostPreview/)
  })

  test('app/page/[page]/page.tsx is statically paged with a 404 guard', () => {
    const src = read('app/page/[page]/page.tsx')
    assert.match(src, /export const dynamicParams = false/)
    assert.match(src, /export const generateStaticParams\s*=[^\n]*staticPageParams\(/)
    assert.match(src, /parsePageParam\(/)
    assert.match(src, /notFound\(\)/)
    assert.match(src, /headingAs="h1"/)
  })

  test('home hero stats line pluralises, uses a non-breaking space and a machine-readable date', () => {
    const src = read('app/page.tsx')
    assert.match(src, /posts\.length === 1 \? "article" : "articles"/)
    assert.match(src, /\{posts\.length\}(&nbsp;|\\u00a0)\{posts\.length === 1/)
    assert.match(src, /<time dateTime=\{toIsoDate\(posts\[0\]\.date\)\}>/)
  })

  test('PostPreview.tsx is gone', () => {
    assert.equal(exists('app/components/PostPreview.tsx'), false)
  })
})

// ---------- components ----------
describe('LatestPosts.tsx', () => {
  const src = read('app/components/latest/LatestPosts.tsx')

  test('renders the init script, panels, anchor, label, pager and switcher', () => {
    assert.match(src, /postViewInitScript\(\)/)
    assert.match(src, /data-view-panel=\{id\}/)
    assert.match(src, /id="latest"/)
    assert.match(src, /aria-labelledby="latest-heading"/)
    assert.match(src, /<Pager\b/)
    assert.match(src, /<ViewSwitcher\b/)
  })

  test('is a server component', () => {
    assert.doesNotMatch(src, /['"]use client['"]/)
  })

  test('derives titleAs from headingAs and passes it to the views', () => {
    assert.match(src, /const titleAs = headingAs === "h1" \? "h2" : "h3"/)
    assert.match(src, /<View posts=\{page\.items\} titleAs=\{titleAs\}/)
  })

  test('panel wrappers carry no display utility class', () => {
    const wrapper = src.match(/<div key=\{id\}[^>]*>/)
    assert.ok(wrapper, 'panel wrapper div not found')
    assert.doesNotMatch(wrapper[0], /className/)
    assert.doesNotMatch(wrapper[0], /\b(hidden|block|grid|flex)\b/)
  })
})

describe('ViewSwitcher.tsx', () => {
  const src = read('app/components/latest/ViewSwitcher.tsx')

  test('is a client component starting with the directive', () => {
    assert.match(src, /^\s*['"]use client['"]/)
  })

  test('is an accessible radiogroup', () => {
    assert.match(src, /role="radiogroup"/)
    assert.match(src, /role="radio"/)
    assert.match(src, /aria-checked=\{checked\}/)
  })

  test('adds and removes the storage listener', () => {
    assert.match(src, /window\.addEventListener\('storage', onStorage\)/)
    assert.match(src, /window\.removeEventListener\('storage', onStorage\)/)
  })

  test('a null storage key (storage cleared) resets to the default view', () => {
    assert.match(src, /if \(e\.key === null\) \{[^}]*setAttribute\(POST_VIEW_ATTRIBUTE, DEFAULT_POST_VIEW\)[^}]*setView\(DEFAULT_POST_VIEW\)/)
  })
})

describe('Pager.tsx', () => {
  const src = read('app/components/latest/Pager.tsx')

  test('has nav label, current page, prev/next rels and disabled state', () => {
    assert.match(src, /aria-label="Pagination"/)
    assert.match(src, /aria-current="page"/)
    assert.match(src, /rel="prev"/)
    assert.match(src, /rel="next"/)
    assert.match(src, /aria-disabled="true"/)
  })

  test('hides the gap list item from assistive tech', () => {
    assert.match(src, /<li key=\{.*\} aria-hidden=\{item === 'gap' \? 'true' : undefined\}>/)
  })

  test('current page span has screen-reader "Page " text', () => {
    assert.match(src, /<span aria-current="page"[^>]*>\s*<span className="sr-only">Page <\/span>/)
  })

  test('renders nothing for a single page', () => {
    assert.match(src, /if \(page\.totalPages <= 1\) return null/)
  })
})

describe('PostViews.tsx', () => {
  const src = read('app/components/latest/PostViews.tsx')

  test('exports the four views', () => {
    for (const name of ['MagazineView', 'GridView', 'ListView', 'CompactView']) {
      assert.match(src, new RegExp(`export function ${name}\\(`))
    }
  })

  test('titleAs is typed h2|h3 and defaults to h3', () => {
    assert.match(src, /titleAs\?: "h2" \| "h3"/)
    assert.equal((src.match(/titleAs = "h3"/g) || []).length, 4)
  })

  test('has no hard-coded h2/h3 title element', () => {
    assert.doesNotMatch(src, /<h[23][\s>]/)
    assert.doesNotMatch(src, /<\/h[23]>/)
  })

  test('ROW_STRETCHED has no outline-none', () => {
    const def = src.match(/const ROW_STRETCHED = "([^"]*)"/)
    assert.ok(def, 'ROW_STRETCHED not defined')
    assert.doesNotMatch(def[1], /outline-none/)
  })

  for (const name of ['ListView', 'CompactView']) {
    test(`${name} title link uses ROW_STRETCHED with ROW_LINK`, () => {
      const start = src.indexOf(`export function ${name}`)
      assert.ok(start >= 0, `${name} not found`)
      const next = src.indexOf('export function', start + 1)
      const body = src.slice(start, next < 0 ? src.length : next)
      assert.ok(body.includes('${ROW_STRETCHED} ${ROW_LINK}'))
    })
  }
})

// ---------- redirect ----------
describe('staticwebapp.config.json', () => {
  const config = JSON.parse(read('staticwebapp.config.json'))

  test('redirects /page/1 to / with a 301', () => {
    assert.deepEqual(
      config.routes.filter((r) => r.route === '/page/1'),
      [{ route: '/page/1', redirect: '/', statusCode: 301 }],
    )
  })

  test('keeps the API runtime, .ics mime type and 404 rewrite', () => {
    assert.equal(config.platform.apiRuntime, 'node:22')
    assert.equal(config.mimeTypes['.ics'], 'text/calendar')
    assert.deepEqual(config.responseOverrides['404'], { rewrite: '/404.html' })
  })
})
