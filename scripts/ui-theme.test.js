'use strict'
// Regression tests for the ux-refresh design system: palette contrast, theme-init runtime,
// no hard-coded palette classes, logo/icon/manifest integrity, metadata and tag-slug parity.
// Read-only: never writes inside the repo; no network. UI_THEME_ROOT points at an alternate
// repo copy (used for mutation checks).
// Run: node --test scripts/ui-theme.test.js
const { test, describe } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const vm = require('node:vm')

const ROOT = process.env.UI_THEME_ROOT
  ? path.resolve(process.env.UI_THEME_ROOT)
  : path.resolve(__dirname, '..')
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8')
const readBin = (rel) => fs.readFileSync(path.join(ROOT, rel))

// ---------------------------------------------------------------- Tokens
const TOKENS = [
  'canvas', 'surface', 'surface-muted', 'ink', 'ink-muted', 'ink-subtle',
  'line', 'accent', 'accent-strong', 'accent-solid', 'on-accent', 'ring',
]

function parseBlock(css, selector) {
  const re = new RegExp('(?:^|\\n)\\s*' + selector.replace('.', '\\.') + '\\s*\\{([^}]*)\\}', 'g')
  const matches = [...css.matchAll(re)]
  assert.equal(matches.length, 1, `expected exactly one ${selector} block, found ${matches.length}`)
  const out = {}
  for (const m of matches[0][1].matchAll(/--([a-z-]+)\s*:\s*(\d{1,3})\s+(\d{1,3})\s+(\d{1,3})\s*;/g)) {
    out[m[1]] = [Number(m[2]), Number(m[3]), Number(m[4])]
  }
  return out
}

function luminance([r, g, b]) {
  const f = (v) => {
    const c = v / 255
    return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4)
  }
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b)
}
function contrast(a, b) {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x)
  return (hi + 0.05) / (lo + 0.05)
}

const PAIRS = [
  ['ink', 'canvas', 7],
  ['ink-muted', 'canvas', 4.5],
  ['ink-muted', 'surface', 4.5],
  ['ink-subtle', 'canvas', 4.5],
  ['ink-subtle', 'surface', 4.5],
  ['accent', 'canvas', 4.5],
  ['accent', 'surface', 4.5],
  ['accent', 'surface-muted', 4.5],
  ['on-accent', 'accent-solid', 4.5],
  ['ring', 'canvas', 3],
]

describe('Tokens', () => {
  const css = read('styles/globals.css')
  for (const [name, selector] of [['light', ':root'], ['dark', '.dark']]) {
    test(`${name} palette defines all 12 tokens and meets contrast pairs`, () => {
      const palette = parseBlock(css, selector)
      const missing = TOKENS.filter((t) => !palette[t])
      assert.deepEqual(missing, [], `${name}: missing tokens ${missing.join(', ')}`)
      const failures = []
      for (const [fg, bg, min] of PAIRS) {
        const ratio = contrast(palette[fg], palette[bg])
        if (ratio < min) failures.push(`${name}: ${fg} on ${bg} = ${ratio.toFixed(2)} (need >= ${min})`)
      }
      assert.deepEqual(failures, [], failures.join('\n'))
    })
  }
})

// ---------------------------------------------------------------- theme-init
describe('theme-init', () => {
  const src = read('app/components/theme-init.js')

  function run({ stored, getItemThrows, osDark, noMatchMedia }) {
    const classes = new Set()
    const attrs = {}
    const style = {}
    const window = {
      localStorage: {
        getItem(k) {
          if (getItemThrows) throw new Error('denied')
          assert.equal(k, 'theme')
          return stored === undefined ? null : stored
        },
      },
    }
    if (!noMatchMedia) {
      window.matchMedia = (q) => {
        assert.equal(q, '(prefers-color-scheme: dark)')
        return { matches: !!osDark }
      }
    }
    const document = {
      documentElement: {
        classList: { add: (c) => classes.add(c), remove: (c) => classes.delete(c) },
        setAttribute: (k, v) => { attrs[k] = v },
        style,
      },
      querySelectorAll: () => [],
    }
    vm.runInNewContext(src, { window, document })
    return { dark: classes.has('dark'), attrs, style }
  }

  const cases = [
    ['stored light', { stored: 'light', osDark: true }, 'light', 'light'],
    ['stored dark', { stored: 'dark', osDark: false }, 'dark', 'dark'],
    ['stored system + OS dark', { stored: 'system', osDark: true }, 'dark', 'system'],
    ['stored system + OS light', { stored: 'system', osDark: false }, 'light', 'system'],
    ['missing key + OS dark', { osDark: true }, 'dark', 'system'],
    ['missing key + OS light', { osDark: false }, 'light', 'system'],
    ['invalid value "blue"', { stored: 'blue', osDark: true }, 'dark', 'system'],
    ['getItem throws', { getItemThrows: true, osDark: true }, 'dark', 'system'],
    ['matchMedia undefined', { stored: 'system', noMatchMedia: true }, 'light', 'system'],
  ]
  for (const [name, input, resolved, mode] of cases) {
    test(name, () => {
      const r = run(input)
      assert.equal(r.dark, resolved === 'dark', `${name}: dark class should be ${resolved === 'dark'}`)
      assert.equal(r.attrs['data-theme'], resolved, `${name}: data-theme should be ${resolved}`)
      assert.equal(r.attrs['data-theme-mode'], mode, `${name}: data-theme-mode should be ${mode}`)
      assert.equal(r.style.colorScheme, resolved, `${name}: style.colorScheme should be ${resolved}`)
    })
  }

  test('removes a pre-existing dark class when resolving light', () => {
    const classes = new Set(['dark'])
    const document = {
      documentElement: {
        classList: { add: (c) => classes.add(c), remove: (c) => classes.delete(c) },
        setAttribute() {},
        style: {},
      },
      querySelectorAll: () => [],
    }
    vm.runInNewContext(src, {
      window: { localStorage: { getItem: () => 'light' } },
      document,
    })
    assert.equal(classes.has('dark'), false, 'dark class must be removed when resolving light')
  })
})

// ---------------------------------------------------------------- palette scan
function walk(dir, out = []) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name)
    if (e.isDirectory()) walk(p, out)
    else if (e.name.endsWith('.tsx')) out.push(p)
  }
  return out
}

describe('No hard-coded palette', () => {
  test('app/**/*.tsx has no raw palette classes or prose-invert', () => {
    const palette =
      /\b(?:bg|text|border|from|to|via|ring|fill|stroke|divide|outline|shadow|decoration|placeholder)-(?:stone|amber|gray|slate|zinc|neutral|blue)-\d{2,3}\b/
    const files = walk(path.join(ROOT, 'app'))
    assert.ok(files.length > 0, 'no tsx files found under app/')
    const hits = []
    for (const f of files) {
      fs.readFileSync(f, 'utf8').split('\n').forEach((line, i) => {
        if (palette.test(line) || /prose-invert/.test(line)) {
          hits.push(`${path.relative(ROOT, f)}:${i + 1}: ${line.trim()}`)
        }
      })
    }
    assert.deepEqual(hits, [], 'hard-coded palette classes found:\n' + hits.join('\n'))
  })
})

// ---------------------------------------------------------------- Logo
describe('Logo', () => {
  const svg = read('public/images/logo-mark.svg')
  const pathDs = (s) => [...s.matchAll(/\sd="([^"]+)"/g)].map((m) => m[1])

  test('logo-mark.svg is a small, safe, scalable SVG', () => {
    assert.match(svg, /viewBox="/)
    for (const bad of ['<image', '<script', '<text', 'base64']) {
      assert.ok(!svg.includes(bad), `svg contains ${bad}`)
    }
    assert.ok(Buffer.byteLength(svg) <= 12288, `svg is ${Buffer.byteLength(svg)} bytes`)
  })

  test('ShofarMark.tsx path data equals the SVG path data', () => {
    const svgD = pathDs(svg)
    const tsxD = pathDs(read('app/components/ShofarMark.tsx'))
    assert.ok(svgD.length > 0, 'no path d in svg')
    assert.deepEqual(tsxD, svgD)
  })

  test('Logo.tsx does not reference logo.png', () => {
    assert.ok(!/logo\.png/.test(read('app/components/Logo.tsx')), 'Logo.tsx still references logo.png')
  })
})

// ---------------------------------------------------------------- Metadata
describe('Metadata', () => {
  test('Head.tsx has no <title> and no name="description"', () => {
    const head = read('app/components/Head.tsx')
    assert.ok(!/<title\b/.test(head), 'Head.tsx contains <title>')
    assert.ok(!/name=["']description["']/.test(head), 'Head.tsx contains name="description"')
  })

  test('layout.tsx exports metadata with title.template containing %s', () => {
    const layout = read('app/layout.tsx')
    assert.match(layout, /export\s+const\s+metadata\b/, 'layout.tsx must export const metadata')
    assert.match(layout, /template\s*:\s*["'`][^"'`]*%s[^"'`]*["'`]/, 'layout.tsx title.template must contain %s')
  })
})

// ---------------------------------------------------------------- Icons & manifest
function pngSize(rel) {
  const b = readBin(rel)
  assert.equal(b.subarray(0, 8).toString('hex'), '89504e470d0a1a0a', `${rel} is not a PNG`)
  assert.equal(b.subarray(12, 16).toString('ascii'), 'IHDR', `${rel} is missing its IHDR chunk`)
  return [b.readUInt32BE(16), b.readUInt32BE(20)]
}

describe('Icons & manifest', () => {
  for (const [rel, n] of [
    ['public/images/icon-192.png', 192],
    ['public/images/icon-512.png', 512],
    ['public/images/apple-touch-icon.png', 180],
  ]) {
    test(`${rel} is ${n}x${n}`, () => {
      assert.deepEqual(pngSize(rel), [n, n])
    })
  }

  test('favicon.ico is an ICO with 16/32/48 entries', () => {
    const b = readBin('public/favicon.ico')
    assert.equal(b.readUInt16LE(0), 0, 'reserved')
    assert.equal(b.readUInt16LE(2), 1, 'ICONDIR type')
    const count = b.readUInt16LE(4)
    const sizes = []
    for (let i = 0; i < count; i++) {
      const w = b[6 + i * 16]
      sizes.push(w === 0 ? 256 : w)
    }
    for (const s of [16, 32, 48]) assert.ok(sizes.includes(s), `missing ${s}px entry; have ${sizes}`)
  })

  test('manifest has separate any and maskable 192/512 entries', () => {
    const m = JSON.parse(read('public/manifest.json'))
    for (const size of ['192x192', '512x512']) {
      for (const purpose of ['any', 'maskable']) {
        const hit = m.icons.filter((i) => i.sizes === size && i.purpose === purpose)
        assert.equal(hit.length, 1, `expected one ${size} ${purpose} icon, got ${hit.length}`)
      }
    }
    assert.ok(!m.icons.some((i) => /\bany\b.*\bmaskable\b|\bmaskable\b.*\bany\b/.test(i.purpose || '')),
      'purpose must not combine any and maskable')
  })

  test('manifest theme_color is not legacy blue and matches Head.tsx light theme-color', () => {
    const m = JSON.parse(read('public/manifest.json'))
    assert.notEqual(m.theme_color.toLowerCase(), '#2563eb')
    const head = read('app/components/Head.tsx')
    const light = head.match(
      /<meta\s+name="theme-color"\s+media="\(prefers-color-scheme: light\)"\s+content="([^"]+)"/
    )
    assert.ok(light, 'light theme-color meta not found in Head.tsx')
    assert.equal(m.theme_color.toLowerCase(), light[1].toLowerCase())
  })
})

// ---------------------------------------------------------------- Slug single-source
describe('Slug single-source', () => {
  const service = read('app/components/PostsService.ts')

  function extractTagToSlug() {
    const m = service.match(/export\s+const\s+tagToSlug\s*=\s*\(([^)]*)\)\s*(?::\s*string)?\s*=>\s*\{([\s\S]*?)\n\};?/)
    assert.ok(m, 'could not extract tagToSlug body from PostsService.ts')
    const params = m[1].split(',').map((p) => p.split(':')[0].trim()).join(', ')
    return vm.runInNewContext(`(function (${params}) {${m[2]}\n})`)
  }

  test('TagChip imports tagToSlug and has no inline slug chain', () => {
    const chip = read('app/components/TagChip.tsx')
    assert.match(chip, /import\s*\{[^}]*\btagToSlug\b[^}]*\}\s*from\s*["']\.\/PostsService["']/)
    assert.ok(!chip.includes('replace(/[^a-z0-9]+/'), 'TagChip duplicates slug logic')
  })

  test('PostsService declares export const tagToSlug', () => {
    assert.match(service, /export\s+const\s+tagToSlug\b/)
  })

  test('every tag in posts/*.md slugifies to a valid non-empty slug', () => {
    const fn = extractTagToSlug()

    // gray-matter is resolved from the real repo so UI_THEME_ROOT copies need no node_modules
    const matter = require(path.resolve(__dirname, '..', 'node_modules', 'gray-matter'))
    const postsDir = path.join(ROOT, 'posts')
    const files = fs.readdirSync(postsDir).filter((f) => f.endsWith('.md'))
    assert.ok(files.length > 0, 'no posts found')
    const bad = []
    let tagCount = 0
    for (const f of files) {
      const data = matter(fs.readFileSync(path.join(postsDir, f), 'utf8')).data
      // B37: same precedence as PostsService.ts (`tags || tag`), so an empty `tags:` falls back to `tag`
      const raw = data.tags || data.tag
      if (raw === undefined || raw === null) continue
      // PostsService only splits string values; YAML arrays yield no tags
      if (typeof raw !== 'string') continue
      const tags = raw.split(',')
      for (const t of tags) {
        if (!t.trim()) continue
        tagCount++
        const slug = fn(t)
        if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(slug)) bad.push(`${f}: "${t}" -> "${slug}"`)
      }
    }
    assert.ok(tagCount > 0, 'oracle saw no tags')
    assert.deepEqual(bad, [], 'invalid slugs:\n' + bad.join('\n'))
  })

  test('PostsService reads tags with the same tags-then-tag precedence the oracle uses (B37)', () => {
    assert.match(service, /metadata\.data\.tags\s*\|\|\s*metadata\.data\.tag\b/, 'PostsService no longer uses `tags || tag`')
  })

  test('extracted tagToSlug behaves as expected', () => {
    const fn = extractTagToSlug()
    assert.equal(fn('  Hello, World! '), 'hello-world')
  })

  // B36 oracle sanity cases
  for (const [input, expected] of [
    ['C#', 'c'],
    ['--X--', 'x'],
    ['Bible Study', 'bible-study'],
    ['  Feasts  ', 'feasts'],
  ]) {
    test(`tagToSlug(${JSON.stringify(input)}) -> ${JSON.stringify(expected)}`, () => {
      assert.equal(extractTagToSlug()(input), expected, `tagToSlug(${JSON.stringify(input)})`)
    })
  }
})

// ---------------------------------------------------------------- Real PostsService (B28 tie-break, B29 PostNav)
const TS = require(path.resolve(__dirname, '..', 'node_modules', 'typescript'))
const MATTER = require(path.resolve(__dirname, '..', 'node_modules', 'gray-matter'))

function transpile(rel) {
  return TS.transpileModule(read(rel), {
    compilerOptions: { module: TS.ModuleKind.CommonJS, target: TS.ScriptTarget.ES2019, esModuleInterop: true },
  }).outputText
}

// Loads the REAL app/components/PostsService.ts (plus ./readingTime and ./PostMetadata) from ROOT.
function loadPostsService() {
  const cache = new Map()
  const reactShim = { cache: (fn) => fn }
  function load(rel) {
    if (cache.has(rel)) return cache.get(rel).exports
    const mod = { exports: {} }
    cache.set(rel, mod)
    const req = (id) => {
      if (id === 'react') return reactShim
      if (id === 'fs') return fs
      if (id === 'path') return path
      if (id === 'gray-matter') return MATTER
      if (id === './readingTime') return load('app/components/readingTime.ts')
      if (id === './PostMetadata') return load('app/components/PostMetadata.ts')
      throw new Error(`unexpected require("${id}") from ${rel}`)
    }
    const wrapper = new vm.Script(`(function (exports, require, module) {${transpile(rel)}\n})`, { filename: rel })
    wrapper.runInThisContext()(mod.exports, req, mod)
    return mod.exports
  }
  const svc = load('app/components/PostsService.ts')
  // PostsService resolves `posts/` against cwd; point cwd at ROOT for the duration of each call.
  const inRoot = (fn) => (...args) => {
    const prev = process.cwd()
    process.chdir(ROOT)
    try { return fn(...args) } finally { process.chdir(prev) }
  }
  return {
    getPostMetadata: inRoot(svc.getPostMetadata),
    getAllTags: inRoot(svc.getAllTags),
    getPostsByTag: inRoot(svc.getPostsByTag),
    tagToSlug: svc.tagToSlug,
  }
}

describe('PostsService (real module)', () => {
  const svc = loadPostsService()
  const desc = svc.getPostMetadata('desc')
  const asc = svc.getPostMetadata('asc')

  test('loads real posts', () => {
    assert.ok(desc.length > 10, `expected many posts, got ${desc.length}`)
    assert.equal(asc.length, desc.length, 'asc/desc length mismatch')
  })

  test('desc is ordered by date, newest first', () => {
    for (let i = 1; i < desc.length; i++) {
      const prev = new Date(desc[i - 1].date).getTime()
      const cur = new Date(desc[i].date).getTime()
      assert.ok(prev >= cur, `${desc[i - 1].slug} (${desc[i - 1].date}) should not precede ${desc[i].slug} (${desc[i].date})`)
    }
  })

  test('tied dates are listed with slugs descending (B28), including 2023/6/19 and 2016/2/16', () => {
    const groups = new Map()
    for (const p of desc) {
      const k = new Date(p.date).getTime()
      groups.set(k, [...(groups.get(k) || []), p])
    }
    const tied = [...groups.values()].filter((g) => g.length > 1)
    assert.ok(tied.length >= 2, `expected >= 2 tied-date groups, found ${tied.length}`)
    for (const want of ['2023/6/19', '2016/2/16']) {
      assert.ok(tied.some((g) => g.some((p) => p.date === want)), `no tied group for ${want}`)
    }
    for (const g of tied) {
      const slugs = g.map((p) => p.slug)
      const sorted = [...slugs].sort().reverse()
      assert.deepEqual(slugs, sorted, `tied slugs on ${g[0].date} must be descending`)
    }
  })

  test('asc is the exact reverse of desc', () => {
    assert.deepEqual(asc.map((p) => p.slug), desc.map((p) => p.slug).reverse())
  })

  // B29: mirror app/posts/[slug]/page.tsx prev/next logic over the real output
  test('page.tsx prev/next source shape matches the logic mirrored here', () => {
    const page = read('app/posts/[slug]/page.tsx')
    assert.match(page, /all\[index \+ 1\]/, 'older must be all[index + 1]')
    assert.match(page, /index > 0 \? all\[index - 1\]/, 'newer must be all[index - 1] when index > 0')
    assert.match(page, /const older = index >= 0 \? all\[index \+ 1\]/, 'older must be bound to all[index + 1]')
    assert.match(page, /const newer = index > 0 \? all\[index - 1\]/, 'newer must be bound to all[index - 1]')
    assert.match(page, /const prev = older \?/, 'prev (Previous) must be the older post')
    assert.match(page, /const next = newer \?/, 'next (Next) must be the newer post')
  })

  test('PostNav prev/next are consistent for every post (B29)', () => {
    const all = svc.getPostMetadata()
    const nav = (slug) => {
      const index = all.findIndex((p) => p.slug === slug)
      const older = index >= 0 ? all[index + 1] : undefined
      const newer = index > 0 ? all[index - 1] : undefined
      return { prev: older && older.slug, next: newer && newer.slug }
    }
    assert.equal(nav(all[0].slug).next, undefined, 'first (newest) post must have no newer link')
    assert.equal(nav(all[all.length - 1].slug).prev, undefined, 'last (oldest) post must have no older link')
    assert.ok(nav(all[0].slug).prev, 'newest post must have an older link')
    assert.ok(nav(all[all.length - 1].slug).next, 'oldest post must have a newer link')
    for (const a of all) {
      const { prev, next } = nav(a.slug)
      if (next) assert.equal(nav(next).prev, a.slug, `${a.slug}.next=${next} but ${next}.prev != ${a.slug}`)
      if (prev) assert.equal(nav(prev).next, a.slug, `${a.slug}.prev=${prev} but ${prev}.next != ${a.slug}`)
    }
    // tied dates: each tied post keeps a distinct, reciprocal neighbour
    for (const date of ['2023/6/19', '2016/2/16']) {
      const group = all.filter((p) => p.date === date).map((p) => p.slug)
      assert.ok(group.length >= 2, `expected a tie on ${date}`)
      for (let i = 0; i < group.length - 1; i++) {
        assert.equal(nav(group[i]).prev, group[i + 1], `${date}: ${group[i]} should be followed by ${group[i + 1]}`)
        assert.equal(nav(group[i + 1]).next, group[i], `${date}: ${group[i + 1]} should lead to ${group[i]}`)
      }
    }
  })

  test('getPostsByTag and getAllTags work on the real posts', () => {
    const tags = svc.getAllTags()
    assert.ok(tags.length > 0, 'no tags')
    const top = tags[0]
    assert.equal(svc.getPostsByTag(top.slug).length, top.count, `count mismatch for tag ${top.slug}`)
  })
})

// ---------------------------------------------------------------- PostMeta ISO date (B18)
describe('PostMeta ISO date', () => {
  function loadToIsoDate() {
    const src = read('app/components/PostMeta.tsx')
    const m = src.match(/const\s+toIsoDate\s*=[\s\S]*?\n\};/)
    assert.ok(m, 'could not extract toIsoDate from PostMeta.tsx')
    const js = TS.transpileModule(m[0], { compilerOptions: { target: TS.ScriptTarget.ES2019 } }).outputText
    return vm.runInThisContext(`(function () {${js}\nreturn toIsoDate})()`)
  }
  for (const [input, expected] of [
    ['2024/12/5', '2024-12-05'],
    ['2016/2/16', '2016-02-16'],
    ['2024/12/05', '2024-12-05'],
    ['2024/2/30', undefined],
    ['not a date', undefined],
  ]) {
    test(`toIsoDate(${JSON.stringify(input)}) -> ${JSON.stringify(expected)}`, () => {
      assert.equal(loadToIsoDate()(input), expected)
    })
  }
})

// ---------------------------------------------------------------- theme-color (B38)
describe('theme-init theme-color metas', () => {
  const src = read('app/components/theme-init.js')
  function run({ stored, osDark, metaMedias }) {
    const metas = metaMedias.map((media) => {
      const a = { media, content: 'untouched' }
      return {
        getAttribute: (k) => (a[k] === undefined ? null : a[k]),
        setAttribute: (k, v) => { a[k] = v },
        a,
      }
    })
    const document = {
      documentElement: {
        classList: { add() {}, remove() {} },
        setAttribute() {},
        style: {},
      },
      querySelectorAll: (sel) => {
        assert.equal(sel, 'meta[name="theme-color"]', 'unexpected selector')
        return metas
      },
    }
    const window = {
      localStorage: { getItem: () => (stored === undefined ? null : stored) },
      matchMedia: () => ({ matches: !!osDark }),
    }
    vm.runInNewContext(src, { window, document })
    return metas.map((m) => m.a.content)
  }
  const MEDIAS = ['(prefers-color-scheme: light)', '(prefers-color-scheme: dark)']

  test('stored dark sets both metas to #1c1917', () => {
    assert.deepEqual(run({ stored: 'dark', osDark: false, metaMedias: MEDIAS }), ['#1c1917', '#1c1917'])
  })
  test('stored light sets both metas to #faf7f0', () => {
    assert.deepEqual(run({ stored: 'light', osDark: true, metaMedias: MEDIAS }), ['#faf7f0', '#faf7f0'])
  })
  test('system keeps the media defaults (light #faf7f0, dark #1c1917)', () => {
    assert.deepEqual(run({ stored: 'system', osDark: true, metaMedias: MEDIAS }), ['#faf7f0', '#1c1917'])
    assert.deepEqual(run({ osDark: false, metaMedias: MEDIAS }), ['#faf7f0', '#1c1917'])
  })
  test('zero theme-color metas: theme effects are still applied (missing metas do not throw)', () => {
    const classes = new Set()
    const attrs = {}
    const style = {}
    const document = {
      documentElement: {
        classList: { add: (c) => classes.add(c), remove: (c) => classes.delete(c) },
        setAttribute: (k, v) => { attrs[k] = v },
        style,
      },
      querySelectorAll: () => [],
    }
    vm.runInNewContext(src, {
      window: { localStorage: { getItem: () => 'dark' }, matchMedia: () => ({ matches: false }) },
      document,
    })
    assert.ok(classes.has('dark'), 'dark class applied with zero metas')
    assert.equal(attrs['data-theme'], 'dark')
    assert.equal(attrs['data-theme-mode'], 'dark')
    assert.equal(style.colorScheme, 'dark')
  })
})

// ---------------------------------------------------------------- Theme script ordering (B5)
describe('Theme script ordering', () => {
  test('layout renders the synchronous theme-init script as the first child of <head>', () => {
    const layout = read('app/layout.tsx')
    const m = layout.match(/<head>([\s\S]*?)<\/head>/)
    assert.ok(m, '<head> not found in layout.tsx')
    const inner = m[1].trim()
    assert.ok(inner.startsWith('<script'), `first child of <head> must be the inline script, got: ${inner.slice(0, 40)}`)
    const tag = inner.match(/^<script\b[\s\S]*?\/>/)
    assert.ok(tag, 'first <script> must be self-closing inline script')
    assert.match(tag[0], /__html:\s*themeInit/, 'first head script must inline themeInit')
    assert.ok(!/\b(async|defer)\b/.test(tag[0]), 'theme script must not be async/defer')
    assert.ok(!/type\s*=\s*["']module["']/.test(tag[0]), 'theme script must not be type="module"')
    assert.match(layout, /theme-init\.js/, 'layout must read theme-init.js')
  })
})

// ---------------------------------------------------------------- Fonts (B39)
describe('Fonts', () => {
  const fonts = read('app/fonts.ts')

  test('imports nothing from next/font/google', () => {
    assert.ok(!/next\/font\/google/.test(fonts), 'app/fonts.ts imports next/font/google')
  })

  test('every referenced font file exists and is WOFF2', () => {
    const paths = [...fonts.matchAll(/path:\s*['"]([^'"]+)['"]/g)].map((m) => m[1])
    assert.equal(paths.length, 4, `expected 4 font files, found ${paths.length}`)
    for (const p of paths) {
      const abs = path.resolve(path.join(ROOT, 'app'), p)
      assert.ok(fs.existsSync(abs), `font file missing: ${p}`)
      assert.equal(fs.readFileSync(abs).subarray(0, 4).toString('ascii'), 'wOF2', `${p} is not WOFF2`)
    }
  })

  test('exactly one localFont( call per family (2 total)', () => {
    assert.equal((fonts.match(/localFont\(/g) || []).length, 2, 'expected 2 localFont( calls')
    for (const fam of ['sans', 'serif']) {
      assert.equal((fonts.match(new RegExp(`export const ${fam}\\s*=\\s*localFont\\(`, 'g')) || []).length, 1, `${fam}: expected one localFont call`)
    }
  })

  test("serif call sets adjustFontFallback: 'Times New Roman'", () => {
    const serifCall = fonts.slice(fonts.indexOf('export const serif'))
    assert.match(serifCall, /adjustFontFallback:\s*['"]Times New Roman['"]/)
  })
})

// ---------------------------------------------------------------- Head / about / PWA
describe('Head, about metadata, PWA', () => {
  test('Head.tsx has no name="viewport" (B6)', () => {
    assert.ok(!/name=["']viewport["']/.test(read('app/components/Head.tsx')), 'Head.tsx declares a viewport meta')
  })

  test('about page exports metadata with a title (B43)', () => {
    const about = read('app/about/page.tsx')
    assert.match(about, /export\s+const\s+metadata\b/, 'about/page.tsx must export const metadata')
    assert.match(about, /metadata[^=]*=\s*\{[\s\S]*?title\s*:\s*["'`][^"'`]+["'`]/, 'about metadata needs a title')
  })

  test('package.json drops next-pwa and pins @serwist/next and serwist exactly', () => {
    const pkg = JSON.parse(read('package.json'))
    const deps = { ...pkg.dependencies, ...pkg.devDependencies }
    assert.ok(!('next-pwa' in deps), 'next-pwa must not be a dependency')
    for (const name of ['@serwist/next', 'serwist']) {
      assert.match(String(deps[name]), /^\d+\.\d+\.\d+$/, `${name} must be pinned exactly, got ${deps[name]}`)
    }
  })

  test('next.config.js wraps with withSerwist using swSrc app/sw.ts', () => {
    const cfg = read('next.config.js')
    assert.match(cfg, /withSerwist/, 'withSerwist missing')
    assert.match(cfg, /swSrc\s*:\s*['"]app\/sw\.ts['"]/, "swSrc must be 'app/sw.ts'")
    assert.ok(!/next-pwa/.test(cfg), 'next.config.js still references next-pwa')
  })

  test('app/sw.ts lists the 11 cache names', () => {
    const names = [...read('app/sw.ts').matchAll(/cacheName:\s*["']([^"']+)["']/g)].map((m) => m[1]).sort()
    assert.deepEqual(names, [
      'cross-origin', 'google-fonts', 'next-data', 'others', 'pages', 'pages-rsc', 'static-data-assets',
      'static-font-assets', 'static-image-assets', 'static-js-assets', 'static-style-assets',
    ])
  })
})

// ---------------------------------------------------------------- Source guards helpers
function callText(src, startIdx) {
  // returns the balanced-parenthesis text of the call whose '(' is the first one at/after startIdx
  const open = src.indexOf('(', startIdx)
  let depth = 0
  for (let i = open; i < src.length; i++) {
    if (src[i] === '(') depth++
    else if (src[i] === ')' && --depth === 0) return src.slice(startIdx, i + 1)
  }
  throw new Error('unbalanced call')
}
const useEffectCalls = (src) =>
  [...src.matchAll(/useEffect\(/g)].map((m) => callText(src, m.index))

// ---------------------------------------------------------------- Nav / Logo / ScrollToTop (tasks 11, B13, B16, B17)
describe('Nav, Logo and ScrollToTop guards', () => {
  const nav = read('app/components/NavLinks.tsx')
  const header = read('app/components/Header.tsx')
  const logo = read('app/components/Logo.tsx')
  const stt = read('app/components/ScrollToTop.tsx')

  test('B13: a <noscript> fallback exists in NavLinks or Header', () => {
    assert.ok(/<noscript>/.test(nav) || /<noscript>/.test(header), 'no <noscript> fallback')
  })

  test('B13: noscript CSS puts the mobile panel in flow (position:static)', () => {
    const m = nav.match(/<noscript>([\s\S]*?)<\/noscript>/)
    assert.ok(m, '<noscript> block not found in NavLinks.tsx')
    assert.match(m[1], /#mobile-menu\{[^}]*position:static/, 'noscript CSS must set #mobile-menu{position:static}')
  })

  test('B13: every #id in the noscript CSS is rendered as an id attribute in Header/NavLinks', () => {
    const m = nav.match(/<noscript>([\s\S]*?)<\/noscript>/)
    assert.ok(m, '<noscript> block not found in NavLinks.tsx')
    const ids = [...new Set([...m[1].matchAll(/#([A-Za-z][\w-]*)/g)].map((x) => x[1]))]
    assert.ok(ids.length >= 4, `expected at least 4 #id selectors in noscript CSS, found ${ids.length}: ${ids.join(', ')}`)
    const rendered = header + '\n' + nav
    for (const id of ids) {
      const re = new RegExp(`\\bid=(?:"${id}"|\\{\\s*['"]${id}['"]\\s*\\})`)
      assert.ok(re.test(rendered), `noscript CSS targets #${id} but no id="${id}" is rendered in Header.tsx or NavLinks.tsx`)
    }
  })

  test('Logo tagline uses text-xs and not 0.65rem', () => {
    assert.match(logo, /text-xs[^"]*uppercase[^"]*">\s*Appointed Times/, 'tagline must use text-xs')
    assert.ok(!logo.includes('0.65rem'), 'Logo.tsx still contains 0.65rem')
  })

  test('desktop nav links have horizontal padding', () => {
    const desktop = nav.slice(nav.indexOf('{/* Desktop */}'), nav.indexOf('{/* Mobile */}'))
    assert.ok(desktop.length > 0, 'desktop section not found')
    assert.match(desktop, /className=\{`[^`]*\bpx-\d/, 'desktop link classes need px-*')
  })

  test('ScrollToTop uses calc() with safe-area-inset-bottom and no pb-[env(', () => {
    assert.match(stt, /calc\([^)]*safe-area-inset-bottom/, 'safe-area-inset-bottom must sit inside calc(')
    assert.ok(!stt.includes('pb-[env('), 'ScrollToTop uses pb-[env(')
  })

  test('B17: ScrollToTop class string has bottom-[calc(1.5rem+env(safe-area-inset-bottom))]', () => {
    assert.ok(stt.includes('bottom-[calc(1.5rem+env(safe-area-inset-bottom))]'), 'bottom offset class missing')
  })

  test('no useEffect keyed on [pathname] calls setOpen', () => {
    const calls = useEffectCalls(nav)
    assert.ok(calls.length >= 1, 'expected at least one useEffect in NavLinks.tsx')
    for (const c of calls) {
      const deps = c.match(/\[([^\]]*)\]\s*\)$/)
      const keyedOnPathname = deps && /\bpathname\b/.test(deps[1])
      assert.ok(!(keyedOnPathname && /setOpen\(/.test(c)), 'useEffect keyed on pathname calls setOpen')
    }
  })

  test('B16: open resets during render when pathname changes, outside any useEffect', () => {
    assert.match(nav, /\[lastPathname,\s*setLastPathname\]\s*=\s*useState\(pathname\)/, 'lastPathname state missing')
    const m = nav.match(/if\s*\(\s*pathname\s*!==\s*lastPathname\s*\)\s*\{([\s\S]*?)\n\s*\}/)
    assert.ok(m, 'render-time `if (pathname !== lastPathname)` block not found')
    assert.match(m[1], /setOpen\(false\)/, 'block must call setOpen(false)')
    assert.match(m[1], /setLastPathname\(pathname\)/, 'block must update lastPathname')
    for (const c of useEffectCalls(nav)) {
      assert.ok(!/setLastPathname/.test(c), 'lastPathname reset must not live inside useEffect')
    }
  })
})

// ---------------------------------------------------------------- QA fixes: offline caching (09a-09d), nav isActive (11a)
// Loads the REAL exported isActive from NavLinks.tsx; React/next modules are stubbed (only isActive runs).
function loadIsActive() {
  const mod = { exports: {} }
  const stub = new Proxy({}, { get: () => () => null })
  const req = (id) => {
    if (id === 'react' || id === 'react/jsx-runtime' || id === 'next/link' || id === 'next/navigation' || id === './ThemeToggle' || id === './search/SearchTrigger') return stub
    throw new Error(`unexpected require("${id}") from NavLinks.tsx`)
  }
  const rel = 'app/components/NavLinks.tsx'
  const js = TS.transpileModule(read(rel), {
    fileName: rel,
    compilerOptions: { module: TS.ModuleKind.CommonJS, target: TS.ScriptTarget.ES2019, jsx: TS.JsxEmit.ReactJSX },
  }).outputText
  new vm.Script(`(function (exports, require, module) {${js}\n})`, { filename: rel })
    .runInThisContext()(mod.exports, req, mod)
  return mod.exports.isActive
}

// Balanced-call text for the `self.addEventListener(` call containing `marker` (or null).
function listenerBlock(src, header) {
  const i = src.indexOf(header)
  return i === -1 ? null : callText(src, i)
}

describe('QA fixes: offline caching and nav active state', () => {
  const sw = read('app/sw.ts')
  const cfg = read('next.config.js')
  const navSrc = read('app/components/NavLinks.tsx')
  // The NetworkFirst handler call whose cacheName is exactly "pages".
  const pagesMatch = sw.match(/new NetworkFirst\(\{\s*cacheName:\s*"pages"/)
  const pagesIdx = pagesMatch ? pagesMatch.index : -1
  const pagesBlock = pagesIdx === -1 ? '' : callText(sw, pagesIdx)

  test('PWA: same-origin navigation rule with cacheName "pages" precedes the catch-all', () => {
    assert.ok(pagesIdx !== -1, 'NetworkFirst with cacheName exactly "pages" not found')
    const ruleStart = sw.lastIndexOf('matcher:', pagesIdx)
    const matcher = sw.slice(ruleStart, pagesIdx)
    assert.match(matcher, /=>\s*sameOrigin\s*&&\s*request\.mode\s*===\s*"navigate"\s*,/, 'pages rule matcher must be same-origin navigate')
    const othersIdx = sw.search(/cacheName:\s*"others"/)
    assert.ok(othersIdx !== -1, 'catch-all "others" rule missing')
    assert.ok(pagesIdx < othersIdx, 'navigation rule must come BEFORE the catch-all')
  })

  test('PWA: _rsc rule uses pages-rsc; catch-all others is same-origin only; cross-origin cache exists', () => {
    const rsc = sw.match(/matcher:[^\n]*_rsc[^\n]*\n\s*handler:[^\n]*cacheName:\s*"([^"]+)"/)
    assert.ok(rsc, '_rsc rule not found')
    assert.equal(rsc[1], 'pages-rsc')
    const oi = sw.search(/cacheName:\s*"others"/)
    const others = sw.slice(sw.lastIndexOf('matcher:', oi), oi)
    assert.match(others, /matcher:\s*\(\{\s*sameOrigin\s*\}\)\s*=>\s*sameOrigin\s*,/, 'others matcher must be sameOrigin only')
    assert.ok(!/!sameOrigin/.test(others), 'others matcher must not match cross-origin')
    const ci = sw.search(/cacheName:\s*"cross-origin"/)
    assert.ok(ci !== -1, 'cross-origin cache missing')
    assert.match(sw.slice(sw.lastIndexOf('matcher:', ci), ci), /!sameOrigin/, 'cross-origin rule must match !sameOrigin')
  })

  test('config: next.config.js passes cacheOnNavigation: true and reloadOnOnline: false to @serwist/next', () => {
    const call = callText(cfg, cfg.indexOf(".default(")).replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '')
    assert.match(call, /cacheOnNavigation\s*:\s*true\b/, 'cacheOnNavigation: true missing')
    assert.match(call, /reloadOnOnline\s*:\s*false\b/, 'reloadOnOnline: false missing')
  })

  test('durability: pages rule ExpirationPlugin has maxAgeFrom "last-used"', () => {
    assert.ok(pagesBlock, 'pages rule block not found')
    const exp = pagesBlock.match(/new ExpirationPlugin\(\{[^}]*\}\)/)
    assert.ok(exp, 'ExpirationPlugin missing from pages rule')
    assert.match(exp[0], /maxAgeFrom\s*:\s*["']last-used["']/)
  })

  test('deploy: pages rule has a cachedResponseWillBeUsed plugin that rebuilds redirected responses', () => {
    assert.ok(pagesBlock, 'pages rule block not found')
    const pb = pagesBlock.replace(/\/\/.*$/gm, ''); const i = pb.search(/\bcachedResponseWillBeUsed\s*:/)
    assert.ok(i !== -1, 'cachedResponseWillBeUsed missing from pages rule')
    const body = pb.slice(i)
    assert.match(body, /\.redirected/, 'must test cachedResponse.redirected')
    assert.match(body, /new Response\(/, 'must rebuild the response')
  })

  test('deploy: pages-refresh activate listener re-fetches "pages", has no waitUntil, bounds fetches by AbortSignal.timeout', () => {
    const l = listenerBlock(sw, 'self.addEventListener("activate", () => { // pages-refresh')
    assert.ok(l, 'pages-refresh activate listener not found')
    assert.match(l, /caches\.open\("pages"\)/, 'must open the pages cache')
    assert.match(l, /cache\.keys\(\)/, 'must enumerate cached pages')
    assert.match(l, /fetch\(/, 'must re-fetch')
    assert.match(l, /AbortSignal\.timeout\(/, 'fetches must be bounded by AbortSignal.timeout')
    assert.ok(l.includes('typeof AbortSignal.timeout === "function"'), 'AbortSignal.timeout must be feature-guarded for older browsers')
    assert.ok(!/waitUntil/.test(l), 'pages-refresh must be fire-and-forget (no waitUntil)')
  })

  test('deploy: install warm of "/" is bounded by Promise.race', () => {
    const l = listenerBlock(sw, 'self.addEventListener("install"')
    assert.ok(l, 'install listener not found')
    assert.match(l, /caches\.open\("pages"\)[\s\S]*c\.add\("\/"\)/, 'must warm "/" into pages')
    const ri = l.indexOf('Promise.race('); assert.ok(ri >= 0, 'warm must use Promise.race'); assert.match(callText(l, ri), /setTimeout\(/, 'warm must be bounded by a timer inside Promise.race')
  })

  test('isActive (real NavLinks export): normalises .html and trailing slash, matches sub-paths', () => {
    const isActive = loadIsActive()
    assert.equal(typeof isActive, 'function')
    assert.equal(isActive('/tags.html', '/tags'), true)
    assert.equal(isActive('/tags/', '/tags'), true)
    assert.equal(isActive('/tags/bible-study', '/tags'), true)
    assert.equal(isActive('/index.html', '/about'), false)
    assert.equal(isActive('/about', '/tags'), false)
    assert.equal(isActive('/tagsfoo', '/tags'), false)
  })

  test('structure: desktop indicator span is always rendered, not gated on {active && <span', () => {
    assert.ok(!/\{\s*active\s*&&\s*<span/.test(navSrc), 'indicator span must not be conditionally rendered')
    assert.ok(!/\{\s*active\s*\?\s*\(?\s*<span/.test(navSrc), 'indicator span must not be ternary-gated on active')
    const desktop = navSrc.slice(navSrc.indexOf('{/* Desktop */}'), navSrc.indexOf('{/* Mobile */}'))
    assert.match(desktop, /<span\s+aria-hidden="true"/, 'desktop indicator span missing')
  })
})

// ---------------------------------------------------------------- Content pages (task 12)
describe('Content page guards', () => {
  test('PostLicense link has no hover:underline + underline combo', () => {
    const lic = read('app/components/PostLicense.tsx')
    assert.ok(!/hover:underline\s+underline|underline\s+hover:underline/.test(lic), 'PostLicense has hover:underline underline')
  })
  test('TagChip label has capitalize', () => {
    assert.match(read('app/components/TagChip.tsx'), /className=\{`[^`]*\bcapitalize\b/)
  })
  test('search page renders PageHero (serif heading)', () => {
    assert.match(read('app/search/page.tsx'), /<PageHero\b/)
  })
  test('both tag pages render ClientRedirect to /search and declare robots index: false', () => {
    const index = read('app/tags/page.tsx')
    const detail = read('app/tags/[tag]/page.tsx')
    assert.match(index, /<ClientRedirect\s+to="\/search"\s*\/>/)
    assert.match(detail, /<ClientRedirect\s+to=\{[^}]*\/search\?tag=/)
    for (const src of [index, detail]) assert.match(src, /robots\s*:\s*\{\s*index\s*:\s*false/)
  })
  test('PostsService wraps getPostContent in cache(', () => {
    assert.match(read('app/components/PostsService.ts'), /export\s+const\s+getPostContent\s*=\s*cache\(/)
  })
  test('post page does not re-parse tags with `tags || `', () => {
    assert.ok(!/tags\s*\|\|\s/.test(read('app/posts/[slug]/page.tsx')), 'post page re-parses tags')
  })
})

// ---------------------------------------------------------------- Global CSS (task 10)
describe('globals.css guards', () => {
  const css = read('styles/globals.css')
  test('no html.dark selector', () => {
    assert.ok(!/html\.dark/.test(css), 'globals.css contains html.dark')
  })
  test('defines --tw-prose-kbd and --tw-prose-kbd-shadows', () => {
    assert.match(css, /--tw-prose-kbd\s*:/)
    assert.match(css, /--tw-prose-kbd-shadows\s*:/)
  })
  test('.btn transition includes filter', () => {
    const m = css.match(/\.btn\s*\{([^}]*)\}/)
    assert.ok(m, '.btn block not found')
    assert.match(m[1], /transition-\[[^\]]*\bfilter\b[^\]]*\]/, '.btn transition must include filter')
  })
  test('a.card:focus-visible rule exists', () => {
    assert.match(css, /a\.card:focus-visible\s*\{/)
  })
  test('base layer styles code/kbd/pre outside .prose', () => {
    const start = css.indexOf('@layer base')
    const end = css.indexOf('@layer components')
    assert.ok(start >= 0 && end > start, 'could not locate @layer base')
    assert.match(css.slice(start, end), /code,\s*kbd,\s*pre\)[^{]*:not\(\.prose \*\)/, 'base code/kbd/pre rule missing')
  })
})

// ---------------------------------------------------------------- Shared-cache no-mutation (evaluator #93)
describe('Shared cache is never mutated', () => {
  const MUTATORS = 'sort|reverse|splice|push|shift|pop|unshift'
  const GETTERS = 'getPostMetadata|getPostsByTag|getAllTags'
  function walkSrc(dir, out = []) {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      const p = path.join(dir, e.name)
      if (e.isDirectory()) walkSrc(p, out)
      else if (/\.(ts|tsx)$/.test(e.name)) out.push(p)
    }
    return out
  }
  test('no app/ consumer calls an in-place mutator on a service result', () => {
    const files = walkSrc(path.join(ROOT, 'app')).filter((f) => !f.endsWith('PostsService.ts'))
    const consumers = files.filter((f) => new RegExp(GETTERS).test(fs.readFileSync(f, 'utf8')))
    // tag pages became redirect stubs (offline-search task 05)
    assert.ok(consumers.length >= 2, `expected >= 2 consumer files, found ${consumers.length}`)
    const hits = []
    for (const f of files) {
      const src = fs.readFileSync(f, 'utf8')
      const rel = path.relative(ROOT, f)
      const direct = new RegExp(`\\b(?:${GETTERS})\\([^)]*\\)\\s*\\.(?:${MUTATORS})\\(`, 'g')
      for (const m of src.matchAll(direct)) hits.push(`${rel}: ${m[0]}`)
      const vars = [...src.matchAll(new RegExp(`(?:const|let|var)\\s+(\\w+)\\s*=\\s*(?:await\\s+)?(?:${GETTERS})\\(`, 'g'))].map((m) => m[1])
      for (const v of vars) {
        const re = new RegExp(`\\b${v}\\s*\\.\\s*(?:${MUTATORS})\\(`, 'g')
        for (const m of src.matchAll(re)) hits.push(`${rel}: ${m[0]}`)
      }
    }
    assert.deepEqual(hits, [], 'in-place mutation of shared cached data:\n' + hits.join('\n'))
  })
})

// ---------------------------------------------------------------- Icon script (task 13)
describe('generate-pwa-icons.js guards', () => {
  const script = read('scripts/generate-pwa-icons.js')
  test('has no Math.round', () => {
    assert.ok(!/Math\.round/.test(script), 'Math.round present')
  })
  test('counts fill replacements and throws on 0', () => {
    assert.match(script, /replaced\s*\+=\s*1/, 'replacement counter missing')
    assert.match(script, /if\s*\(\s*replaced\s*===\s*0\s*\)\s*\{\s*throw\s+new\s+Error/, 'must throw when replaced === 0')
  })
  test('applies the stroke only to the 16 and 32 frames', () => {
    assert.match(script, /BOLD_SIZES\s*=\s*\[\s*16\s*,\s*32\s*\]/, 'BOLD_SIZES must be exactly [16, 32]')
    assert.match(script, /renderIcon\(svg,\s*size,\s*FAVICON_FRACTION,\s*BOLD_SIZES\.includes\(size\)\)/, 'ICO frames must gate bold on BOLD_SIZES')
    assert.ok(!/renderIcon\(svg,\s*size,\s*fraction\s*,/.test(script), 'PNG targets must not pass a bold argument')
  })
})

// ---------------------------------------------------------------- QA #155
describe('QA #155: route titles and post image links', () => {
  test('tag page exports generateMetadata returning a title', () => {
    const src = read('app/tags/[tag]/page.tsx')
    assert.match(src, /export\s+(async\s+)?function\s+generateMetadata\b/, 'tag page must export generateMetadata')
    assert.match(src, /generateMetadata[\s\S]*?return\s*\{[\s\S]*?title\s*:/, 'generateMetadata must return a title')
  })

  test('photos page exports metadata with a title', () => {
    const photos = read('app/photos/page.tsx')
    assert.match(photos, /export\s+const\s+metadata\b/, 'photos/page.tsx must export const metadata')
    assert.match(photos, /metadata[^=]*=\s*\{[\s\S]*?title\s*:\s*["'`][^"'`]+["'`]/, 'photos metadata needs a title')
  })

  test('no post contains a protocol-relative link or image target', () => {
    const dir = path.join(ROOT, 'posts')
    const bad = []
    for (const f of fs.readdirSync(dir).filter((n) => n.endsWith('.md'))) {
      const txt = read(path.join('posts', f))
      if (txt.includes('](//') || txt.includes('src="//')) bad.push(f)
    }
    assert.deepEqual(bad, [], `protocol-relative targets in: ${bad.join(', ')}`)
  })
})

// ---------------------------------------------------------------- audit #170
describe('audit #170: social metadata + 11b/12a-c2 guards', () => {
  const stripLineComments = (s) => s.replace(/^\s*\/\/.*$/gm, '').replace(/\s\/\/.*$/gm, '')

  test('Head.tsx emits no og: meta tags (per-page values come from the metadata API)', () => {
    assert.ok(!/property=["']og:/.test(stripLineComments(read('app/components/Head.tsx'))), 'Head.tsx contains property="og:')
  })

  test('layout metadata has metadataBase, openGraph with images and no title, and twitter', () => {
    const layout = stripLineComments(read('app/layout.tsx'))
    const start = layout.search(/export\s+const\s+metadata\b/)
    assert.ok(start !== -1, 'metadata export not found')
    const open = layout.indexOf('{', layout.indexOf('=', start))
    let depth = 0
    let end = -1
    for (let i = open; i < layout.length; i++) {
      if (layout[i] === '{') depth++
      else if (layout[i] === '}' && --depth === 0) { end = i; break }
    }
    assert.ok(end > open, 'unbalanced metadata object')
    const meta = layout.slice(open, end + 1)
    assert.match(meta, /\bmetadataBase\s*:\s*new URL\(/, 'metadataBase missing')
    assert.match(meta, /\btwitter\s*:\s*\{/, 'twitter missing')
    const og = meta.match(/\bopenGraph\s*:\s*\{/)
    assert.ok(og, 'openGraph missing')
    const ogOpen = og.index + og[0].length - 1
    let d = 0
    let ogEnd = -1
    for (let i = ogOpen; i < meta.length; i++) {
      if (meta[i] === '{') d++
      else if (meta[i] === '}' && --d === 0) { ogEnd = i; break }
    }
    const ogText = meta.slice(ogOpen, ogEnd + 1)
    assert.match(ogText, /\bimages\s*:/, 'openGraph.images missing')
    assert.ok(!/\btitle\s*:/.test(ogText), 'openGraph must not set title (inherited per page)')
    assert.ok(!/\bdescription\s*:/.test(ogText), 'openGraph must not set description (inherited per page)')
  })

  test('11b: NavLinks close() focuses buttonRef before setOpen(false)', () => {
    const nav = stripLineComments(read('app/components/NavLinks.tsx'))
    const i = nav.indexOf('const close = useCallback(')
    assert.ok(i !== -1, 'close useCallback not found')
    const call = callText(nav, nav.indexOf('useCallback(', i))
    const f = call.search(/buttonRef\.current\?\.focus\(\)/)
    const s = call.search(/setOpen\(false\)/)
    assert.ok(f !== -1, 'close must focus buttonRef')
    assert.ok(s !== -1, 'close must call setOpen(false)')
    assert.ok(f < s, 'close must focus buttonRef before setOpen(false)')
  })

  test('12a-c2: tag generateMetadata upper-cases word starts', () => {
    const src = stripLineComments(read('app/tags/[tag]/page.tsx'))
    const i = src.search(/export\s+(async\s+)?function\s+generateMetadata\b/)
    assert.ok(i !== -1, 'generateMetadata not found')
    const rest = src.slice(i + 1)
    const nextExport = rest.search(/\nexport\s/)
    const gm = nextExport === -1 ? src.slice(i) : src.slice(i, i + 1 + nextExport)
    assert.match(gm, /toUpperCase\(/, 'generateMetadata must call toUpperCase')
  })
})
