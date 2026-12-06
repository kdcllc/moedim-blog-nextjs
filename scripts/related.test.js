'use strict'
// Tests for related posts: ranking module (app/lib/related/related.mjs), its use on the real posts, and the static wiring
// of RelatedPosts.tsx / app/posts/[slug]/page.tsx / PostsService.ts.
// Read-only for the repo; no network. RELATED_TEST_ROOT points at an alternate repo copy (used for mutation checks).
// Run: node --test scripts/related.test.js
const { test, describe, before, after } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const { pathToFileURL } = require('node:url')
const { spawnSync } = require('node:child_process')

const STARTED = Date.now()
const REAL_ROOT = path.resolve(__dirname, '..')
const ROOT = process.env.RELATED_TEST_ROOT ? path.resolve(process.env.RELATED_TEST_ROOT) : REAL_ROOT
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8')
// gray-matter always comes from the real repo so copies need nothing extra.
const matter = require(path.join(REAL_ROOT, 'node_modules', 'gray-matter'))
// Draft rule: the one contract in app/lib/posts/draft.mjs (never hand-copied). Drafts are excluded from every published output.
const { isDraft } = require(path.join(REAL_ROOT, 'app/lib/posts/draft.mjs'))
const publishedPostFiles = () =>
  fs.readdirSync(path.join(ROOT, 'posts')).filter((f) => f.endsWith('.md') && !isDraft(matter(fs.readFileSync(path.join(ROOT, 'posts', f), 'utf8')).data))

const gitStatus = () => {
  const r = spawnSync('git', ['status', '--porcelain', '--untracked-files=all'], { cwd: REAL_ROOT, encoding: 'utf8' })
  return r.status === 0 ? r.stdout : null
}
let gitBefore
let mod
let relatedPosts
before(async () => {
  gitBefore = gitStatus()
  mod = await import(pathToFileURL(path.join(ROOT, 'app/lib/related/related.mjs')).href)
  relatedPosts = mod.relatedPosts
})
after(() => {
  assert.equal(gitStatus(), gitBefore, 'the run must not change git status')
  assert.ok(Date.now() - STARTED < 30000, 'the run must take < 30 s')
})

// ---------------------------------------------------------------- Fixtures
const DAY = 86400000
const iso = (ms) => new Date(ms).toISOString().slice(0, 10)
const BASE = Date.UTC(2020, 5, 15)
const mk = (slug, offsetDays, tags) => ({ slug, date: iso(BASE + offsetDays * DAY), tags })
const slugs = (list) => list.map((p) => p.slug)
const deepFreeze = (o) => {
  Object.values(o).forEach((v) => v && typeof v === 'object' && deepFreeze(v))
  return Object.freeze(o)
}

// The REAL app/components/PostsService.ts getPostMetadata(), transpiled and run in vm (pattern of search.test.js), rooted at ROOT.
const vm = require('node:vm')
const TS = require(path.join(REAL_ROOT, 'node_modules', 'typescript'))
const loadPosts = () => {
  const cache = new Map()
  const transpile = (rel) =>
    TS.transpileModule(read(rel), { compilerOptions: { module: TS.ModuleKind.CommonJS, target: TS.ScriptTarget.ES2019, esModuleInterop: true } }).outputText
  const load = (rel) => {
    if (cache.has(rel)) return cache.get(rel).exports
    const m = { exports: {} }
    cache.set(rel, m)
    const req = (id) => {
      if (id === 'react') return { cache: (fn) => fn }
      if (id === 'fs') return fs
      if (id === 'gray-matter') return matter
      if (id === './readingTime') return load('app/components/readingTime.ts')
      if (id === './PostMetadata') return load('app/components/PostMetadata.ts')
      throw new Error(`unexpected require("${id}") from ${rel}`)
    }
    new vm.Script(`(function (exports, require, module) {${transpile(rel)}\n})`, { filename: rel }).runInThisContext()(m.exports, req, m)
    return m.exports
  }
  const svc = load('app/components/PostsService.ts')
  const prev = process.cwd()
  process.chdir(ROOT)
  try {
    return svc.getPostMetadata('desc')
  } finally {
    process.chdir(prev)
  }
}
const neighbours = (all, slug) => {
  const i = all.findIndex((p) => p.slug === slug)
  return [all[i + 1], i > 0 ? all[i - 1] : undefined].filter(Boolean).map((p) => p.slug)
}

// ---------------------------------------------------------------- Ranking
describe('relatedPosts: scoring', () => {
  test('a tag carried by every post scores 0, so the result is just the newest posts', () => {
    const posts = [
      mk('cur', 0, ['common']),
      mk('near', 1, ['common']), // closest in date: would win if "common" counted
      mk('newest', 3000, ['common']),
      mk('older', -500, ['common']),
    ]
    assert.deepEqual(slugs(relatedPosts(posts, 'cur')), ['newest', 'near', 'older'])
  })

  test('a rare shared tag beats a common shared tag even when the common one is closer in date', () => {
    const posts = [
      mk('cur', 0, ['common', 'rare']),
      mk('common-close', 1, ['common']),
      mk('rare-far', 900, ['rare']),
      mk('c1', 2000, ['common']),
      mk('c2', 2001, ['common']),
      mk('c3', 2002, ['common']),
    ]
    assert.deepEqual(slugs(relatedPosts(posts, 'cur', { limit: 2 })), ['rare-far', 'common-close'])
  })

  test('sharing two tags outranks sharing one of them', () => {
    const posts = [
      mk('cur', 0, ['a', 'b']),
      mk('one', 1, ['a']),
      mk('two', 800, ['a', 'b']),
      mk('x1', 900, ['a']),
      mk('x2', 901, ['b']),
    ]
    assert.equal(relatedPosts(posts, 'cur')[0].slug, 'two')
  })

  test('tags are matched ignoring case and surrounding whitespace', () => {
    const posts = [
      mk('cur', 0, ['  Rare Tag ']),
      mk('far-match', 700, ['rare tag']),
      mk('near-other', 1, ['other']),
      mk('o1', 2000, ['other']),
      mk('o2', 2001, ['other']),
    ]
    assert.equal(relatedPosts(posts, 'cur')[0].slug, 'far-match')
  })

  test('duplicate tags on one post count once', () => {
    // m: df 3 (weight ln(8/3)), r: df 2 (weight ln 4). Counting m three times would beat r.
    const posts = [
      mk('cur', 0, ['m', 'r']),
      mk('dups', 1, ['m', 'M', ' m ']),
      mk('rare', 700, ['r']),
      mk('filler-m', 701, ['m']),
      mk('u1', 702, []),
      mk('u2', 703, []),
      mk('u3', 704, []),
      mk('u4', 705, []),
    ]
    assert.equal(relatedPosts(posts, 'cur', { limit: 1 })[0].slug, 'rare')
  })

  test('non-string and blank tags are ignored; missing tags are tolerated', () => {
    const posts = [mk('cur', 0, ['t', 5, null, '   ', undefined]), { slug: 'no-tags', date: iso(BASE + DAY) }, mk('has-t', 900, ['t']), mk('z', 901, ['q'])]
    const out = relatedPosts(posts, 'cur')
    assert.equal(out[0].slug, 'has-t')
    assert.equal(out.length, 3)
  })
})

describe('relatedPosts: ordering', () => {
  test('equal scores: the closer date first', () => {
    const posts = [mk('cur', 0, ['t']), mk('far', 10, ['t']), mk('close', 5, ['t']), mk('x', 800, ['q'])]
    assert.deepEqual(slugs(relatedPosts(posts, 'cur', { limit: 2 })), ['close', 'far'])
  })

  test('equal score and equal distance: the newer post first', () => {
    const posts = [mk('cur', 0, ['t']), mk('before', -5, ['t']), mk('after', 5, ['t']), mk('x', 800, ['q'])]
    assert.deepEqual(slugs(relatedPosts(posts, 'cur', { limit: 2 })), ['after', 'before'])
  })

  test('equal score, distance and date: slug ascending', () => {
    const posts = [mk('cur', 0, ['t']), mk('bb', 5, ['t']), mk('aa', 5, ['t']), mk('cc', 5, ['t']), mk('x', 800, ['q'])]
    assert.deepEqual(slugs(relatedPosts(posts, 'cur', { limit: 3 })), ['aa', 'bb', 'cc'])
  })

  test('unscored posts fill remaining slots newest first, ties by slug', () => {
    const posts = [
      mk('cur', 0, ['t']),
      mk('match', 1, ['t']),
      mk('old', -100, ['q']),
      mk('new-b', 500, ['q']),
      mk('new-a', 500, ['q']),
      mk('mid', 100, ['q']),
    ]
    assert.deepEqual(slugs(relatedPosts(posts, 'cur', { limit: 4 })), ['match', 'new-a', 'new-b', 'mid'])
  })

  test('a post with an unparseable date ranks after dated posts of equal score and in the fill', () => {
    const posts = [mk('cur', 0, ['t']), { slug: 'bad', date: 'not a date', tags: ['t'] }, mk('ok', 400, ['t']), { slug: 'bad2', date: 'nope', tags: [] }, mk('dated', -9000, [])]
    assert.deepEqual(slugs(relatedPosts(posts, 'cur', { limit: 4 })), ['ok', 'bad', 'dated', 'bad2'])
  })

  test('an unparseable date on the current post falls back to date then slug among equal scores', () => {
    const posts = [{ slug: 'cur', date: 'x', tags: ['t'] }, mk('older', -5, ['t']), mk('newer', 5, ['t']), mk('q', 9, ['q'])]
    assert.deepEqual(slugs(relatedPosts(posts, 'cur', { limit: 2 })), ['newer', 'older'])
  })
})

describe('relatedPosts: exclusions', () => {
  const posts = [mk('cur', 0, ['t']), mk('a', 1, ['t']), mk('b', 2, ['t']), mk('c', 3, ['t']), mk('d', 4, ['q'])]

  test('never returns the post itself, even with a duplicate entry for its slug', () => {
    const out = relatedPosts([...posts, mk('cur', 50, ['t'])], 'cur', { limit: 10 })
    assert.ok(!slugs(out).includes('cur'))
    assert.equal(out.length, 4)
  })

  test('never returns an excluded slug, however well it matches', () => {
    const out = relatedPosts(posts, 'cur', { exclude: ['a', 'd'], limit: 10 })
    assert.deepEqual(slugs(out).sort(), ['b', 'c'])
  })

  test('exclude entries that match nothing, or a non-array exclude, are harmless', () => {
    assert.equal(relatedPosts(posts, 'cur', { exclude: ['zzz', 42], limit: 10 }).length, 4)
    assert.equal(relatedPosts(posts, 'cur', { exclude: 'a', limit: 10 }).length, 4)
  })

  test('excluding every other post gives []', () => {
    assert.deepEqual(relatedPosts(posts, 'cur', { exclude: ['a', 'b', 'c', 'd'] }), [])
  })
})

describe('relatedPosts: limit, fill and bad input', () => {
  const posts = [mk('cur', 0, ['t']), mk('a', 1, ['t']), mk('b', 2, ['q']), mk('c', 3, ['q']), mk('d', 4, ['q']), mk('e', 5, ['q'])]

  test('default limit is 3', () => {
    assert.equal(relatedPosts(posts, 'cur').length, 3)
  })
  test('explicit limits (fractions floor)', () => {
    assert.equal(relatedPosts(posts, 'cur', { limit: 1 }).length, 1)
    assert.equal(relatedPosts(posts, 'cur', { limit: 2.9 }).length, 2)
    assert.equal(relatedPosts(posts, 'cur', { limit: 4 }).length, 4)
  })
  test('limit larger than the eligible posts returns all eligible', () => {
    assert.equal(relatedPosts(posts, 'cur', { limit: 99 }).length, 5)
  })
  test('limit Infinity returns all eligible; -Infinity, 0 and negatives return []', () => {
    assert.equal(relatedPosts(posts, 'cur', { limit: Infinity }).length, 5)
    assert.deepEqual(relatedPosts(posts, 'cur', { limit: -Infinity }), [])
    assert.deepEqual(relatedPosts(posts, 'cur', { limit: 0 }), [])
    assert.deepEqual(relatedPosts(posts, 'cur', { limit: -2 }), [])
  })
  test('NaN, undefined and non-number limits fall back to 3', () => {
    for (const limit of [NaN, undefined, '2', null]) assert.equal(relatedPosts(posts, 'cur', { limit }).length, 3, String(limit))
  })
  test('non-object options are ignored', () => {
    for (const o of [null, 'x', 5, undefined]) assert.equal(relatedPosts(posts, 'cur', o).length, 3)
  })
  test('with fewer scored posts than the limit the rest is filled with the newest', () => {
    assert.deepEqual(slugs(relatedPosts(posts, 'cur')), ['a', 'e', 'd'])
  })
  test('an unknown slug returns the newest posts', () => {
    assert.deepEqual(slugs(relatedPosts(posts, 'missing')), ['e', 'd', 'c'])
  })
  test('empty or invalid input gives []', () => {
    assert.deepEqual(relatedPosts([], 'cur'), [])
    for (const bad of [null, undefined, 'x', 5, {}]) assert.deepEqual(relatedPosts(bad, 'cur'), [])
    for (const bad of ['', null, undefined, 5, {}, []]) assert.deepEqual(relatedPosts(posts, bad), [])
  })
  test('non-object entries and entries without a string slug are skipped', () => {
    const messy = [null, 'str', 7, { date: iso(BASE) }, { slug: 5, date: iso(BASE) }, ...posts]
    assert.deepEqual(slugs(relatedPosts(messy, 'cur')), ['a', 'e', 'd'])
  })
  test('duplicate input slugs are returned once, keeping the first occurrence', () => {
    const first = mk('dup', 1, ['t'])
    const second = mk('dup', 9, ['t'])
    const out = relatedPosts([mk('cur', 0, ['t']), first, second, mk('z', 3, ['q'])], 'cur', { limit: 10 })
    assert.equal(out.filter((p) => p.slug === 'dup').length, 1)
    assert.equal(out.find((p) => p.slug === 'dup'), first)
  })
  test('returns the original post objects (extra fields intact)', () => {
    const rich = { ...mk('rich', 1, ['t']), title: 'Rich', coverImage: '/x.jpg' }
    const out = relatedPosts([mk('cur', 0, ['t']), rich], 'cur')
    assert.equal(out[0], rich)
  })
})

describe('relatedPosts: purity', () => {
  test('the input array and its objects are not mutated (order, length, contents)', () => {
    const posts = [mk('z', 50, ['b']), mk('cur', 0, ['a', 'b']), mk('m', 10, ['a']), mk('a', 900, ['b']), mk('k', -40, [])]
    const snapshot = JSON.stringify(posts)
    const refs = [...posts]
    relatedPosts(posts, 'cur', { limit: 4, exclude: ['k'] })
    assert.equal(JSON.stringify(posts), snapshot)
    assert.equal(posts.length, refs.length)
    posts.forEach((p, i) => assert.equal(p, refs[i]))
  })
  test('works on deeply frozen input and options', () => {
    const posts = deepFreeze([mk('cur', 0, ['a']), mk('m', 10, ['a']), mk('n', 20, [])])
    const options = deepFreeze({ limit: 2, exclude: ['n'] })
    assert.deepEqual(slugs(relatedPosts(posts, 'cur', options)), ['m'])
  })
  test('the result is a fresh array each call', () => {
    const posts = [mk('cur', 0, ['a']), mk('m', 10, ['a'])]
    assert.notEqual(relatedPosts(posts, 'cur'), relatedPosts(posts, 'cur'))
  })
})

// ---------------------------------------------------------------- Real posts
describe('relatedPosts on the real posts', () => {
  let all
  before(() => {
    all = loadPosts()
  })

  test('the real posts are loaded from PostsService (newest first, one per file)', () => {
    assert.equal(all.length, publishedPostFiles().length)
    const times = all.map((p) => new Date(p.date).getTime())
    assert.deepEqual(times, [...times].sort((x, y) => y - x))
    assert.ok(all.length >= 20)
    assert.ok(all.every((p) => p.slug && p.date && Array.isArray(p.tags)))
  })

  test('PostNav neighbours: the older neighbour is not newer than the post, the newer one not older', () => {
    const t = (p) => new Date(p.date).getTime()
    all.forEach((post, i) => {
      if (all[i + 1]) assert.ok(t(all[i + 1]) <= t(post), `${post.slug}: older neighbour`)
      if (i > 0) assert.ok(t(all[i - 1]) >= t(post), `${post.slug}: newer neighbour`)
    })
    const s1 = all.findIndex((p) => p.slug === 'discovering-moses-session-1')
    assert.ok(t(all[s1 + 1]) <= t(all[s1]))
  })

  test('discovering-moses-session-1 (PostNav neighbours excluded): sessions 2 and 3 come first', () => {
    const slug = 'discovering-moses-session-1'
    const out = relatedPosts(all, slug, { exclude: neighbours(all, slug) })
    assert.deepEqual(slugs(out).slice(0, 2), ['discovering-moses-session-2', 'discovering-moses-session-3'])
  })

  test('two different Moses posts get different related sets', () => {
    const set = (slug) => slugs(relatedPosts(all, slug, { exclude: neighbours(all, slug) })).sort().join(',')
    assert.notEqual(set('discovering-moses-session-1'), set('discovering-moses-session-6'))
    assert.notEqual(set('discovering-moses-session-1'), set('discovering-moses-burning-bush'))
  })

  test('the Appointed Times post relates to at least two feast posts', () => {
    const slug = 'messianic-perspectives-the-lords-appointed-times'
    const feastPosts = ['messianic-perspectives-passover-2017', 'yom_kippur_and_messiah_of_israel', 'sukkot', 'story_of_hanukkah']
    const out = slugs(relatedPosts(all, slug, { exclude: neighbours(all, slug) }))
    assert.ok(out.filter((s) => feastPosts.includes(s)).length >= 2, out.join(', '))
  })

  test('every post gets exactly 3 related posts, never itself or its PostNav neighbours, no duplicates', () => {
    for (const post of all) {
      const near = neighbours(all, post.slug)
      const out = slugs(relatedPosts(all, post.slug, { exclude: near }))
      assert.equal(out.length, 3, post.slug)
      assert.equal(new Set(out).size, 3, post.slug)
      assert.ok(!out.includes(post.slug), `${post.slug} related to itself`)
      for (const n of near) assert.ok(!out.includes(n), `${post.slug} returned neighbour ${n}`)
    }
  })

  test('related posts are deterministic', () => {
    const slug = 'sukkot'
    assert.deepEqual(slugs(relatedPosts(all, slug)), slugs(relatedPosts([...all].reverse(), slug)))
  })
})

// ---------------------------------------------------------------- Static wiring
describe('Wiring: RelatedPosts and the post page', () => {
  const page = () => read('app/posts/[slug]/page.tsx')
  const compact = (s) => s.replace(/\s+/g, ' ')

  test('page renders <RelatedPosts between <PostLicense and <PostNav', () => {
    const src = page()
    const lic = src.indexOf('<PostLicense')
    const rel = src.indexOf('<RelatedPosts')
    const nav = src.indexOf('<PostNav')
    assert.ok(lic > -1 && rel > -1 && nav > -1, 'all three elements present')
    assert.ok(lic < rel && rel < nav, `order PostLicense(${lic}) < RelatedPosts(${rel}) < PostNav(${nav})`)
  })

  test('page passes the PostNav prev/next slugs as exclude to relatedPosts(all, slug, ...)', () => {
    const src = compact(page())
    assert.match(src, /relatedPosts\(all, slug, \{ exclude: \[navPrev\?\.slug, navNext\?\.slug\]/)
    assert.match(src, /<RelatedPosts posts=\{related\}/)
    assert.match(src, /import \{ relatedPosts \} from "\.\.\/\.\.\/lib\/related\/related\.mjs"/)
    assert.match(src, /<PostNav prev=\{navPrev\} next=\{navNext\}/)
  })

  test('PostsService.ts does not import the related module', () => {
    assert.doesNotMatch(read('app/components/PostsService.ts'), /related/i)
  })

  test('RelatedPosts is a server component: no "use client"', () => {
    assert.doesNotMatch(read('app/components/RelatedPosts.tsx'), /["']use client["']/)
  })

  test('RelatedPosts: h2 "Read next", h3 titles, renders nothing for an empty list', () => {
    const src = read('app/components/RelatedPosts.tsx')
    assert.match(src, /<h2[^>]*>Read next<\/h2>/)
    assert.match(src, /<h3\b[\s\S]*?\{post\.title\}[\s\S]*?<\/h3>/)
    assert.match(src, /if \(posts\.length === 0\) return null/)
    assert.match(src, /aria-labelledby="read-next"/)
    assert.match(src, /id="read-next"/)
  })

  test('RelatedPosts: card focus ring via has-[a:focus-visible]: (not focus-within)', () => {
    const src = read('app/components/RelatedPosts.tsx')
    assert.match(src, /has-\[a:focus-visible\]:ring-2/)
    assert.doesNotMatch(src, /focus-within/)
  })
})
