'use strict'
// Guard: no file reachable from a "use client" module under app/ may contain a regex lookbehind literal `(?<`
// (unsupported in older Safari, a parse-time SyntaxError that blanks the page). Walks relative imports transitively
// (static, side-effect, re-export, dynamic), skips type-only edges, ignores bare specifiers. Read-only; no network.
// Run: node --test scripts/browser-regex-guard.test.js
const { test, describe } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')

const ROOT = path.resolve(__dirname, '..')
const EXTS = ['.ts', '.tsx', '.mjs', '.js']
const SOURCE_RE = /\.(ts|tsx|js|mjs)$/
const NEEDLE = '(?<'

// ---- pure functions over an injectable file map: { 'posix/rel/path': 'source text' } ----

// True when the first statement is a "use client" directive (comments/blank lines before it are allowed).
function isClientFile(text) {
  let s = text.replace(/^﻿/, '')
  for (;;) {
    s = s.replace(/^\s+/, '')
    if (s.startsWith('//')) s = s.replace(/^\/\/[^\n]*/, '')
    else if (s.startsWith('/*')) {
      const end = s.indexOf('*/')
      if (end < 0) return false
      s = s.slice(end + 2)
    } else break
  }
  return /^(['"])use client\1/.test(s)
}

// Relative specifiers imported by a file, skipping `import type` / `export type` statements.
function relativeSpecifiers(text) {
  const specs = new Set()
  const add = (spec) => {
    if (spec.startsWith('./') || spec.startsWith('../')) specs.add(spec)
  }
  const stmt = /(?:^|[\n;])\s*(import|export)\s+(type\s+)?([^'"`;=]*?)\bfrom\s*(['"])([^'"\n]+)\4/g
  let m
  while ((m = stmt.exec(text))) {
    if (m[2]) continue
    add(m[5])
  }
  const side = /(?:^|[\n;])\s*import\s*(['"])([^'"\n]+)\1/g
  while ((m = side.exec(text))) add(m[2])
  const dyn = /\bimport\s*\(\s*(['"])([^'"\n]+)\1\s*\)/g
  while ((m = dyn.exec(text))) add(m[2])
  return [...specs]
}

function resolveSpecifier(fromFile, spec, files) {
  const base = path.posix.normalize(path.posix.join(path.posix.dirname(fromFile), spec))
  const candidates = [base, ...EXTS.map((e) => base + e), ...EXTS.map((e) => `${base}/index${e}`)]
  return candidates.find((c) => Object.prototype.hasOwnProperty.call(files, c)) ?? null
}

// Breadth-first walk from every client root. Returns the chain (root ... file) per reachable file.
function scan(files) {
  const roots = Object.keys(files).filter((f) => f.startsWith('app/') && SOURCE_RE.test(f) && isClientFile(files[f]))
  const chains = new Map()
  const unresolved = []
  const queue = []
  for (const r of roots) {
    chains.set(r, [r])
    queue.push(r)
  }
  while (queue.length) {
    const file = queue.shift()
    for (const spec of relativeSpecifiers(files[file])) {
      const target = resolveSpecifier(file, spec, files)
      if (!target) {
        unresolved.push({ file, spec, chain: chains.get(file) })
        continue
      }
      if (!chains.has(target)) {
        chains.set(target, [...chains.get(file), target])
        queue.push(target)
      }
    }
  }
  const violations = [...chains.keys()].filter((f) => files[f].includes(NEEDLE)).map((f) => ({ file: f, chain: chains.get(f) }))
  return { roots, reachable: new Set(chains.keys()), violations, unresolved }
}

const describeViolations = (r) =>
  [
    ...r.violations.map((v) => `lookbehind "${NEEDLE}" in ${v.file}\n    chain: ${v.chain.join(' -> ')}`),
    ...r.unresolved.map((u) => `unresolvable import "${u.spec}" in ${u.file}\n    chain: ${u.chain.join(' -> ')}`),
  ].join('\n  ')

// ---- real filesystem loader (app/ plus any file reachable outside it, e.g. api/src/shared/contract.mjs) ----
function loadRepoFiles() {
  const files = {}
  const walk = (dir) => {
    for (const entry of fs.readdirSync(path.join(ROOT, dir), { withFileTypes: true })) {
      if (entry.name === 'node_modules' || entry.name === '.next' || entry.name === 'out') continue
      const rel = `${dir}/${entry.name}`
      if (entry.isDirectory()) walk(rel)
      else if (SOURCE_RE.test(entry.name)) files[rel] = fs.readFileSync(path.join(ROOT, rel), 'utf8')
    }
  }
  walk('app')
  // Pull in files reached from outside app/ lazily: iterate until no new relative target is missing.
  let grew = true
  while (grew) {
    grew = false
    for (const [file, text] of Object.entries(files)) {
      for (const spec of relativeSpecifiers(text)) {
        const base = path.posix.normalize(path.posix.join(path.posix.dirname(file), spec))
        if (base.startsWith('..') || resolveSpecifier(file, spec, files)) continue
        for (const c of [base, ...EXTS.map((e) => base + e), ...EXTS.map((e) => `${base}/index${e}`)]) {
          const abs = path.join(ROOT, c)
          if (fs.existsSync(abs) && fs.statSync(abs).isFile()) {
            files[c] = fs.readFileSync(abs, 'utf8')
            grew = true
            break
          }
        }
      }
    }
  }
  return files
}

describe('browser regex guard (real repo)', () => {
  const result = scan(loadRepoFiles())

  test('anti-vacuity: finds the client roots and crosses directories', () => {
    assert.ok(result.roots.length >= 15, `only ${result.roots.length} client roots found`)
    for (const f of ['app/components/feasts/UpcomingFeasts.tsx', 'app/lib/feasts/calendar.mjs', 'api/src/shared/contract.mjs']) {
      assert.ok(result.reachable.has(f), `${f} should be reachable from a client root`)
    }
    assert.ok(!result.reachable.has('app/lib/scripture/scripture.mjs'), 'scripture.mjs must not reach the browser')
  })

  test('no relative import from a client root is unresolvable', () => {
    assert.equal(result.unresolved.length, 0, `\n  ${describeViolations({ violations: [], unresolved: result.unresolved })}`)
  })

  test('no file reachable from a "use client" module contains a lookbehind', () => {
    assert.equal(result.violations.length, 0, `\n  ${describeViolations({ violations: result.violations, unresolved: [] })}`)
  })
})

describe('browser regex guard (self-test on an in-memory graph)', () => {
  const lookbehind = 'export const re = /(?<!x)y/\n'

  test('client root -> relative import -> lookbehind yields one violation with the chain', () => {
    const files = {
      'app/components/Root.tsx': '"use client"\nimport { re } from "../lib/bad.mjs"\n',
      'app/lib/bad.mjs': lookbehind,
    }
    const r = scan(files)
    assert.deepEqual(r.roots, ['app/components/Root.tsx'])
    assert.deepEqual(r.violations, [{ file: 'app/lib/bad.mjs', chain: ['app/components/Root.tsx', 'app/lib/bad.mjs'] }])
    assert.match(describeViolations(r), /app\/lib\/bad\.mjs[\s\S]*app\/components\/Root\.tsx -> app\/lib\/bad\.mjs/)
  })

  test('transitive chains, side-effect, re-export and dynamic imports are followed', () => {
    const files = {
      'app/a/Root.ts': "// header\n/* block */\n'use client'\nimport './mid.js'\n",
      'app/a/mid.js': "export * from '../b/leaf'\n",
      'app/b/leaf.ts': "export const f = () => import('../c/deep.mjs')\n",
      'app/c/deep.mjs': lookbehind,
    }
    const r = scan(files)
    assert.deepEqual(r.violations.map((v) => v.chain), [['app/a/Root.ts', 'app/a/mid.js', 'app/b/leaf.ts', 'app/c/deep.mjs']])
  })

  test('import type / export type edges to a lookbehind file yield no violation', () => {
    const files = {
      'app/Root.tsx': '"use client"\nimport type { X } from "./bad.mjs"\nexport type { Y } from "./bad.mjs"\n',
      'app/bad.mjs': lookbehind,
    }
    const r = scan(files)
    assert.equal(r.violations.length, 0)
    assert.ok(!r.reachable.has('app/bad.mjs'))
  })

  test('a type alias declaration does not hide a following value import or re-export', () => {
    const bad = '/(?<!x)y/'
    const cases = [
      ["'use client'\nexport type P = number\nimport { re } from './bad.mjs'\n", 'app/RootA.ts'],
      ["'use client'\nexport type Q = string\nexport { re } from './bad.mjs'\n", 'app/RootB.ts'],
    ]
    for (const [src, root] of cases) {
      const r = scan({ [root]: src, 'app/bad.mjs': `export const re = ${bad}\n` })
      assert.deepEqual(r.violations, [{ file: 'app/bad.mjs', chain: [root, 'app/bad.mjs'] }], root)
    }
  })

  test('a lookbehind file not reachable from any client root is ignored; non-client roots are not roots', () => {
    const files = {
      'app/page.tsx': 'import { re } from "./bad.mjs"\n',
      'app/bad.mjs': lookbehind,
    }
    const r = scan(files)
    assert.equal(r.roots.length, 0)
    assert.equal(r.violations.length, 0)
  })

  test('bare specifiers are ignored and directory index resolution works', () => {
    const files = {
      'app/Root.tsx': '"use client"\nimport React from "react"\nimport { z } from "./lib"\n',
      'app/lib/index.ts': 'export const z = 1\n',
    }
    const r = scan(files)
    assert.equal(r.unresolved.length, 0)
    assert.ok(r.reachable.has('app/lib/index.ts'))
  })

  test('an unresolvable relative import is reported with its chain', () => {
    const files = { 'app/Root.tsx': '"use client"\nimport { q } from "./missing"\n' }
    const r = scan(files)
    assert.deepEqual(r.unresolved, [{ file: 'app/Root.tsx', spec: './missing', chain: ['app/Root.tsx'] }])
    assert.match(describeViolations(r), /unresolvable import "\.\/missing" in app\/Root\.tsx/)
  })
})
