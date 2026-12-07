'use strict'
// Tests for scripts/gen-swa-config.js (route builders, byte budget, main via child process against scratch roots),
// the committed base staticwebapp.config.json, and the postbuild / deploy wiring. Fully offline.
// Run: node --test scripts/swa-config.test.js
const { test, describe, after } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const { spawnSync } = require('node:child_process')

const ROOT = path.resolve(__dirname, '..')
const SCRIPT = path.join(ROOT, 'scripts', 'gen-swa-config.js')
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8')
const gen = require(SCRIPT)
const { buildRedirectRoutes, buildSwaConfig, routeKey, MAX_CONFIG_BYTES, SOFT_BUDGET_BYTES } = gen
const size = (v) => Buffer.byteLength(JSON.stringify(v), 'utf8')

describe('budget constants', () => {
  test('MAX_CONFIG_BYTES is 20480 and SOFT_BUDGET_BYTES is 19456', () => {
    assert.equal(MAX_CONFIG_BYTES, 20480)
    assert.equal(SOFT_BUDGET_BYTES, 19456)
  })
})

describe('buildRedirectRoutes', () => {
  test('no arguments gives empty tiers', () => {
    assert.deepEqual(buildRedirectRoutes(), { required: [], optional: [] })
  })
  test('required tier is /<slug>/ and /blog/<slug>/ per post, sorted, all 301', () => {
    const { required } = buildRedirectRoutes({ postSlugs: ['b', 'a'] })
    assert.deepEqual(required, [
      { route: '/a/', redirect: '/posts/a', statusCode: 301 },
      { route: '/blog/a/', redirect: '/posts/a', statusCode: 301 },
      { route: '/b/', redirect: '/posts/b', statusCode: 301 },
      { route: '/blog/b/', redirect: '/posts/b', statusCode: 301 },
    ])
  })
  test('optional tier lists tags (encoded) only; no slashless slug routes (SWA treats them as duplicates)', () => {
    const { optional } = buildRedirectRoutes({ postSlugs: ['p'], tagSlugs: ['a b', 'x&y'] })
    assert.deepEqual(optional, [
      { route: '/tags/a b', redirect: '/search?tag=a%20b', statusCode: 301 },
      { route: '/tags/x&y', redirect: '/search?tag=x%26y', statusCode: 301 },
    ])
  })
  test('no two generated routes collide under SWA normalization (trailing slash, case)', () => {
    const { required, optional } = buildRedirectRoutes({ postSlugs: ['a-jewish-kingdom', 'b'], tagSlugs: ['t'] })
    const keys = [...required, ...optional].map((r) => routeKey(r.route))
    assert.equal(new Set(keys).size, keys.length)
  })
  test('a reserved slug gets no root routes in either tier but keeps blog routes', () => {
    const { required, optional } = buildRedirectRoutes({ postSlugs: ['about', 'ok'], reserved: new Set(['about']) })
    const routes = [...required, ...optional].map((r) => r.route)
    assert.ok(!routes.includes('/about/'))
    assert.ok(!routes.includes('/about'))
    assert.ok(routes.includes('/blog/about/'))
    assert.ok(routes.includes('/ok/'))
  })
  test('every route has statusCode 301', () => {
    const { required, optional } = buildRedirectRoutes({ postSlugs: ['a', 'b'], tagSlugs: ['t'] })
    assert.ok(required.length + optional.length > 0)
    for (const r of [...required, ...optional]) assert.equal(r.statusCode, 301)
  })
})

describe('buildSwaConfig', () => {
  const red = (route) => ({ route, redirect: '/x', statusCode: 301 })
  test('base routes come first in order; duplicate generated routes are dropped; other keys preserved', () => {
    const base = { routes: [red('/one'), red('/two')], platform: { apiRuntime: 'node:22' } }
    const { config, dropped } = buildSwaConfig(base, { required: [red('/two'), red('/three')], optional: [red('/one'), red('/four')] })
    assert.deepEqual(config.routes.map((r) => r.route), ['/one', '/two', '/three', '/four'])
    assert.deepEqual(config.platform, { apiRuntime: 'node:22' })
    assert.equal(dropped, 0)
  })
  test('routes differing only by trailing slash or case are duplicates (Azure SWA rejects them)', () => {
    const base = { routes: [red('/page/1')] }
    const { config } = buildSwaConfig(base, {
      required: [red('/a-jewish-kingdom/'), red('/Page/1/')],
      optional: [red('/a-jewish-kingdom'), red('/A-Jewish-Kingdom/'), red('/other')],
    })
    assert.deepEqual(config.routes.map((r) => r.route), ['/page/1', '/a-jewish-kingdom/', '/other'])
  })
  test('base is not mutated', () => {
    const base = { routes: [red('/one')], mimeTypes: { '.ics': 'text/calendar' } }
    const before = structuredClone(base)
    buildSwaConfig(base, { required: [red('/r')], optional: [red('/o')] })
    assert.deepEqual(base, before)
  })
  test('with no base.routes the result is the generated routes only', () => {
    const { config } = buildSwaConfig({}, { required: [red('/r')], optional: [red('/o')] })
    assert.deepEqual(config.routes.map((r) => r.route), ['/r', '/o'])
  })
  test('non-array base.routes throws', () => {
    assert.throws(() => buildSwaConfig({ routes: 5 }, {}), /routes must be an array/)
  })
  test('optional routes stop at floor(maxBytes * 0.95) and dropped counts the rest', () => {
    const maxBytes = 1000
    const optional = Array.from({ length: 40 }, (_, i) => red('/opt-' + String(i).padStart(2, '0')))
    const { config, dropped } = buildSwaConfig({}, { required: [red('/req')], optional }, maxBytes)
    assert.ok(size(config) <= Math.floor(maxBytes * 0.95))
    assert.ok(dropped > 0)
    assert.equal(config.routes.length - 1 + dropped, 40)
    // one more route would have crossed the soft budget
    const next = optional[config.routes.length - 1]
    assert.ok(size({ routes: [...config.routes, next] }) > Math.floor(maxBytes * 0.95))
  })
  test('a duplicate optional route after the budget fills is not counted in dropped', () => {
    const maxBytes = 1000
    const unique = Array.from({ length: 40 }, (_, i) => red('/opt-' + String(i).padStart(2, '0')))
    const { config, dropped } = buildSwaConfig({}, { required: [red('/req')], optional: [...unique, red('/opt-00'), red('/req')] }, maxBytes)
    const kept = config.routes.length - 1
    assert.ok(kept < 40)
    assert.equal(dropped, 40 - kept)
  })
  test('throws "exceeds <maxBytes>" when required routes alone are too big', () => {
    const required = Array.from({ length: 20 }, (_, i) => red('/req-' + i))
    assert.throws(() => buildSwaConfig({}, { required, optional: [] }, 300), /exceeds 300/)
  })
  test('required routes that fit but optional ones do not: no throw', () => {
    const { dropped } = buildSwaConfig({}, { required: [red('/r')], optional: [red('/o')] }, 90)
    assert.equal(dropped, 1)
  })
})

describe('main (child process against scratch roots)', () => {
  const dirs = []
  after(() => {
    for (const d of dirs) fs.rmSync(d, { recursive: true, force: true })
  })
  const BASE = { routes: [{ route: '/page/1', redirect: '/', statusCode: 301 }], platform: { apiRuntime: 'node:22' } }
  function scratch({ base = JSON.stringify(BASE), out = true, posts = [], tags = null, top = [] } = {}) {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'swa-'))
    dirs.push(dir)
    if (base !== null) fs.writeFileSync(path.join(dir, 'staticwebapp.config.json'), base)
    if (out) {
      fs.mkdirSync(path.join(dir, 'out', 'posts'), { recursive: true })
      for (const p of posts) fs.writeFileSync(path.join(dir, 'out', 'posts', p + '.html'), '')
      if (tags) {
        fs.mkdirSync(path.join(dir, 'out', 'tags'))
        for (const t of tags) fs.writeFileSync(path.join(dir, 'out', 'tags', t + '.html'), '')
      }
      for (const t of top) fs.writeFileSync(path.join(dir, 'out', t), '')
    }
    return dir
  }
  const run = (dir) => spawnSync(process.execPath, [SCRIPT], { cwd: dir, encoding: 'utf8' })
  const target = (dir) => path.join(dir, 'out', 'staticwebapp.config.json')

  test('happy path writes compact JSON and prints the summary line', () => {
    const dir = scratch({ posts: ['alpha'], tags: ['faith'] })
    const r = run(dir)
    assert.equal(r.status, 0, r.stderr)
    const text = fs.readFileSync(target(dir), 'utf8')
    assert.equal(text, JSON.stringify(JSON.parse(text)))
    const cfg = JSON.parse(text)
    assert.deepEqual(cfg.routes.map((x) => x.route), ['/page/1', '/alpha/', '/blog/alpha/', '/tags/faith'])
    assert.deepEqual(cfg.platform, { apiRuntime: 'node:22' })
    assert.match(r.stdout, /^gen-swa-config: 3 redirect route\(s\), \d+ bytes -> out\/staticwebapp\.config\.json$/m)
    assert.doesNotMatch(r.stdout, /::warning::/)
  })
  test('skips root routes for a slug that collides with a top-level out/ page', () => {
    const dir = scratch({ posts: ['about'], top: ['about.html'] })
    const r = run(dir)
    assert.equal(r.status, 0, r.stderr)
    const routes = JSON.parse(fs.readFileSync(target(dir), 'utf8')).routes.map((x) => x.route)
    assert.ok(!routes.includes('/about/') && !routes.includes('/about'))
    assert.ok(routes.includes('/blog/about/'))
  })
  test('a missing out/tags is treated as no tags', () => {
    const dir = scratch({ posts: ['alpha'] })
    const r = run(dir)
    assert.equal(r.status, 0, r.stderr)
    const routes = JSON.parse(fs.readFileSync(target(dir), 'utf8')).routes.map((x) => x.route)
    assert.ok(!routes.some((x) => x.startsWith('/tags/')))
  })
  const fails = (name, opts, stderrRe) =>
    test(name, () => {
      const dir = scratch(opts)
      const r = run(dir)
      assert.equal(r.status, 1)
      assert.match(r.stderr, stderrRe)
      assert.ok(!fs.existsSync(target(dir)), 'no file written')
    })
  fails('exit 1 when out/ is missing', { out: false }, /^gen-swa-config: out\/ not found/)
  fails('exit 1 on invalid base JSON', { base: '{nope', posts: ['a'] }, /^gen-swa-config: cannot read staticwebapp\.config\.json/)
  fails('exit 1 when base is null', { base: 'null' }, /^gen-swa-config:/)
  fails('exit 1 when base is an array', { base: '[]' }, /^gen-swa-config:/)
  fails('exit 1 when base routes is not an array', { base: '{"routes":5}' }, /^gen-swa-config:/)
  fails('exit 1 when the base file is missing', { base: null }, /^gen-swa-config: cannot read/)

  test('exit 1 with no file written on oversize required routes', () => {
    const posts = Array.from({ length: 400 }, (_, i) => 'p' + i)
    const dir = scratch({ posts, tags: [] })
    const r = run(dir)
    assert.equal(r.status, 1)
    assert.match(r.stderr, /^gen-swa-config:.*exceeds 20480/)
    assert.ok(!fs.existsSync(target(dir)))
  })
  test('prints the ::warning:: line when optional routes are dropped, and stays within the soft budget', () => {
    const posts = Array.from({ length: 80 }, (_, i) => 'post-number-' + i)
    const tags = Array.from({ length: 200 }, (_, i) => 'tag-number-' + i)
    const dir = scratch({ posts, tags })
    const r = run(dir)
    assert.equal(r.status, 0, r.stderr)
    assert.match(r.stdout, /^::warning::gen-swa-config: dropped \d+ optional route\(s\) to stay under 19456 bytes$/m)
    assert.ok(fs.statSync(target(dir)).size <= 19456)
  })
})

describe('base staticwebapp.config.json', () => {
  const base = JSON.parse(read('staticwebapp.config.json'))
  test('routes[0] is the /page/1 301 to /', () => {
    assert.deepEqual(base.routes[0], { route: '/page/1', redirect: '/', statusCode: 301 })
  })
  for (const route of ['/fonts/*', '/_next/static/media/*']) {
    test(`${route} carries X-Robots-Tag: noindex`, () => {
      const r = base.routes.find((x) => x.route === route)
      assert.ok(r, 'route present')
      assert.equal(r.headers['X-Robots-Tag'], 'noindex')
    })
  }
  test('no trailingSlash, no navigationFallback, no route redirecting to /posts/', () => {
    assert.ok(!('trailingSlash' in base))
    assert.ok(!('navigationFallback' in base))
    assert.ok(!base.routes.some((r) => typeof r.redirect === 'string' && r.redirect.startsWith('/posts/')))
  })
})

describe('build and deploy wiring', () => {
  test('postbuild ends with copy-sitemap then gen-swa-config', () => {
    const { postbuild } = JSON.parse(read('package.json')).scripts
    assert.ok(postbuild.endsWith('node ./scripts/copy-sitemap.js && node ./scripts/gen-swa-config.js'), postbuild)
  })
  const yml = read('.github/workflows/deploy.yml')
  test('deploy.yml checks the generated config between Build and Deploy', () => {
    const build = yml.indexOf('- name: Build')
    const check = yml.indexOf('- name: Check SWA config in output')
    const deploy = yml.indexOf('- name: Deploy to Azure Static Web Apps')
    assert.ok(build > -1 && check > build && deploy > check)
    assert.match(yml.slice(check, deploy), /run: test -s out\/staticwebapp\.config\.json/)
  })
  test('deploy.yml no longer copies the base config over the output', () => {
    assert.ok(!yml.includes('cp staticwebapp.config.json'))
  })
})
