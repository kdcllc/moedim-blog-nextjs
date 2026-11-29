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
      assert.equal(r.dark, resolved === 'dark', 'dark class')
      assert.equal(r.attrs['data-theme'], resolved)
      assert.equal(r.attrs['data-theme-mode'], mode)
      assert.equal(r.style.colorScheme, resolved)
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
    }
    vm.runInNewContext(src, {
      window: { localStorage: { getItem: () => 'light' } },
      document,
    })
    assert.equal(classes.has('dark'), false)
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
    assert.ok(!/logo\.png/.test(read('app/components/Logo.tsx')))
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
    assert.match(layout, /export\s+const\s+metadata\b/)
    assert.match(layout, /template\s*:\s*["'`][^"'`]*%s[^"'`]*["'`]/)
  })
})

// ---------------------------------------------------------------- Icons & manifest
function pngSize(rel) {
  const b = readBin(rel)
  assert.equal(b.subarray(0, 8).toString('hex'), '89504e470d0a1a0a', `${rel} is not a PNG`)
  assert.equal(b.subarray(12, 16).toString('ascii'), 'IHDR')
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

  test('TagChip imports tagToSlug and has no inline slug chain', () => {
    const chip = read('app/components/TagChip.tsx')
    assert.match(chip, /import\s*\{[^}]*\btagToSlug\b[^}]*\}\s*from\s*["']\.\/PostsService["']/)
    assert.ok(!chip.includes('replace(/[^a-z0-9]+/'), 'TagChip duplicates slug logic')
  })

  test('PostsService declares export const tagToSlug', () => {
    assert.match(service, /export\s+const\s+tagToSlug\b/)
  })

  test('every tag in posts/*.md slugifies to a valid non-empty slug', () => {
    const m = service.match(/export\s+const\s+tagToSlug\s*=\s*\(([^)]*)\)\s*(?::\s*string)?\s*=>\s*\{([\s\S]*?)\n\};?/)
    assert.ok(m, 'could not extract tagToSlug body')
    const params = m[1].split(',').map((p) => p.split(':')[0].trim()).join(', ')
    const fn = vm.runInNewContext(`(function (${params}) {${m[2]}\n})`)

    // gray-matter is resolved from the real repo so UI_THEME_ROOT copies need no node_modules
    const matter = require(path.resolve(__dirname, '..', 'node_modules', 'gray-matter'))
    const postsDir = path.join(ROOT, 'posts')
    const files = fs.readdirSync(postsDir).filter((f) => f.endsWith('.md'))
    assert.ok(files.length > 0, 'no posts found')
    const bad = []
    let tagCount = 0
    for (const f of files) {
      const data = matter(fs.readFileSync(path.join(postsDir, f), 'utf8')).data
      const raw = data.tags !== undefined ? data.tags : data.tag
      if (raw === undefined || raw === null) continue
      const tags = (Array.isArray(raw) ? raw : String(raw).split(',')).map((t) => String(t))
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

  test('extracted tagToSlug behaves as expected', () => {
    const m = service.match(/export\s+const\s+tagToSlug\s*=\s*\(([^)]*)\)\s*(?::\s*string)?\s*=>\s*\{([\s\S]*?)\n\};?/)
    const fn = vm.runInNewContext(`(function (tag) {${m[2]}\n})`)
    assert.equal(fn('  Hello, World! '), 'hello-world')
  })
})
