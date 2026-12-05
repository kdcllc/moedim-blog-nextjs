'use strict'
// Tests for the draft feature: the contract truth table (app/lib/posts/draft.mjs), parity of the PostsService mirror,
// exclusion in every producer (PostsService, RSS, llms.txt, search index, newsletter) over a scratch root, and the real
// repository's draft posts being absent from every published output. Fixtures live in os.tmpdir(); no network.
// Run: node --test scripts/drafts.test.js
const { test, describe, before, after } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const vm = require('node:vm')
const { spawnSync } = require('node:child_process')

const ROOT = path.resolve(__dirname, '..')
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8')
const matter = require(path.join(ROOT, 'node_modules', 'gray-matter'))
const TS = require(path.join(ROOT, 'node_modules', 'typescript'))
const { buildFeedXml } = require('./gen-rss.js')
const { buildLlmsTxt } = require('./gen-llms.js')
const { buildIndex } = require('./gen-search-index.js')

const PROBE = 'zz-draft-probe-post'
const PROBE_TAG = 'zzdraftprobetag'
const SITE = 'https://moedim.dev'

const CASES = [
  [{ draft: true }, true],
  [{ draft: 'true' }, true],
  [{ draft: ' TRUE ' }, true],
  [{}, false],
  [{ draft: false }, false],
  [{ draft: 'false' }, false],
  [{ draft: 'yes' }, false],
  [{ draft: 1 }, false],
  [{ draft: null }, false],
  [null, false],
  [undefined, false],
  ['x', false],
]

// Node 22 require(esm): synchronous, so describe-time code can use it.
const contract = require(path.join(ROOT, 'app/lib/posts/draft.mjs'))
let posts // the REAL PostsService module exports, loaded over vm
const tmpDirs = []
const gitStatus = () => {
  const r = spawnSync('git', ['status', '--porcelain', '--untracked-files=all'], { cwd: ROOT, encoding: 'utf8' })
  return r.status === 0 ? r.stdout : null
}
let gitBefore

// Loads the real PostsService.ts (transpile + vm, pattern of related.test.js). Calls must run with cwd = the chosen root.
const loadPostsService = () => {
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
  return load('app/components/PostsService.ts')
}
const inRoot = (root, fn) => {
  const prev = process.cwd()
  process.chdir(root)
  try {
    return fn()
  } finally {
    process.chdir(prev)
  }
}

const probeSource = ({ draft, title = true }) =>
  ['---', title ? 'title: Probe Post' : null, 'date: 2024/1/2', 'description: A probe.', `tags: ${PROBE_TAG}`, `tag: ${PROBE_TAG}`, 'author: Probe Author', draft, '---', 'Probe body text.', '']
    .filter((l) => l !== null && l !== undefined)
    .join('\n')

// Scratch root: a copy of posts/ plus what the producers read, and one probe post.
const makeScratch = (probe) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'drafts-test-'))
  tmpDirs.push(root)
  fs.cpSync(path.join(ROOT, 'posts'), path.join(root, 'posts'), { recursive: true })
  fs.cpSync(path.join(ROOT, 'app/lib/series'), path.join(root, 'app/lib/series'), { recursive: true })
  fs.mkdirSync(path.join(root, 'app/about'), { recursive: true })
  fs.copyFileSync(path.join(ROOT, 'app/about/about.md'), path.join(root, 'app/about/about.md'))
  fs.mkdirSync(path.join(root, 'app/photos'), { recursive: true })
  fs.copyFileSync(path.join(ROOT, 'app/photos/page.tsx'), path.join(root, 'app/photos/page.tsx'))
  if (probe) fs.writeFileSync(path.join(root, 'posts', PROBE + '.md'), probe)
  return root
}

const realSlugs = () => fs.readdirSync(path.join(ROOT, 'posts')).filter((f) => f.endsWith('.md')).map((f) => f.slice(0, -3))
const slugsOf = (list) => list.map((p) => p.slug)

before(() => {
  gitBefore = gitStatus()
  posts = loadPostsService()
})
after(() => {
  for (const d of tmpDirs) fs.rmSync(d, { recursive: true, force: true })
  assert.equal(gitStatus(), gitBefore, 'the run must not change git status')
})

describe('draft contract', () => {
  test('DRAFT_FIELD is "draft"', () => {
    assert.equal(contract.DRAFT_FIELD, 'draft')
  })
  for (const [input, expected] of CASES) {
    test(`isDraft(${JSON.stringify(input)}) === ${expected}`, () => {
      assert.equal(contract.isDraft(input), expected)
    })
  }
  test('the truth table has 12 cases', () => {
    assert.equal(CASES.length, 12)
  })
})

describe('PostsService mirror parity', () => {
  test('isDraftPost is exported as a function', () => {
    assert.equal(typeof posts.isDraftPost, 'function')
  })
  for (const [input] of CASES) {
    test(`isDraftPost agrees with isDraft for ${JSON.stringify(input)}`, () => {
      assert.equal(posts.isDraftPost(input), contract.isDraft(input))
    })
  }
})

describe('PostsService exclusion over a scratch root', () => {
  let draftRoot
  let liveRoot
  before(() => {
    draftRoot = makeScratch(probeSource({ draft: 'draft: true' }))
    liveRoot = makeScratch(probeSource({ draft: null }))
  })

  test('precondition: the probe file exists and parses as a draft', () => {
    const data = matter(fs.readFileSync(path.join(draftRoot, 'posts', PROBE + '.md'), 'utf8')).data
    assert.equal(data.draft, true)
    assert.equal(contract.isDraft(data), true)
  })

  for (const order of ['desc', 'asc']) {
    test(`getPostMetadata('${order}') omits the draft probe and keeps every non-draft file`, () => {
      const list = inRoot(draftRoot, () => posts.getPostMetadata(order))
      const got = slugsOf(list)
      assert.ok(!got.includes(PROBE))
      assert.deepEqual([...got].sort(), realSlugs().filter((s) => !contract.isDraft(matter(read(`posts/${s}.md`)).data)).sort())
    })
  }

  test('getSlugParams, getAllTags, getPostsByTag omit the draft probe', () => {
    inRoot(draftRoot, () => {
      assert.ok(!posts.getSlugParams().some((p) => p.slug === PROBE))
      assert.ok(!posts.getAllTags().some((t) => t.slug === PROBE_TAG || t.tag === PROBE_TAG))
      assert.deepEqual(posts.getPostsByTag(PROBE_TAG), [])
    })
  })

  test('true positive: without the draft line the probe appears in every PostsService view', () => {
    inRoot(liveRoot, () => {
      assert.ok(slugsOf(posts.getPostMetadata('desc')).includes(PROBE))
      assert.ok(slugsOf(posts.getPostMetadata('asc')).includes(PROBE))
      assert.ok(posts.getSlugParams().some((p) => p.slug === PROBE))
      assert.ok(posts.getAllTags().some((t) => t.slug === PROBE_TAG))
      assert.deepEqual(slugsOf(posts.getPostsByTag(PROBE_TAG)), [PROBE])
    })
  })
})

describe('producers over a scratch root', () => {
  let draftRoot
  let untitledRoot
  let liveRoot
  before(() => {
    draftRoot = makeScratch(probeSource({ draft: 'draft: true' }))
    untitledRoot = makeScratch(probeSource({ draft: 'draft: "true"', title: false }))
    liveRoot = makeScratch(probeSource({ draft: null }))
  })

  test('buildFeedXml omits the draft probe', async () => {
    const xml = await buildFeedXml(draftRoot)
    assert.ok(xml.includes('<rss'), 'precondition: a real feed was produced')
    assert.ok(!xml.includes(PROBE))
  })
  test('buildLlmsTxt omits the draft probe', async () => {
    const txt = await buildLlmsTxt(draftRoot, SITE)
    assert.ok(txt.includes('/posts/'), 'precondition: posts are listed')
    assert.ok(!txt.includes(PROBE))
  })
  test('buildIndex omits the draft probe and its tag', () => {
    const json = JSON.stringify(buildIndex(draftRoot))
    assert.ok(json.includes('"post:'), 'precondition: posts are indexed')
    assert.ok(!json.includes(PROBE))
    assert.ok(!json.includes(PROBE_TAG))
  })
  test('a draft with no title does not make buildIndex throw, and is still excluded everywhere', async () => {
    assert.doesNotThrow(() => buildIndex(untitledRoot))
    assert.ok(!JSON.stringify(buildIndex(untitledRoot)).includes(PROBE))
    assert.ok(!(await buildFeedXml(untitledRoot)).includes(PROBE))
    assert.ok(!(await buildLlmsTxt(untitledRoot, SITE)).includes(PROBE))
  })
  test('control: a NON-draft probe with no title does make buildIndex throw (the draft check is what spares it)', () => {
    const root = makeScratch(probeSource({ draft: null, title: false }))
    assert.throws(() => buildIndex(root), /missing or empty title/)
  })

  test('buildFeedXml with no published posts has no item and a fixed epoch lastBuildDate', async () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'drafts-empty-feed-'))
    tmpDirs.push(root)
    try {
      fs.mkdirSync(path.join(root, 'posts'))
      fs.writeFileSync(path.join(root, 'posts', 'a-draft.md'), probeSource({ draft: 'draft: true' }))
      fs.writeFileSync(path.join(root, 'posts', 'b-draft.md'), probeSource({ draft: 'draft: "true"' }))
      const xml = await buildFeedXml(root)
      assert.ok(xml.includes('<rss'), 'precondition: a real feed was produced')
      assert.ok(!xml.includes('<item>'), 'no item for all-draft posts')
      assert.ok(xml.includes('<lastBuildDate>Thu, 01 Jan 1970 00:00:00 GMT</lastBuildDate>'), 'lastBuildDate is pinned to the epoch')
    } finally {
      fs.rmSync(root, { recursive: true, force: true })
    }
  })

  test('true positive: without the draft line the probe is in the feed, llms.txt and the index', async () => {
    assert.ok((await buildFeedXml(liveRoot)).includes(PROBE))
    assert.ok((await buildLlmsTxt(liveRoot, SITE)).includes(`${SITE}/posts/${PROBE}`))
    assert.ok(JSON.stringify(buildIndex(liveRoot)).includes(`/posts/${PROBE}`))
  })
})

describe('newsletter notifier', () => {
  // The CLI needs Azure storage and ACS credentials after it builds the posts list, so it has no offline mode that
  // reveals the list; this is a source-level assertion.
  const src = read('api/scripts/notify-subscribers.mjs')
  test('imports isDraft from the draft contract', () => {
    assert.match(src, /const \{ isDraft \} = await import\(new URL\('\.\.\/\.\.\/app\/lib\/posts\/draft\.mjs', import\.meta\.url\)\.href\)/)
    assert.ok(fs.existsSync(path.join(ROOT, 'app/lib/posts/draft.mjs')), 'the imported path exists')
  })
  test('filters the posts list by !isDraft before mapping it', () => {
    const start = src.indexOf('const posts = readdirSync(dir)')
    assert.ok(start > 0)
    const chain = src.slice(start, src.indexOf('const { TableClient }', start))
    const filterAt = chain.search(/\.filter\(\(\{ data \}\) => !isDraft\(data\)\)/)
    const mapAt = chain.search(/\.map\(\(\{ f, data \}\)/)
    assert.ok(filterAt > 0, 'a filter on !isDraft(data) exists')
    assert.ok(mapAt > filterAt, 'the draft filter runs before the posts are mapped')
  })
})

describe('real repository drafts', () => {
  const drafts = realSlugs().filter((s) => contract.isDraft(matter(read(`posts/${s}.md`)).data))
  test(`draft posts are absent from every published output (${drafts.length} drafts today; vacuous when 0)`, async (t) => {
    t.diagnostic(drafts.length ? `checking ${drafts.length} drafts: ${drafts.join(', ')}` : 'no drafts in posts/: passes vacuously')
    const meta = slugsOf(inRoot(ROOT, () => posts.getPostMetadata()))
    const index = JSON.stringify(buildIndex(ROOT))
    const feed = await buildFeedXml(ROOT)
    const llms = await buildLlmsTxt(ROOT, SITE)
    const sitemaps = fs.readdirSync(path.join(ROOT, 'public')).filter((f) => /^sitemap.*\.xml$/.test(f)).sort().map((f) => `public/${f}`)
    assert.ok(sitemaps.length > 0, 'precondition: at least one committed public/sitemap*.xml')
    const committed = ['public/feed.xml', ...sitemaps].map((f) => [f, read(f)])
    assert.ok(meta.length > 0 && index.includes('"post:') && feed.includes('<rss') && llms.includes('/posts/'), 'precondition: outputs are non-empty')
    for (const slug of drafts) {
      assert.ok(!meta.includes(slug), `${slug} in getPostMetadata`)
      assert.ok(!index.includes(`/posts/${slug}`), `${slug} in search index`)
      assert.ok(!feed.includes(`/posts/${slug}`), `${slug} in buildFeedXml`)
      assert.ok(!llms.includes(`/posts/${slug}`), `${slug} in llms.txt`)
      for (const [f, text] of committed) assert.ok(!text.includes(`/posts/${slug}`), `${slug} in ${f}`)
    }
  })
})
