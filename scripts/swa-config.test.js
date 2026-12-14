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
const { buildRedirectRoutes, buildSwaConfig, routeKey, MAX_CONFIG_BYTES } = gen

describe('budget constants', () => {
  test('MAX_CONFIG_BYTES is 20480', () => {
    assert.equal(MAX_CONFIG_BYTES, 20480)
  })
})

describe('buildRedirectRoutes', () => {
  test('no arguments gives no routes', () => {
    assert.deepEqual(buildRedirectRoutes(), [])
  })
  test('routes are /<slug>/ and /blog/<slug>/ per post, sorted, all 301', () => {
    assert.deepEqual(buildRedirectRoutes({ postSlugs: ['b', 'a'] }), [
      { route: '/a/', redirect: '/posts/a', statusCode: 301 },
      { route: '/blog/a/', redirect: '/posts/a', statusCode: 301 },
      { route: '/b/', redirect: '/posts/b', statusCode: 301 },
      { route: '/blog/b/', redirect: '/posts/b', statusCode: 301 },
    ])
  })
  test('no two generated routes collide under SWA normalization (trailing slash, case)', () => {
    const keys = buildRedirectRoutes({ postSlugs: ['a-jewish-kingdom', 'b'] }).map((r) => routeKey(r.route))
    assert.equal(new Set(keys).size, keys.length)
  })
  test('a reserved slug gets no root route but keeps blog routes', () => {
    const routes = buildRedirectRoutes({ postSlugs: ['about', 'ok'], reserved: new Set(['about']) }).map((r) => r.route)
    assert.ok(!routes.includes('/about/'))
    assert.ok(!routes.includes('/about'))
    assert.ok(routes.includes('/blog/about/'))
    assert.ok(routes.includes('/ok/'))
  })
  test('every route has statusCode 301', () => {
    const routes = buildRedirectRoutes({ postSlugs: ['a', 'b'] })
    assert.ok(routes.length > 0)
    for (const r of routes) assert.equal(r.statusCode, 301)
  })
})

describe('buildSwaConfig', () => {
  const red = (route) => ({ route, redirect: '/x', statusCode: 301 })
  test('base routes come first in order; duplicate generated routes are dropped; other keys preserved', () => {
    const base = { routes: [red('/one'), red('/two')], platform: { apiRuntime: 'node:22' } }
    const config = buildSwaConfig(base, [red('/two'), red('/three'), red('/one'), red('/four')])
    assert.deepEqual(config.routes.map((r) => r.route), ['/one', '/two', '/three', '/four'])
    assert.deepEqual(config.platform, { apiRuntime: 'node:22' })
  })
  test('routes differing only by trailing slash or case are duplicates (Azure SWA rejects them)', () => {
    const base = { routes: [red('/page/1')] }
    const config = buildSwaConfig(base, [
      red('/a-jewish-kingdom/'), red('/Page/1/'), red('/a-jewish-kingdom'), red('/A-Jewish-Kingdom/'), red('/other'),
    ])
    assert.deepEqual(config.routes.map((r) => r.route), ['/page/1', '/a-jewish-kingdom/', '/other'])
  })
  test('base is not mutated', () => {
    const base = { routes: [red('/one')], mimeTypes: { '.ics': 'text/calendar' } }
    const before = structuredClone(base)
    buildSwaConfig(base, [red('/r')])
    assert.deepEqual(base, before)
  })
  test('with no base.routes the result is the generated routes only', () => {
    const config = buildSwaConfig({}, [red('/r'), red('/o')])
    assert.deepEqual(config.routes.map((r) => r.route), ['/r', '/o'])
  })
  test('non-array base.routes throws', () => {
    assert.throws(() => buildSwaConfig({ routes: 5 }, []), /routes must be an array/)
  })
  test('throws "exceeds <maxBytes>" when the routes are too big', () => {
    const routes = Array.from({ length: 20 }, (_, i) => red('/req-' + i))
    assert.throws(() => buildSwaConfig({}, routes, 300), /exceeds 300/)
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
    assert.deepEqual(cfg.routes.map((x) => x.route), ['/page/1', '/alpha/', '/blog/alpha/'], 'no /tags 301s')
    assert.deepEqual(cfg.platform, { apiRuntime: 'node:22' })
    assert.match(r.stdout, /^gen-swa-config: 2 redirect route\(s\), \d+ bytes -> out\/staticwebapp\.config\.json$/m)
  })
  test('skips root routes for a slug that collides with a top-level out/ page', () => {
    const dir = scratch({ posts: ['about'], top: ['about.html'] })
    const r = run(dir)
    assert.equal(r.status, 0, r.stderr)
    const routes = JSON.parse(fs.readFileSync(target(dir), 'utf8')).routes.map((x) => x.route)
    assert.ok(!routes.includes('/about/') && !routes.includes('/about'))
    assert.ok(routes.includes('/blog/about/'))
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

  test('exit 1 with no file written on oversize routes', () => {
    const posts = Array.from({ length: 400 }, (_, i) => 'p' + i)
    const dir = scratch({ posts })
    const r = run(dir)
    assert.equal(r.status, 1)
    assert.match(r.stderr, /^gen-swa-config:.*exceeds 20480/)
    assert.ok(!fs.existsSync(target(dir)))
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
