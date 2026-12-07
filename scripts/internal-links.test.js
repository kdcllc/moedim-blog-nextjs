'use strict'
// Guard for internal links in posts/*.md: canonical URLs have no trailing slash (a slash costs a 301 hop, GSC "Page with redirect"),
// and every /posts/<slug> link must point at an existing posts/<slug>.md. Offline, read-only.
// INTERNAL_LINKS_TEST_ROOT points at an alternate repo copy (used for mutation checks).
// Run: node --test scripts/internal-links.test.js
const { test } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')

const ROOT = process.env.INTERNAL_LINKS_TEST_ROOT ? path.resolve(process.env.INTERNAL_LINKS_TEST_ROOT) : path.resolve(__dirname, '..')
const postsDir = path.join(ROOT, 'posts')

const HOST = '(?:https?:\\/\\/(?:www\\.)?moedim\\.dev)?'
const HOST_PREFIX = /^https?:\/\/(?:www\.)?moedim\.dev/
// inline links, reference definitions, and raw HTML href attributes (double or single quoted)
const PATTERNS = [
  new RegExp(`\\]\\(\\s*(${HOST}\\/[^)\\s]*)`, 'g'),
  new RegExp(`^\\s{0,3}\\[[^\\]]+\\]:\\s*<?(${HOST}\\/[^>\\s]*)`, 'g'),
  new RegExp(`href\\s*=\\s*"(${HOST}\\/[^"\\s]*)"`, 'g'),
  new RegExp(`href\\s*=\\s*'(${HOST}\\/[^'\\s]*)'`, 'g'),
]

function internalLinks() {
  const out = []
  for (const file of fs.readdirSync(postsDir).filter((f) => f.endsWith('.md')).sort()) {
    fs.readFileSync(path.join(postsDir, file), 'utf8').split('\n').forEach((line, i) => {
      for (const m of PATTERNS.flatMap((re) => [...line.matchAll(re)])) {
        const target = m[1].replace(HOST_PREFIX, '')
        const pathname = target.replace(/[#?].*$/, '')
        out.push({ where: `posts/${file}:${i + 1}`, href: m[1], pathname })
      }
    })
  }
  return out
}

test('no internal link has a trailing slash', () => {
  const bad = internalLinks().filter((l) => l.pathname.length > 1 && l.pathname.endsWith('/')).map((l) => `${l.where}: "${l.href}" must not end with "/"`)
  assert.deepEqual(bad, [], `remove the trailing slash from internal links:\n${bad.join('\n')}`)
})

test('every internal /posts/<slug> link points at an existing post', () => {
  const bad = []
  for (const l of internalLinks()) {
    const m = /^\/posts\/([^/]+)\/?$/.exec(l.pathname)
    if (m && !fs.existsSync(path.join(postsDir, `${m[1]}.md`))) bad.push(`${l.where}: "${l.href}" has no posts/${m[1]}.md`)
  }
  assert.deepEqual(bad, [], `fix links to missing posts:\n${bad.join('\n')}`)
})
