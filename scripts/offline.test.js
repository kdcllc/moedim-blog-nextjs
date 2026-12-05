'use strict'
// Tests for offline reading: contract module (app/lib/offline/core.mjs), service-worker additions
// (app/sw.ts run whole in vm), OfflineSaver and static wiring.
// Read-only for the repo; no network, every cache/fetch API is stubbed. OFFLINE_TEST_ROOT points at an
// alternate repo copy (used for mutation checks), mirroring SEARCH_TEST_ROOT in search.test.js.
// Run: node --test scripts/offline.test.js
const { test, describe, before, after } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const vm = require('node:vm')
const crypto = require('node:crypto')
const { pathToFileURL } = require('node:url')
const { spawnSync } = require('node:child_process')

const STARTED = Date.now()
const REAL_ROOT = path.resolve(__dirname, '..')
const ROOT = process.env.OFFLINE_TEST_ROOT ? path.resolve(process.env.OFFLINE_TEST_ROOT) : REAL_ROOT
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8')
const exists = (rel) => fs.existsSync(path.join(ROOT, rel))

// typescript always comes from the real repo so copies need nothing extra.
const TS = require(path.join(REAL_ROOT, 'node_modules', 'typescript'))
const matter = require(path.join(REAL_ROOT, 'node_modules', 'gray-matter'))
// Draft rule: the one contract in app/lib/posts/draft.mjs (never hand-copied). Drafts are excluded from every published output.
const { isDraft } = require(path.join(REAL_ROOT, 'app/lib/posts/draft.mjs'))

const ORIGIN = 'https://x.test'
let core

const gitStatus = () => {
  const r = spawnSync('git', ['status', '--porcelain', '--untracked-files=all'], { cwd: REAL_ROOT, encoding: 'utf8' })
  return r.status === 0 ? r.stdout : null
}
// sha256 of the repo's public/search-index.json, or "absent" (the file is generated and gitignored).
const indexSha = () => {
  try {
    return crypto.createHash('sha256').update(fs.readFileSync(path.join(REAL_ROOT, 'public', 'search-index.json'))).digest('hex')
  } catch {
    return 'absent'
  }
}
let gitBefore
let indexShaBefore
before(async () => {
  gitBefore = gitStatus()
  indexShaBefore = indexSha()
  core = await import(pathToFileURL(path.join(ROOT, 'app/lib/offline/core.mjs')).href)
})

const transpile = (rel) =>
  TS.transpileModule(read(rel), {
    fileName: rel,
    compilerOptions: { module: TS.ModuleKind.CommonJS, target: TS.ScriptTarget.ES2019, jsx: TS.JsxEmit.ReactJSX },
  }).outputText

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

// ---------------------------------------------------------------- Contract
describe('Contract: constants', () => {
  test('values', () => {
    assert.equal(core.OFFLINE_URL, '/offline')
    assert.equal(core.PAGES_CACHE, 'pages')
    assert.equal(core.SEARCH_INDEX_URL, '/search-index.json')
    assert.equal(core.SAVE_POSTS_MESSAGE, 'moedim:save-posts')
    assert.equal(core.SAVE_CONCURRENCY, 4)
  })
})

describe('Contract: postsFromIndex', () => {
  const post = (slug, title = slug.toUpperCase(), extra = {}) => ({ kind: 'post', url: `/posts/${slug}`, title, ...extra })

  test('keeps only url/title of posts, sorted by url', () => {
    const out = core.postsFromIndex({ docs: [post('b', 'B', { body: 'x' }), post('a', 'A')] })
    assert.deepEqual(out, [{ url: '/posts/a', title: 'A' }, { url: '/posts/b', title: 'B' }])
  })
  test('dedupes by url keeping the first', () => {
    const out = core.postsFromIndex({ docs: [post('a', 'First'), post('a', 'Second')] })
    assert.deepEqual(out, [{ url: '/posts/a', title: 'First' }])
  })
  test('drops non-post kinds, bad urls, missing/ non-string fields and non-object docs', () => {
    const docs = [
      { kind: 'page', url: '/posts/p', title: 'P' },
      post('nested/x'),
      { kind: 'post', url: '/posts/', title: 'empty' },
      { kind: 'post', url: '/posts/q?x=1', title: 'q' },
      { kind: 'post', url: '/posts/h#f', title: 'h' },
      { kind: 'post', url: '/other/z', title: 'z' },
      { kind: 'post', url: 5, title: 'n' },
      { kind: 'post', url: '/posts/notitle' },
      { kind: 'post', url: '/posts/numtitle', title: 1 },
      null, 'str', 7, [],
      post('ok', 'OK'),
    ]
    assert.deepEqual(core.postsFromIndex({ docs }), [{ url: '/posts/ok', title: 'OK' }])
  })
  test('malformed inputs give []', () => {
    for (const bad of [null, undefined, 'x', 5, [], {}, { docs: null }, { docs: 'x' }, { docs: {} }, { docs: [] }]) {
      assert.deepEqual(core.postsFromIndex(bad), [])
    }
  })
})

describe('Contract: postPathFromCacheKey', () => {
  const f = (u) => core.postPathFromCacheKey(u, ORIGIN)
  test('plain, .html, trailing slash and query forms map to the canonical path', () => {
    assert.equal(f(`${ORIGIN}/posts/a`), '/posts/a')
    assert.equal(f(`${ORIGIN}/posts/a.html`), '/posts/a')
    assert.equal(f(`${ORIGIN}/posts/a/`), '/posts/a')
    assert.equal(f(`${ORIGIN}/posts/a?x=1`), '/posts/a')
    assert.equal(f('/posts/a'), '/posts/a')
  })
  test('slugs containing dots keep them', () => {
    assert.equal(f(`${ORIGIN}/posts/a.b`), '/posts/a.b')
    assert.equal(f(`${ORIGIN}/posts/a.b.html`), '/posts/a.b')
  })
  test('double .html and an empty slug are rejected', () => {
    assert.equal(f(`${ORIGIN}/posts/a.html.html`), null)
    assert.equal(f(`${ORIGIN}/posts/.html`), null)
    assert.equal(f(`${ORIGIN}/posts/a.html.html/`), null)
  })
  test('an origin with a trailing slash still works', () => {
    assert.equal(core.postPathFromCacheKey(`${ORIGIN}/posts/a`, `${ORIGIN}/`), '/posts/a')
    assert.equal(core.postPathFromCacheKey('/posts/a.html', `${ORIGIN}/`), '/posts/a')
    assert.equal(core.postPathFromCacheKey('https://evil.test/posts/a', `${ORIGIN}/`), null)
  })
  test('percent-encoded slugs decode; encoded separators and bad escapes give null', () => {
    assert.equal(f(`${ORIGIN}/posts/caf%C3%A9`), '/posts/caf\u00e9')
    assert.equal(f(`${ORIGIN}/posts/a%2Fb`), null)
    assert.equal(f(`${ORIGIN}/posts/a%25b`), null)
    assert.equal(f(`${ORIGIN}/posts/%E0%A4%A`), null)
  })
  test('null for cross-origin, nested, /posts, other pages and garbage', () => {
    assert.equal(f('https://evil.test/posts/a'), null)
    assert.equal(f(`${ORIGIN}/posts/a/b`), null)
    assert.equal(f(`${ORIGIN}/posts`), null)
    assert.equal(f(`${ORIGIN}/posts/`), null)
    assert.equal(f(`${ORIGIN}/`), null)
    assert.equal(f(`${ORIGIN}/search`), null)
    assert.equal(f(`${ORIGIN}/about`), null)
    assert.equal(f('http://[bad'), null)
    assert.equal(core.postPathFromCacheKey('http://[bad', 'also bad'), null)
    assert.equal(core.postPathFromCacheKey('/posts/a', 'not a url'), null)
  })
})

describe('Contract: missingPostUrls', () => {
  test('returns the urls not yet cached, counting only exact canonical keys as cached', () => {
    const all = ['/posts/a', '/posts/b', '/posts/c', '/posts/d']
    const cached = [`${ORIGIN}/posts/a`, `${ORIGIN}/posts/b.html`, `${ORIGIN}/posts/c/`, `${ORIGIN}/`, 'https://evil.test/posts/d']
    assert.deepEqual(core.missingPostUrls(all, cached, ORIGIN), ['/posts/b', '/posts/c', '/posts/d'])
  })
  test('variant-only keys (.html, trailing slash, query) do not count as cached', () => {
    const cached = [`${ORIGIN}/posts/b.html`, `${ORIGIN}/posts/c/`, `${ORIGIN}/posts/d?x=1`]
    assert.deepEqual(core.missingPostUrls(['/posts/b', '/posts/c', '/posts/d'], cached, ORIGIN), ['/posts/b', '/posts/c', '/posts/d'])
    assert.deepEqual(core.missingPostUrls(['/posts/b'], [`${ORIGIN}/posts/b`, `${ORIGIN}/posts/b.html`], ORIGIN), [])
  })
  test('allUrls entries are canonicalised and de-duplicated; non-post entries are dropped', () => {
    const all = ['/posts/a.html', '/posts/a/', '/posts/a?x=1', `${ORIGIN}/posts/b`, '/about', 'https://evil.test/posts/c', '/posts/a']
    assert.deepEqual(core.missingPostUrls(all, [], ORIGIN), ['/posts/a', '/posts/b'])
    assert.deepEqual(core.missingPostUrls(all, [`${ORIGIN}/posts/a`], ORIGIN), ['/posts/b'])
  })
  test('keeps input order; nothing cached means all missing', () => {
    assert.deepEqual(core.missingPostUrls(['/posts/z', '/posts/a'], [], ORIGIN), ['/posts/z', '/posts/a'])
  })
  test('malformed inputs', () => {
    assert.deepEqual(core.missingPostUrls(null, [], ORIGIN), [])
    assert.deepEqual(core.missingPostUrls(['/posts/a'], null, ORIGIN), ['/posts/a'])
    assert.deepEqual(core.missingPostUrls([], ['x'], ORIGIN), [])
  })
})

describe('Contract: isSavePostsMessage', () => {
  test('true only for the exact message type on an object', () => {
    assert.equal(core.isSavePostsMessage({ type: 'moedim:save-posts' }), true)
    assert.equal(core.isSavePostsMessage({ type: 'moedim:save-posts', extra: 1 }), true)
    for (const bad of [{ type: 'other' }, {}, null, undefined, 'moedim:save-posts', 3, { Type: 'moedim:save-posts' }]) {
      assert.equal(core.isSavePostsMessage(bad), false)
    }
  })
})

describe('Contract: shouldSavePosts', () => {
  test('false only for explicit offline or saveData', () => {
    assert.equal(core.shouldSavePosts({ onLine: false }), false)
    assert.equal(core.shouldSavePosts({ saveData: true }), false)
    assert.equal(core.shouldSavePosts({ onLine: false, saveData: true }), false)
    assert.equal(core.shouldSavePosts({ onLine: true, saveData: false }), true)
  })
  test('absent fields and non-objects allow saving', () => {
    assert.equal(core.shouldSavePosts({}), true)
    assert.equal(core.shouldSavePosts({ onLine: undefined, saveData: undefined }), true)
    assert.equal(core.shouldSavePosts(undefined), true)
    assert.equal(core.shouldSavePosts(null), true)
  })
})

describe('Contract: savedPostsFromCache', () => {
  const index = {
    docs: [
      { kind: 'post', url: '/posts/b', title: 'Banana' },
      { kind: 'post', url: '/posts/a', title: 'cherry' },
      { kind: 'post', url: '/posts/c', title: 'Apple' },
    ],
  }
  test('titles from the index, sorted by title', () => {
    const out = core.savedPostsFromCache([`${ORIGIN}/posts/a`, `${ORIGIN}/posts/b`, `${ORIGIN}/posts/c`], index, ORIGIN)
    assert.deepEqual(out, [
      { path: '/posts/c', title: 'Apple' },
      { path: '/posts/b', title: 'Banana' },
      { path: '/posts/a', title: 'cherry' },
    ])
  })
  test('slug fallback when the index has no entry or is null', () => {
    const out = core.savedPostsFromCache([`${ORIGIN}/posts/unknown-slug`], index, ORIGIN)
    assert.deepEqual(out, [{ path: '/posts/unknown-slug', title: 'unknown-slug' }])
    assert.deepEqual(core.savedPostsFromCache([`${ORIGIN}/posts/x`], null, ORIGIN), [{ path: '/posts/x', title: 'x' }])
  })
  test('/posts/x and /posts/x.html collapse to one entry', () => {
    const out = core.savedPostsFromCache([`${ORIGIN}/posts/x`, `${ORIGIN}/posts/x.html`, `${ORIGIN}/posts/x/`], null, ORIGIN)
    assert.deepEqual(out, [{ path: '/posts/x', title: 'x' }])
  })
  test('equal titles tie-break by path; non-post and cross-origin keys are ignored', () => {
    const idx = { docs: [{ kind: 'post', url: '/posts/b', title: 'Same' }, { kind: 'post', url: '/posts/a', title: 'Same' }] }
    const out = core.savedPostsFromCache([`${ORIGIN}/posts/b`, `${ORIGIN}/`, 'https://evil.test/posts/z', `${ORIGIN}/posts/a`], idx, ORIGIN)
    assert.deepEqual(out.map((p) => p.path), ['/posts/a', '/posts/b'])
  })
  test('variant-only cache keys do not count as saved', () => {
    assert.deepEqual(core.savedPostsFromCache([`${ORIGIN}/posts/x.html`, `${ORIGIN}/posts/y/`, `${ORIGIN}/posts/z?q=1`], null, ORIGIN), [])
    assert.deepEqual(core.savedPostsFromCache([`${ORIGIN}/posts/x.html`, `${ORIGIN}/posts/x`], null, ORIGIN), [{ path: '/posts/x', title: 'x' }])
  })
  test('empty / malformed cache list gives []', () => {
    assert.deepEqual(core.savedPostsFromCache([], index, ORIGIN), [])
    assert.deepEqual(core.savedPostsFromCache(null, index, ORIGIN), [])
  })
})

describe('Contract: stalePostKeys', () => {
  const index = { docs: [{ kind: 'post', url: '/posts/keep', title: 'K' }] }
  test('returns the original key strings of cached posts that left the index', () => {
    const keys = [`${ORIGIN}/posts/keep`, `${ORIGIN}/posts/gone`, `${ORIGIN}/posts/old.html`, `${ORIGIN}/posts/keep.html`]
    assert.deepEqual(core.stalePostKeys(keys, index, ORIGIN), [`${ORIGIN}/posts/gone`, `${ORIGIN}/posts/old.html`])
  })
  test('empty or unreadable index gives [] so nothing is pruned', () => {
    const keys = [`${ORIGIN}/posts/gone`]
    for (const bad of [null, undefined, {}, { docs: [] }, { docs: 'x' }, 'x']) {
      assert.deepEqual(core.stalePostKeys(keys, bad, ORIGIN), [])
    }
  })
  test('/, /search, /offline, /about and cross-origin keys are never returned', () => {
    const keys = [`${ORIGIN}/`, `${ORIGIN}/search`, `${ORIGIN}/offline`, `${ORIGIN}/about`, 'https://evil.test/posts/gone', `${ORIGIN}/posts/gone`]
    assert.deepEqual(core.stalePostKeys(keys, index, ORIGIN), [`${ORIGIN}/posts/gone`])
  })
  test('non-array key list gives []', () => {
    assert.deepEqual(core.stalePostKeys(null, index, ORIGIN), [])
  })
})

describe('Contract: hostile inputs never throw', () => {
  const boom = () => { throw new Error('hostile') }
  const hostileArray = () => new Proxy([], { get: boom, has: boom, ownKeys: boom })
  const hostileObject = () => new Proxy({}, { get: boom, has: boom, ownKeys: boom })
  const getterIndex = { get docs() { return boom() } }
  const hostileEntry = { toString: boom, valueOf: boom }
  test('postsFromIndex', () => {
    assert.deepEqual(core.postsFromIndex(hostileObject()), [])
    assert.deepEqual(core.postsFromIndex(getterIndex), [])
    assert.deepEqual(core.postsFromIndex({ docs: hostileArray() }), [])
    assert.deepEqual(core.postsFromIndex({ docs: [{ kind: 'post', get url() { return boom() }, title: 't' }] }), [])
  })
  test('missingPostUrls', () => {
    assert.deepEqual(core.missingPostUrls(hostileArray(), [], ORIGIN), [])
    assert.deepEqual(core.missingPostUrls(['/posts/a'], hostileArray(), ORIGIN), [])
    assert.deepEqual(core.missingPostUrls([hostileEntry], [], ORIGIN), [])
  })
  test('savedPostsFromCache', () => {
    assert.deepEqual(core.savedPostsFromCache(hostileArray(), null, ORIGIN), [])
    assert.deepEqual(core.savedPostsFromCache([`${ORIGIN}/posts/a`], getterIndex, ORIGIN), [{ path: '/posts/a', title: 'a' }], 'unreadable index degrades to slug titles')
    assert.deepEqual(core.savedPostsFromCache([hostileEntry], null, ORIGIN), [])
  })
  test('stalePostKeys', () => {
    const idx = { docs: [{ kind: 'post', url: '/posts/k', title: 'K' }] }
    assert.deepEqual(core.stalePostKeys(hostileArray(), idx, ORIGIN), [])
    assert.deepEqual(core.stalePostKeys([`${ORIGIN}/posts/gone`], getterIndex, ORIGIN), [])
    assert.deepEqual(core.stalePostKeys([hostileEntry], idx, ORIGIN), [])
  })
  test('postPathFromCacheKey', () => {
    assert.equal(core.postPathFromCacheKey(hostileEntry, ORIGIN), null)
    assert.equal(core.postPathFromCacheKey('/posts/a', hostileEntry), null)
  })
})

describe('Contract: real search index', () => {
  test('postsFromIndex covers every post markdown file', () => {
    // B18: only the in-memory build, never a possibly stale on-disk public/search-index.json; nothing is written.
    const index = require(path.join(ROOT, 'scripts', 'gen-search-index.js')).buildIndex(ROOT)
    const posts = core.postsFromIndex(index)
    const files = fs
      .readdirSync(path.join(ROOT, 'posts'))
      .filter((f) => f.endsWith('.md') && !isDraft(matter(fs.readFileSync(path.join(ROOT, 'posts', f), 'utf8')).data))
    assert.ok(posts.length > 0)
    assert.equal(posts.length, files.length)
    for (const p of posts) {
      assert.match(p.url, /^\/posts\/[^/]+$/)
      assert.ok(p.title.length > 0)
    }
    assert.deepEqual(posts.map((p) => p.url), [...posts.map((p) => p.url)].sort())
  })
})

// ---------------------------------------------------------------- Service worker (app/sw.ts run whole in vm)
class FakeRequest {
  constructor(url) { this.url = url }
}
class FakeResponse {
  constructor(body, init = {}) {
    this.body = body
    this.status = init.status
    this.statusText = init.statusText
    this.headers = init.headers
    this.redirected = false
    this.ok = true
    this.rebuilt = true
  }
}

function loadSw({ saveData = false, onLine, noNavigator = false, connection, indexPosts = [], cached = [], fetchImpl, precache, delay = 5 } = {}) {
  const listeners = {}
  let rules
  const options = {}
  const store = new Map()
  for (const u of cached) store.set(u, { url: u, redirected: false })
  const state = { fetched: [], indexFetches: 0, indexInits: [], matchPrecache: 0, inflight: 0, maxInflight: 0, timeouts: [], adds: [], deletes: [], opened: [], waitUntil: 0 }
  const indexBody = () => ({ docs: indexPosts.map((s) => ({ kind: 'post', url: '/posts/' + s, title: s })) })
  const cache = {
    keys: async () => [...store.keys()].map((url) => ({ url })),
    delete: async (k) => { state.deletes.push(k); return store.delete(typeof k === 'string' ? k : k.url) },
    put: async (req, res) => { store.set(typeof req === 'string' ? req : req.url, res) },
    match: async (u) => store.get(u.startsWith('http') ? u : ORIGIN + u),
    add: async (u) => { state.adds.push(u) },
  }
  class Serwist {
    constructor(o) { Object.assign(options, o); rules = o.runtimeCaching }
    addEventListeners() { state.addEventListeners = true }
    async matchPrecache(u) {
      state.matchPrecache++
      if (precache) return precache(u, indexBody)
      return { ok: true, json: async () => indexBody() }
    }
  }
  const rec = class { constructor(o) { Object.assign(this, o); this.options = o } }
  class ExpirationPlugin { constructor(o) { this.options = o } }
  const self = {
    navigator: noNavigator ? undefined : { ...(onLine === undefined ? {} : { onLine }), ...(connection === 'absent' ? {} : { connection: { saveData } }) },
    location: { origin: ORIGIN },
    __SW_MANIFEST: [],
    addEventListener: (t, f) => (listeners[t] ??= []).push(f),
  }
  const defaultFetch = (u) => ({ ok: true, redirected: false, status: 200, statusText: 'OK', headers: {}, blob: async () => 'BLOB', json: async () => indexBody(), url: u })
  const sandbox = {
    self,
    caches: {
      open: async (n) => { state.opened.push(n); return cache },
      keys: async () => [],
    },
    AbortSignal: { timeout: (ms) => ({ timeoutMs: ms }) },
    URL,
    Promise,
    setTimeout: (fn, ms) => { state.timeouts.push(ms); return 0 },
    Request: FakeRequest,
    Response: FakeResponse,
    fetch: async (u, init) => {
      if (u === core.SEARCH_INDEX_URL) {
        state.indexFetches++
        state.indexInits.push(init)
        return (fetchImpl ?? defaultFetch)(u, init)
      }
      state.fetched.push(u)
      state.inflight++
      state.maxInflight = Math.max(state.maxInflight, state.inflight)
      try {
        await sleep(delay)
        return (fetchImpl ?? defaultFetch)(u, init)
      } finally {
        state.inflight--
      }
    },
    exports: {},
    require: (m) => {
      if (m === 'serwist') return { Serwist, CacheFirst: rec, NetworkFirst: rec, StaleWhileRevalidate: rec, NetworkOnly: class NetworkOnly extends rec {}, ExpirationPlugin }
      if (m === './lib/offline/core.mjs') return core
      throw new Error(`unexpected require("${m}") from sw.ts`)
    },
  }
  vm.runInNewContext(transpile('app/sw.ts'), sandbox, { filename: 'app/sw.ts' })
  const send = async (data) => {
    const ps = []
    const ls = listeners.message ?? []
    for (const f of ls) f({ data, waitUntil: (p) => ps.push(p) })
    state.waitUntil += ps.length
    await Promise.all(ps)
    return ps.length
  }
  const pagesRule = rules.find((r) => r.handler && r.handler.cacheName === 'pages')
  const plugin = (name) => pagesRule.handler.plugins.find((p) => typeof p[name] === 'function')
  // Wait until fetches have gone quiet.
  const settle = async () => {
    let last = -1
    for (let i = 0; i < 200; i++) {
      await sleep(25)
      if (state.inflight === 0 && state.fetched.length === last) return
      last = state.fetched.length
    }
  }
  return { listeners, rules, options, store, state, send, pagesRule, plugin, settle, self }
}

const okRes = () => ({ ok: true, redirected: false, status: 200, statusText: 'OK', headers: { h: 1 }, blob: async () => 'BLOB' })
const slugs = (n) => Array.from({ length: n }, (_, i) => `p${i}`)

describe('Service worker: handlerDidError', () => {
  const nav = { request: { mode: 'navigate' } }
  test('returns the cached /offline page for a navigation without touching the network', async () => {
    const h = loadSw()
    const offline = { redirected: false, status: 200, marker: 'offline' }
    h.store.set(`${ORIGIN}/offline`, offline)
    const res = await h.plugin('handlerDidError').handlerDidError(nav)
    assert.equal(res, offline)
    assert.ok(h.state.opened.includes('pages'))
    assert.equal(h.state.fetched.length + h.state.indexFetches, 0)
  })
  test('undefined when /offline is not cached', async () => {
    const h = loadSw()
    assert.equal(await h.plugin('handlerDidError').handlerDidError(nav), undefined)
    assert.equal(h.state.fetched.length, 0)
  })
  test('undefined for non-navigation requests even if /offline is cached', async () => {
    const h = loadSw()
    h.store.set(`${ORIGIN}/offline`, { redirected: false })
    for (const mode of ['cors', 'no-cors', 'same-origin']) {
      assert.equal(await h.plugin('handlerDidError').handlerDidError({ request: { mode } }), undefined)
    }
    assert.equal(h.state.fetched.length, 0)
  })
  test('a redirected cached /offline is rebuilt unredirected with the same body and status', async () => {
    const h = loadSw()
    const headers = { 'content-type': 'text/html' }
    h.store.set(`${ORIGIN}/offline`, { redirected: true, status: 203, statusText: 'Odd', headers, blob: async () => 'OFFLINE-BODY' })
    const res = await h.plugin('handlerDidError').handlerDidError(nav)
    assert.equal(res.redirected, false)
    assert.equal(res.rebuilt, true)
    assert.equal(res.body, 'OFFLINE-BODY')
    assert.equal(res.status, 203)
    assert.equal(res.statusText, 'Odd')
    assert.equal(res.headers, headers)
    assert.equal(h.state.fetched.length, 0)
  })
})

describe('Service worker: savePosts (message listener)', () => {
  test('stores posts lacking an exact canonical key under canonical /posts/<slug> keys and skips non-ok responses', async () => {
    const h = loadSw({
      indexPosts: ['a', 'b', 'c', 'bad'],
      cached: [`${ORIGIN}/posts/a/`, `${ORIGIN}/`],
      fetchImpl: (u) => (u.endsWith('/bad') ? { ...okRes(), ok: false, status: 500 } : okRes()),
    })
    await h.send({ type: 'moedim:save-posts' })
    assert.deepEqual([...h.state.fetched].sort(), [`${ORIGIN}/posts/a`, `${ORIGIN}/posts/b`, `${ORIGIN}/posts/bad`, `${ORIGIN}/posts/c`])
    assert.ok(h.store.has(`${ORIGIN}/posts/b`))
    assert.ok(h.store.has(`${ORIGIN}/posts/c`))
    assert.ok(!h.store.has(`${ORIGIN}/posts/bad`), 'non-ok response must not be stored')
    assert.ok(h.store.has(`${ORIGIN}/posts/a`), '/posts/a/ alone does not count as saved; the canonical key is stored')
    assert.ok(h.store.has(`${ORIGIN}/posts/a/`))
  })
  test('rebuilds redirected responses without the redirected flag', async () => {
    const h = loadSw({
      indexPosts: ['r', 'n'],
      fetchImpl: (u) => (u.endsWith('/r') ? { ...okRes(), redirected: true, status: 201, blob: async () => 'RB' } : okRes()),
    })
    await h.send({ type: 'moedim:save-posts' })
    const r = h.store.get(`${ORIGIN}/posts/r`)
    assert.equal(r.redirected, false)
    assert.equal(r.rebuilt, true)
    assert.equal(r.body, 'RB')
    assert.equal(r.status, 201)
    const n = h.store.get(`${ORIGIN}/posts/n`)
    assert.notEqual(n.rebuilt, true, 'non-redirected responses are stored as-is')
  })
  test('never exceeds SAVE_CONCURRENCY fetches in flight (and does use the full pool)', async () => {
    const h = loadSw({ indexPosts: slugs(14), delay: 15 })
    await h.send({ type: 'moedim:save-posts' })
    assert.equal(h.state.fetched.length, 14)
    assert.equal(h.state.maxInflight, core.SAVE_CONCURRENCY)
  })
  test('survives a fetch rejection and still saves the others', async () => {
    const h = loadSw({
      indexPosts: ['a', 'boom', 'c'],
      fetchImpl: (u) => { if (u.endsWith('/boom')) throw new Error('network'); return okRes() },
    })
    await h.send({ type: 'moedim:save-posts' })
    assert.ok(h.store.has(`${ORIGIN}/posts/a`))
    assert.ok(h.store.has(`${ORIGIN}/posts/c`))
    assert.ok(!h.store.has(`${ORIGIN}/posts/boom`))
  })
  test('two concurrent messages share one run; a later message runs again', async () => {
    const h = loadSw({ indexPosts: ['a', 'b', 'c'] })
    await Promise.all([h.send({ type: 'moedim:save-posts' }), h.send({ type: 'moedim:save-posts' })])
    assert.equal(h.state.matchPrecache, 1)
    assert.equal(h.state.fetched.length, 3)
    await h.send({ type: 'moedim:save-posts' })
    assert.equal(h.state.matchPrecache, 2, 'after completion a new message starts a new run')
    assert.equal(h.state.fetched.length, 3, 'everything is already saved')
  })
  test('deletes stale post keys but never /, /search, /offline, /about or cross-origin keys', async () => {
    const keep = [`${ORIGIN}/`, `${ORIGIN}/search`, `${ORIGIN}/offline`, `${ORIGIN}/about`, 'https://evil.test/posts/gone']
    const h = loadSw({
      indexPosts: ['a'],
      cached: [...keep, `${ORIGIN}/posts/a`, `${ORIGIN}/posts/gone`, `${ORIGIN}/posts/old.html`],
    })
    await h.send({ type: 'moedim:save-posts' })
    assert.deepEqual([...h.state.deletes].sort(), [`${ORIGIN}/posts/gone`, `${ORIGIN}/posts/old.html`])
    for (const k of keep) assert.ok(h.store.has(k), `${k} must stay`)
    assert.ok(h.store.has(`${ORIGIN}/posts/a`))
  })
  test('unreadable index deletes nothing and fetches nothing', async () => {
    const cases = {
      'not ok': () => ({ ok: false }),
      'json throws': () => ({ ok: true, json: async () => { throw new SyntaxError('bad') } }),
      'no posts': () => ({ ok: true, json: async () => ({ docs: [] }) }),
      'matchPrecache throws': () => { throw new Error('boom') },
    }
    for (const [name, precache] of Object.entries(cases)) {
      const h = loadSw({ indexPosts: ['a'], cached: [`${ORIGIN}/posts/gone`, `${ORIGIN}/`], precache, fetchImpl: () => { throw new Error('offline') } })
      await h.send({ type: 'moedim:save-posts' })
      assert.deepEqual(h.state.deletes, [], name)
      assert.equal(h.state.fetched.length, 0, name)
      assert.ok(h.store.has(`${ORIGIN}/posts/gone`), name)
    }
  })
  test('matchPrecache throwing / non-ok / json() throwing falls back to a network index fetch', async () => {
    const cases = {
      'matchPrecache throws': () => { throw new Error('boom') },
      'precache not ok': () => ({ ok: false }),
      'precache json throws': () => ({ ok: true, json: async () => { throw new SyntaxError('bad') } }),
      'precache undefined': () => undefined,
    }
    for (const [name, precache] of Object.entries(cases)) {
      const h = loadSw({ indexPosts: ['a', 'b'], cached: [`${ORIGIN}/posts/gone`], precache })
      await h.send({ type: 'moedim:save-posts' })
      assert.equal(h.state.indexFetches, 1, name)
      assert.deepEqual([...h.state.fetched].sort(), [`${ORIGIN}/posts/a`, `${ORIGIN}/posts/b`], name)
      assert.deepEqual(h.state.deletes, [`${ORIGIN}/posts/gone`], name)
    }
  })
  test('a readable precached index causes no network index fetch', async () => {
    const h = loadSw({ indexPosts: ['a'] })
    await h.send({ type: 'moedim:save-posts' })
    assert.equal(h.state.indexFetches, 0)
    assert.deepEqual(h.state.fetched, [`${ORIGIN}/posts/a`])
  })
  test('precache unreadable and the network index fails too: nothing deleted or fetched', async () => {
    const failures = {
      'fetch throws': () => { throw new Error('offline') },
      'fetch not ok': () => ({ ...okRes(), ok: false, status: 503 }),
      'fetch json throws': () => ({ ...okRes(), json: async () => { throw new SyntaxError('bad') } }),
    }
    for (const [name, fetchImpl] of Object.entries(failures)) {
      const h = loadSw({ indexPosts: ['a'], cached: [`${ORIGIN}/posts/gone`], precache: () => { throw new Error('boom') }, fetchImpl })
      await h.send({ type: 'moedim:save-posts' })
      assert.equal(h.state.indexFetches, 1, name)
      assert.deepEqual(h.state.fetched, [], name)
      assert.deepEqual(h.state.deletes, [], name)
      assert.ok(h.store.has(`${ORIGIN}/posts/gone`), name)
    }
  })
  test('the network index fetch carries an abort signal', async () => {
    const h = loadSw({ indexPosts: ['a'], precache: () => undefined })
    await h.send({ type: 'moedim:save-posts' })
    assert.equal(h.state.indexInits.length, 1)
    assert.deepEqual(h.state.indexInits[0]?.signal, { timeoutMs: 15000 })
  })
  test('a worker reporting onLine false fetches nothing and reads no index', async () => {
    const h = loadSw({ onLine: false, indexPosts: ['a'], cached: [`${ORIGIN}/posts/gone`] })
    await h.send({ type: 'moedim:save-posts' })
    assert.equal(h.state.fetched.length, 0)
    assert.equal(h.state.indexFetches, 0)
    assert.equal(h.state.matchPrecache, 0)
    assert.deepEqual(h.state.deletes, [])
  })
  test('onLine true still saves', async () => {
    const h = loadSw({ onLine: true, indexPosts: ['a'] })
    await h.send({ type: 'moedim:save-posts' })
    assert.deepEqual(h.state.fetched, [`${ORIGIN}/posts/a`])
  })
  test('falls back to fetching /search-index.json when it is not precached', async () => {
    const h = loadSw({ indexPosts: ['a', 'b'], precache: () => undefined })
    await h.send({ type: 'moedim:save-posts' })
    assert.equal(h.state.indexFetches, 1)
    assert.deepEqual([...h.state.fetched].sort(), [`${ORIGIN}/posts/a`, `${ORIGIN}/posts/b`])
  })
  test('saveData true fetches nothing, reads no index and deletes nothing', async () => {
    const h = loadSw({ saveData: true, indexPosts: ['a'], cached: [`${ORIGIN}/posts/gone`] })
    await h.send({ type: 'moedim:save-posts' })
    assert.equal(h.state.fetched.length, 0)
    assert.equal(h.state.indexFetches, 0)
    assert.equal(h.state.matchPrecache, 0)
    assert.deepEqual(h.state.deletes, [])
  })
  test('absent navigator.connection still saves', async () => {
    const h = loadSw({ connection: 'absent', indexPosts: ['a'] })
    await h.send({ type: 'moedim:save-posts' })
    assert.deepEqual(h.state.fetched, [`${ORIGIN}/posts/a`])
  })
  test('a run that exits because the worker is offline releases the dedupe slot', async () => {
    const h = loadSw({ onLine: false, indexPosts: ['a'] })
    await h.send({ type: 'moedim:save-posts' })
    assert.equal(h.state.fetched.length, 0)
    h.self.navigator.onLine = true
    await h.send({ type: 'moedim:save-posts' })
    assert.equal(h.state.matchPrecache, 1, 'a later message starts a new run')
    assert.deepEqual(h.state.fetched, [`${ORIGIN}/posts/a`])
  })
  test('a worker with onLine undefined, or with no navigator at all, still saves', async () => {
    const h1 = loadSw({ indexPosts: ['a'] })
    assert.equal(h1.self.navigator.onLine, undefined)
    await h1.send({ type: 'moedim:save-posts' })
    assert.deepEqual(h1.state.fetched, [`${ORIGIN}/posts/a`])
    const h2 = loadSw({ noNavigator: true, indexPosts: ['a'] })
    assert.equal(h2.self.navigator, undefined)
    await h2.send({ type: 'moedim:save-posts' })
    assert.deepEqual(h2.state.fetched, [`${ORIGIN}/posts/a`])
  })
  test('ignores other message types and malformed data', async () => {
    const h = loadSw({ indexPosts: ['a'] })
    for (const data of [{ type: 'other' }, {}, null, undefined, 'moedim:save-posts', 42]) {
      assert.equal(await h.send(data), 0)
    }
    assert.equal(h.state.matchPrecache, 0)
    assert.equal(h.state.fetched.length, 0)
  })
})

describe('Service worker: pages-refresh on activate', () => {
  const warm = [`${ORIGIN}/`, `${ORIGIN}/search`, `${ORIGIN}/offline`, `${ORIGIN}/about`]
  const posts = [`${ORIGIN}/posts/a`, `${ORIGIN}/posts/b.html`]
  const delKey = (k) => (typeof k === 'string' ? k : k.url)

  const runRefresh = async (h) => {
    // B19: select the listener by its source text, not by position. The `// pages-refresh` marker comment is
    // stripped by transpilation, so match the refresh's distinguishing call (the cleanup listener never opens "pages").
    const matches = h.listeners.activate.filter((f) => /caches\.open\(["']pages["']\)/.test(f.toString()))
    assert.equal(matches.length, 1, 'exactly one activate listener is the pages-refresh one')
    // The refresh listener must never call waitUntil (it would stall activation).
    matches[0]({ waitUntil() { throw new Error('waitUntil called by pages-refresh') } })
    await h.settle()
  }

  test('saveData true refreshes only non-post pages', async () => {
    const h = loadSw({ saveData: true, cached: [...warm, ...posts] })
    await runRefresh(h)
    assert.deepEqual([...h.state.fetched].sort(), [...warm].sort())
    assert.ok(!h.state.fetched.some((u) => u.includes('/posts/')))
  })
  test('saveData true with a readable index deletes stale post keys, fetches no post, still refreshes pages', async () => {
    const h = loadSw({ saveData: true, indexPosts: ['a'], cached: [...warm, `${ORIGIN}/posts/a`, `${ORIGIN}/posts/gone`] })
    await runRefresh(h)
    assert.deepEqual(h.state.deletes.map(delKey), [`${ORIGIN}/posts/gone`])
    assert.ok(!h.store.has(`${ORIGIN}/posts/gone`))
    assert.ok(h.store.has(`${ORIGIN}/posts/a`))
    assert.deepEqual([...h.state.fetched].sort(), [...warm].sort())
  })
  test('readable index: stale post keys are deleted and never fetched; live ones are refreshed', async () => {
    const h = loadSw({ indexPosts: ['a'], cached: [...warm, `${ORIGIN}/posts/a`, `${ORIGIN}/posts/gone`, `${ORIGIN}/posts/old.html`] })
    await runRefresh(h)
    assert.deepEqual(h.state.deletes.map(delKey).sort(), [`${ORIGIN}/posts/gone`, `${ORIGIN}/posts/old.html`])
    assert.deepEqual([...h.state.fetched].sort(), [...warm, `${ORIGIN}/posts/a`].sort())
    assert.ok(!h.store.has(`${ORIGIN}/posts/gone`))
  })
  test('unreadable index: nothing deleted and every cached page is refreshed as before', async () => {
    const h = loadSw({
      cached: [...warm, `${ORIGIN}/posts/a`, `${ORIGIN}/posts/gone`],
      precache: () => { throw new Error('boom') },
      fetchImpl: (u) => { if (u === core.SEARCH_INDEX_URL) throw new Error('offline'); return okRes() },
    })
    await runRefresh(h)
    assert.deepEqual(h.state.deletes, [])
    assert.deepEqual([...h.state.fetched].sort(), [...warm, `${ORIGIN}/posts/a`, `${ORIGIN}/posts/gone`].sort())
  })
  test('an index that lists no posts deletes nothing and refreshes every page', async () => {
    const h = loadSw({ indexPosts: [], cached: [...warm, `${ORIGIN}/posts/gone`] })
    await runRefresh(h)
    assert.deepEqual(h.state.deletes, [])
    assert.ok(h.store.has(`${ORIGIN}/posts/gone`))
    assert.deepEqual([...h.state.fetched].sort(), [...warm, `${ORIGIN}/posts/gone`].sort())
  })
  test('saveData true with an unreadable index: nothing deleted, no post fetched, pages refreshed', async () => {
    const h = loadSw({
      saveData: true,
      cached: [...warm, `${ORIGIN}/posts/a`, `${ORIGIN}/posts/gone`],
      precache: () => { throw new Error('boom') },
      fetchImpl: (u) => { if (u === core.SEARCH_INDEX_URL) throw new Error('offline'); return okRes() },
    })
    await runRefresh(h)
    assert.deepEqual(h.state.deletes, [])
    assert.ok(!h.state.fetched.some((u) => u.includes('/posts/')))
    assert.deepEqual([...h.state.fetched].sort(), [...warm].sort())
  })
  test('saveData true + unreadable precache never downloads the index: nothing deleted, no post fetched, pages refreshed', async () => {
    const h = loadSw({
      saveData: true,
      cached: [...warm, `${ORIGIN}/posts/a`, `${ORIGIN}/posts/gone`],
      precache: () => { throw new Error('boom') },
    })
    await runRefresh(h)
    assert.equal(h.state.indexFetches, 0, 'no network read of the search index under Data Saver')
    assert.deepEqual(h.state.deletes, [])
    assert.ok(!h.state.fetched.some((u) => u.includes('/posts/')))
    assert.deepEqual([...h.state.fetched].sort(), [...warm].sort())
  })
  test('saveData false + unreadable precache fetches the index from the network once', async () => {
    const h = loadSw({
      saveData: false,
      indexPosts: ['a'],
      cached: [...warm, `${ORIGIN}/posts/a`, `${ORIGIN}/posts/gone`],
      precache: () => { throw new Error('boom') },
    })
    await runRefresh(h)
    assert.equal(h.state.indexFetches, 1)
    assert.deepEqual(h.state.deletes.map(delKey), [`${ORIGIN}/posts/gone`])
  })
  test('the SAVE_CONCURRENCY cap still holds after a prune', async () => {
    const pages = Array.from({ length: 13 }, (_, i) => `${ORIGIN}/page${i}`)
    const h = loadSw({ indexPosts: ['a'], cached: [...pages, `${ORIGIN}/posts/gone`], delay: 15 })
    await runRefresh(h)
    assert.deepEqual(h.state.deletes.map(delKey), [`${ORIGIN}/posts/gone`])
    assert.equal(h.state.fetched.length, 13)
    assert.equal(h.state.maxInflight, core.SAVE_CONCURRENCY)
  })
  test('saveData false refreshes everything and stores the fresh responses', async () => {
    const h = loadSw({ saveData: false, cached: [...warm, ...posts] })
    await runRefresh(h)
    assert.deepEqual([...h.state.fetched].sort(), [...warm, ...posts].sort())
    assert.equal(h.store.get(`${ORIGIN}/`).blob !== undefined, true, 'cache.put replaced the entry with the fetched response')
  })
  test('keeps the old entry on non-ok responses and fetch failures', async () => {
    const h = loadSw({
      cached: [`${ORIGIN}/`, `${ORIGIN}/search`],
      fetchImpl: (u) => { if (u.endsWith('/search')) throw new Error('net'); return { ...okRes(), ok: false } },
    })
    await runRefresh(h)
    assert.equal(h.store.get(`${ORIGIN}/`).blob, undefined)
    assert.equal(h.store.get(`${ORIGIN}/search`).blob, undefined)
  })
  test('never more than SAVE_CONCURRENCY refresh fetches in flight', async () => {
    const h = loadSw({ cached: Array.from({ length: 13 }, (_, i) => `${ORIGIN}/page${i}`), delay: 15 })
    await runRefresh(h)
    assert.equal(h.state.fetched.length, 13)
    assert.equal(h.state.maxInflight, core.SAVE_CONCURRENCY)
  })
})

describe('Service worker: static structure', () => {
  test('install warms /, /search and /offline via allSettled inside Promise.race', async () => {
    const h = loadSw()
    const ps = []
    h.listeners.install[0]({ waitUntil: (p) => ps.push(p) })
    assert.equal(ps.length, 1)
    await Promise.all(ps)
    assert.deepEqual([...h.state.adds].sort(), ['/', '/offline', '/search'])
    assert.deepEqual(h.state.timeouts, [10000])
    const src = read('app/sw.ts')
    const m = /Promise\.race\(\[([\s\S]*?)\]\)\.catch/.exec(src)
    assert.ok(m, 'Promise.race([...]).catch present')
    assert.match(m[1], /Promise\.allSettled\(\[[^\]]*c\.add\("\/"\)[^\]]*c\.add\("\/search"\)[^\]]*c\.add\(OFFLINE_URL\)/)
  })
  test('pages rule keeps maxEntries 128 (30 day last-used expiry)', () => {
    const h = loadSw()
    const exp = h.pagesRule.handler.plugins.find((p) => p.options && p.options.maxEntries !== undefined)
    assert.equal(exp.options.maxEntries, 128)
    assert.equal(exp.options.maxAgeFrom, 'last-used')
    assert.match(read('app/sw.ts'), /maxEntries: 128, maxAgeSeconds: 30 \* DAY/)
  })
  test('still exactly 11 runtime cache names', () => {
    const h = loadSw()
    const names = h.rules.filter((r) => r.handler.cacheName !== undefined).map((r) => r.handler.cacheName)
    assert.equal(names.length, 11)
    assert.equal(h.rules[0].handler.constructor.name, 'NetworkOnly')
    assert.deepEqual([...names].sort(), [
      'cross-origin', 'google-fonts', 'next-data', 'others', 'pages', 'pages-rsc',
      'static-data-assets', 'static-font-assets', 'static-image-assets', 'static-js-assets', 'static-style-assets',
    ])
  })
  test('serwist listeners are registered', () => {
    const h = loadSw()
    assert.equal(h.state.addEventListeners, true)
    assert.equal(h.options.skipWaiting, true)
  })
})

// ---------------------------------------------------------------- OfflineSaver
function loadSaver() {
  const mod = { exports: {} }
  const req = (id) => {
    if (id === 'react') return { useEffect() {} }
    if (id === 'react/jsx-runtime') return {}
    if (id === '../../lib/offline/core.mjs') return core
    throw new Error(`unexpected require("${id}") from OfflineSaver.tsx`)
  }
  const rel = 'app/components/offline/OfflineSaver.tsx'
  new vm.Script(`(function (exports, require, module) {${transpile(rel)}\n})`, { filename: rel })
    .runInThisContext()(mod.exports, req, mod)
  return mod.exports.startOfflineSaver
}

function saverEnv({ onLine = true, saveData, serviceWorker = true, idle = true, deferReady = false } = {}) {
  const posted = []
  const calls = { removed: [], cancelledIdle: [], clearedTimeout: [], timeouts: [] }
  const online = []
  const idleCbs = []
  const timeoutCbs = []
  const nav = { onLine, connection: saveData === undefined ? undefined : { saveData } }
  const registration = { active: { postMessage: (m) => posted.push(m) } }
  let resolveReady
  if (serviceWorker) {
    nav.serviceWorker = { ready: deferReady ? new Promise((r) => { resolveReady = () => r(registration) }) : Promise.resolve(registration) }
  }
  const win = {
    addEventListener: (t, l) => { assert.equal(t, 'online'); online.push(l) },
    removeEventListener: (t, l) => { calls.removed.push([t, l]) },
    setTimeout: (cb, ms) => { timeoutCbs.push(cb); calls.timeouts.push(ms); return 99 },
    clearTimeout: (h) => calls.clearedTimeout.push(h),
  }
  if (idle) {
    win.requestIdleCallback = (cb) => { idleCbs.push(cb); return 7 }
    win.cancelIdleCallback = (h) => calls.cancelledIdle.push(h)
  }
  return { nav, win, posted, calls, online, idleCbs, timeoutCbs, ready: () => resolveReady() }
}
const flush = () => new Promise((r) => setImmediate(r))

describe('OfflineSaver: startOfflineSaver', () => {
  const start = (env) => loadSaver()(env) // lazy: core is imported in before()

  test('posts the save message once when allowed', async () => {
    const e = saverEnv({ saveData: false })
    start({ navigator: e.nav, window: e.win })
    await flush()
    assert.deepEqual(e.posted, [], 'waits for idle')
    assert.equal(e.idleCbs.length, 1)
    e.idleCbs[0]()
    assert.deepEqual(e.posted, [{ type: core.SAVE_POSTS_MESSAGE }])
  })
  test('uses setTimeout when requestIdleCallback is unavailable', async () => {
    const e = saverEnv({ idle: false })
    start({ navigator: e.nav, window: e.win })
    await flush()
    assert.equal(e.timeoutCbs.length, 1)
    e.timeoutCbs[0]()
    assert.deepEqual(e.posted, [{ type: core.SAVE_POSTS_MESSAGE }])
  })
  test('posts nothing while offline', async () => {
    const e = saverEnv({ onLine: false })
    start({ navigator: e.nav, window: e.win })
    await flush()
    e.idleCbs[0]()
    assert.deepEqual(e.posted, [])
  })
  test('posts nothing with saveData', async () => {
    const e = saverEnv({ saveData: true })
    start({ navigator: e.nav, window: e.win })
    await flush()
    e.idleCbs[0]()
    e.online[0]()
    assert.deepEqual(e.posted, [])
  })
  test('returns quietly without serviceWorker', () => {
    const e = saverEnv({ serviceWorker: false })
    const cleanup = start({ navigator: e.nav, window: e.win })
    assert.equal(typeof cleanup, 'function')
    assert.equal(e.online.length, 0)
    cleanup()
    assert.deepEqual(e.calls.removed, [])
  })
  test('posts again when the connection returns', async () => {
    const e = saverEnv({ onLine: false })
    start({ navigator: e.nav, window: e.win })
    await flush()
    e.idleCbs[0]()
    assert.equal(e.posted.length, 0)
    e.nav.onLine = true
    assert.equal(e.online.length, 1)
    e.online[0]()
    assert.deepEqual(e.posted, [{ type: core.SAVE_POSTS_MESSAGE }])
  })
  test('cleanup removes the online listener, cancels the idle callback and stops posting', async () => {
    const e = saverEnv()
    const cleanup = start({ navigator: e.nav, window: e.win })
    await flush()
    cleanup()
    assert.deepEqual(e.calls.removed, [['online', e.online[0]]])
    assert.deepEqual(e.calls.cancelledIdle, [7])
    e.idleCbs[0]()
    e.online[0]()
    assert.deepEqual(e.posted, [])
  })
  test('cleanup clears a pending setTimeout fallback', async () => {
    const e = saverEnv({ idle: false })
    const cleanup = start({ navigator: e.nav, window: e.win })
    await flush()
    cleanup()
    assert.deepEqual(e.calls.clearedTimeout, [99])
    assert.deepEqual(e.calls.cancelledIdle, [])
  })
  for (const idle of [true, false]) {
    const env = idle ? 'requestIdleCallback' : 'setTimeout'
    test(`online before ready (fired twice) posts nothing until ready, then exactly once with no idle scheduled (${env})`, async () => {
      const e = saverEnv({ idle, deferReady: true })
      start({ navigator: e.nav, window: e.win })
      e.online[0]()
      e.online[0]()
      await flush()
      assert.deepEqual(e.posted, [], 'nothing before ready')
      e.ready()
      await flush()
      assert.deepEqual(e.posted, [{ type: core.SAVE_POSTS_MESSAGE }], 'exactly one message after ready')
      assert.equal(e.idleCbs.length, 0)
      assert.equal(e.timeoutCbs.length, 0)
    })
    test(`normal idle path still sends once after ready (${env})`, async () => {
      const e = saverEnv({ idle, deferReady: true })
      start({ navigator: e.nav, window: e.win })
      await flush()
      e.ready()
      await flush()
      assert.deepEqual(e.posted, [])
      const cbs = idle ? e.idleCbs : e.timeoutCbs
      assert.equal(cbs.length, 1)
      cbs[0]()
      assert.deepEqual(e.posted, [{ type: core.SAVE_POSTS_MESSAGE }])
    })
  }
  test('after the pending-at-ready send, a later online event sends again', async () => {
    const e = saverEnv({ deferReady: true })
    start({ navigator: e.nav, window: e.win })
    e.online[0]()
    e.ready()
    await flush()
    assert.equal(e.posted.length, 1)
    e.online[0]()
    assert.equal(e.posted.length, 2)
    assert.deepEqual(e.posted, [{ type: core.SAVE_POSTS_MESSAGE }, { type: core.SAVE_POSTS_MESSAGE }])
  })
  test('cleanup before ready with a pending online event posts nothing', async () => {
    const e = saverEnv({ deferReady: true })
    const cleanup = start({ navigator: e.nav, window: e.win })
    e.online[0]()
    cleanup()
    e.ready()
    await flush()
    assert.deepEqual(e.posted, [])
    assert.equal(e.idleCbs.length, 0)
  })
  test('cleanup before the worker is ready schedules nothing', async () => {
    const e = saverEnv()
    const cleanup = start({ navigator: e.nav, window: e.win })
    cleanup()
    await flush()
    assert.equal(e.idleCbs.length, 0)
    assert.deepEqual(e.posted, [])
  })
})

// ---------------------------------------------------------------- Wiring (static)
describe('Wiring', () => {
  test('OfflineSaver calls startOfflineSaver({ navigator, window }) with no casts', () => {
    const src = read('app/components/offline/OfflineSaver.tsx')
    assert.match(src, /startOfflineSaver\(\{ navigator, window \}\)/)
    assert.doesNotMatch(src, /as unknown as/)
  })
  test('layout imports and mounts <OfflineSaver /> exactly once', () => {
    const src = read('app/layout.tsx')
    assert.match(src, /import OfflineSaver from ["']\.\/components\/offline\/OfflineSaver["']/)
    assert.equal((src.match(/<OfflineSaver\s*\/>/g) || []).length, 1)
  })
  test('/offline page is noindex with Home/Search links, TryAgainButton and SavedPosts', () => {
    const src = read('app/offline/page.tsx')
    assert.match(src, /robots:\s*\{\s*index:\s*false/)
    assert.match(src, /<a href="\/"[^>]*>Home<\/a>/)
    assert.match(src, /<a href="\/search"[^>]*>Search<\/a>/)
    assert.match(src, /<TryAgainButton/)
    assert.match(src, /<SavedPosts/)
  })
  test('SavedPosts uses savedPostsFromCache; TryAgainButton reloads', () => {
    assert.match(read('app/components/offline/SavedPosts.tsx'), /savedPostsFromCache\(/)
    assert.match(read('app/components/offline/TryAgainButton.tsx'), /location\.reload\(\)/)
  })
  test('app/offline.mdx is gone', () => {
    assert.equal(exists('app/offline.mdx'), false)
  })
  test('sitemap config excludes /offline', () => {
    const cfg = require(path.join(ROOT, 'next-sitemap.config.js'))
    assert.ok(cfg.exclude.includes('/offline'))
  })
  test('PostLicense has no external image and still links to the CC BY-NC-ND 4.0 deed', () => {
    const src = read('app/components/PostLicense.tsx')
    assert.ok(!/<img/.test(src), 'no <img>')
    assert.ok(!src.includes('i.creativecommons.org'), 'no external image host')
    assert.ok(src.includes('creativecommons.org/licenses/by-nc-nd/4.0/'))
    assert.ok(src.includes('CC BY-NC-ND 4.0'))
  })
})

describe('Harness hygiene', () => {
  test('a run leaves git status and public/search-index.json unchanged and finishes within 30 s', (t) => {
    const now = gitStatus()
    assert.equal(indexSha(), indexShaBefore, 'public/search-index.json changed during the run')
    if (gitBefore !== null && now !== null) assert.equal(now, gitBefore)
    assert.ok(Date.now() - STARTED < 30000, 'offline tests must run in < 30 s')
    if (gitBefore === null || now === null) t.skip('git unavailable')
  })
})

after(() => {})
