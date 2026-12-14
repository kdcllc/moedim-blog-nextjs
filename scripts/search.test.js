'use strict'
// Tests for offline search: index generator, search core (normalization, engine, snippets),
// service-worker /search handling and static wiring assertions.
// Read-only for the repo: temp copies live in os.tmpdir(); no network. SEARCH_TEST_ROOT points
// at an alternate repo copy (used for mutation checks), mirroring UI_THEME_ROOT in ui-theme.test.js.
// Run: node --test scripts/search.test.js
const { test, describe, before, after } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const vm = require('node:vm')
const { pathToFileURL } = require('node:url')
const { spawnSync } = require('node:child_process')

const REAL_ROOT = path.resolve(__dirname, '..')
const ROOT = process.env.SEARCH_TEST_ROOT ? path.resolve(process.env.SEARCH_TEST_ROOT) : REAL_ROOT
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8')

// typescript and gray-matter always come from the real repo so copies need nothing extra.
const TS = require(path.join(REAL_ROOT, 'node_modules', 'typescript'))
const MATTER = require(path.join(REAL_ROOT, 'node_modules', 'gray-matter'))

const gen = require(path.join(ROOT, 'scripts', 'gen-search-index.js'))

let core
before(async () => {
  core = await import(pathToFileURL(path.join(ROOT, 'app/lib/search/core.mjs')).href)
})

const tmpDirs = []
after(() => {
  for (const d of tmpDirs) fs.rmSync(d, { recursive: true, force: true })
})

// Draft rule: the one contract in app/lib/posts/draft.mjs (never hand-copied). Drafts are excluded from every published output.
const { isDraft } = require(path.join(REAL_ROOT, 'app/lib/posts/draft.mjs'))
// Published post files only: drafts never reach the search index.
const postFiles = () =>
  fs.readdirSync(path.join(ROOT, 'posts')).filter((f) => f.endsWith('.md') && !isDraft(MATTER(fs.readFileSync(path.join(ROOT, 'posts', f), 'utf8')).data))

// ---------------------------------------------------------------- Generator
describe('Generator: buildIndex', () => {
  const index = gen.buildIndex(ROOT)
  const REQUIRED = ['id', 'kind', 'url', 'title', 'description', 'date', 'tags', 'body']
  const ALLOWED = new Set([...REQUIRED, 'coverImage', 'readingTime'])

  test('version 1 and one doc per post plus About, Contact and Photos', () => {
    assert.equal(index.version, 1)
    assert.equal(index.docs.length, postFiles().length + 3)
    assert.deepEqual(index.docs.slice(-3).map((d) => d.id), ['page:about', 'page:contact', 'page:photos'])
  })

  test('every doc has exactly the contract keys', () => {
    for (const d of index.docs) {
      for (const k of REQUIRED) assert.ok(k in d, `${d.id} missing ${k}`)
      for (const k of Object.keys(d)) assert.ok(ALLOWED.has(k), `${d.id} has unexpected key ${k}`)
      assert.ok(Array.isArray(d.tags))
      for (const t of d.tags) assert.deepEqual(Object.keys(t).sort(), ['name', 'slug'])
      assert.equal(typeof d.body, 'string')
    }
  })

  test('post urls, unique ids, kinds and dates', () => {
    const ids = new Set()
    for (const d of index.docs) {
      assert.ok(!ids.has(d.id), `duplicate id ${d.id}`)
      ids.add(d.id)
    }
    const posts = index.docs.filter((d) => d.kind === 'post')
    assert.equal(posts.length, postFiles().length)
    for (const p of posts) {
      const slug = p.id.slice('post:'.length)
      assert.equal(p.url, '/posts/' + slug)
      assert.ok(postFiles().includes(slug + '.md'))
      assert.match(p.date, /^\d{4}-\d{2}-\d{2}$/)
      assert.ok(p.title.length > 0)
    }
    const pages = index.docs.filter((d) => d.kind === 'page')
    assert.deepEqual(pages.map((p) => [p.url, p.date]), [['/about', null], ['/contact', null], ['/photos', null]])
  })

  test('posts are ordered by date descending then slug descending', () => {
    const posts = index.docs.filter((d) => d.kind === 'post')
    for (let i = 1; i < posts.length; i++) {
      const a = posts[i - 1]
      const b = posts[i]
      assert.ok(a.date >= b.date, `${a.id} (${a.date}) before ${b.id} (${b.date})`)
      if (a.date === b.date) assert.ok(a.id > b.id, `${a.id} should sort after ${b.id}`)
    }
  })

  test('page:about carries About text and page:photos carries captions', () => {
    const about = index.docs.find((d) => d.id === 'page:about')
    assert.ok(about.body.includes('Messianic Judaism is a movement that centers on Jewish teachings'))
    assert.ok(!/<|\{|\}/.test(about.body), 'about body must be plain text')
    const photos = index.docs.find((d) => d.id === 'page:photos')
    assert.ok(photos.body.includes('Red Sea'))
  })

  test('post bodies are plain text without markdown markers', () => {
    for (const d of index.docs.filter((x) => x.kind === 'post')) {
      assert.ok(!/\]\(/.test(d.body), `${d.id} has a markdown link`)
      assert.ok(!/\*\*/.test(d.body), `${d.id} has bold markers`)
      assert.ok(!/^---/.test(d.body), `${d.id} has frontmatter`)
    }
  })

  test('a title-less post makes the script exit 1 and write no file', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'search-gen-'))
    tmpDirs.push(dir)
    fs.mkdirSync(path.join(dir, 'scripts'))
    fs.copyFileSync(path.join(ROOT, 'scripts/gen-search-index.js'), path.join(dir, 'scripts/gen-search-index.js'))
    fs.cpSync(path.join(ROOT, 'posts'), path.join(dir, 'posts'), { recursive: true })
    for (const rel of ['app/about/about.md', 'app/photos/page.tsx', 'app/lib/posts/draft.mjs']) {
      fs.mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true })
      fs.copyFileSync(path.join(ROOT, rel), path.join(dir, rel))
    }
    fs.symlinkSync(path.join(REAL_ROOT, 'node_modules'), path.join(dir, 'node_modules'), 'dir')
    const script = path.join(dir, 'scripts/gen-search-index.js')

    // control: valid tree writes the index into the temp copy only
    const ok = spawnSync(process.execPath, [script], { cwd: dir, encoding: 'utf8' })
    assert.equal(ok.status, 0, ok.stderr)
    const out = path.join(dir, 'public/search-index.json')
    assert.ok(fs.existsSync(out))
    assert.equal(JSON.parse(fs.readFileSync(out, 'utf8')).docs.length, postFiles().length + 3)
    fs.rmSync(path.join(dir, 'public'), { recursive: true })

    fs.writeFileSync(path.join(dir, 'posts/zz-no-title.md'), '---\ndate: 2024/1/1\n---\nBody\n')
    const bad = spawnSync(process.execPath, [script], { cwd: dir, encoding: 'utf8' })
    assert.equal(bad.status, 1)
    assert.match(bad.stderr, /zz-no-title\.md/)
    assert.ok(!fs.existsSync(out), 'no index file may be written on failure')
  })
})

describe('Generator: markdownToText', () => {
  test('drops link URL but keeps link text', () => {
    const t = gen.markdownToText('See [the site](https://example.com/page) now')
    assert.equal(t, 'See the site now')
  })
  test('drops images entirely', () => {
    const t = gen.markdownToText('Before ![a cat](cat.png) after')
    assert.equal(t, 'Before after')
  })
  test('drops heading and emphasis markers', () => {
    const t = gen.markdownToText('## Heading\n\nSome **bold** and *italic* and ~~gone~~ text')
    assert.equal(t, 'Heading Some bold and italic and gone text')
  })
  test('strips frontmatter', () => {
    assert.equal(gen.markdownToText('---\ntitle: X\n---\nHello'), 'Hello')
  })
  test('preserves Hebrew and Greek text verbatim', () => {
    const t = gen.markdownToText('# שָׁלוֹם ἀγάπη\n\nΛόγος **אֱלֹהִים** Sh’mot')
    assert.equal(t, 'שָׁלוֹם ἀγάπη Λόγος אֱלֹהִים Sh’mot')
  })
})

describe('Generator: markdownToText edge cases', () => {
  test('empty ATX heading leaves no hashes and does not swallow the next block', () => {
    for (const md of ['#\n\ntext', '## \n\ntext', '### \n\ntext']) {
      assert.equal(gen.markdownToText(md), 'text', JSON.stringify(md))
    }
    assert.equal(gen.markdownToText('# Title #\n\nbody'), 'Title body')
  })
  test('table without a leading pipe drops pipes and the separator row', () => {
    assert.equal(gen.markdownToText('a | b\n--- | ---\nc | d'), 'a b c d')
  })
  test('table with leading pipes also drops pipes', () => {
    assert.equal(gen.markdownToText('| a | b |\n| --- | --- |\n| c | d |'), 'a b c d')
  })
  test('backslash escapes keep the literal character with no backslash', () => {
    assert.equal(gen.markdownToText('a \\* b'), 'a * b')
    assert.equal(gen.markdownToText('x \\_c\\_ y'), 'x _c_ y')
    assert.equal(gen.markdownToText('a \\` b'), 'a ` b')
    assert.equal(gen.markdownToText('a \\| b'), 'a | b')
    assert.equal(gen.markdownToText('a \\[x\\](y) b'), 'a [x](y) b')
  })
  test('hard line break backslash is dropped', () => {
    assert.equal(gen.markdownToText('Chuck\\ \nnext'), 'Chuck next')
    assert.equal(gen.markdownToText('Chuck\\\nnext'), 'Chuck next')
  })
  test('combined escape sample', () => {
    assert.equal(
      gen.markdownToText('a \\* b \\_c\\_ \\[x\\](y) \\| Chuck\\ \nnext'),
      'a * b _c_ [x](y) | Chuck next',
    )
  })
  test('no doc body in the real index contains a backslash', () => {
    for (const d of gen.buildIndex(ROOT).docs) assert.ok(!d.body.includes('\\'), `${d.id} body has a backslash`)
  })
})

// ---------------------------------------------------------------- Slug parity
describe('Slug parity with PostsService', () => {
  const service = read('app/components/PostsService.ts')

  function extractTagToSlug() {
    const m = service.match(/export\s+const\s+tagToSlug\s*=\s*\(([^)]*)\)\s*(?::\s*string)?\s*=>\s*\{([\s\S]*?)\n\};?/)
    assert.ok(m, 'could not extract tagToSlug body from PostsService.ts')
    const params = m[1].split(',').map((p) => p.split(':')[0].trim()).join(', ')
    return vm.runInNewContext(`(function (${params}) {${m[2]}\n})`)
  }

  const INPUTS = [
    'bible study',
    "men's bible study",
    'Q&A time',
    'Tea & Toast',
    '  Feasts  ',
    'Shavuʿot',
    'a -- b',
    '--x--',
    'Yom Kippur!',
    'acts15',
    'Ünïcode café',
    '',
  ]
  for (const input of INPUTS) {
    test(`tagSlug(${JSON.stringify(input)}) equals tagToSlug`, () => {
      assert.equal(gen.tagSlug(input), extractTagToSlug()(input))
    })
  }

  test('tagSlug known values', () => {
    assert.equal(gen.tagSlug("Men's Bible Study"), 'men-s-bible-study')
    assert.equal(gen.tagSlug(' Q&A '), 'q-a')
  })

  // loadPostsService transpile+vm pattern from ui-theme.test.js
  function loadPostsService() {
    const cache = new Map()
    const reactShim = { cache: (fn) => fn }
    const transpile = (rel) =>
      TS.transpileModule(read(rel), {
        compilerOptions: { module: TS.ModuleKind.CommonJS, target: TS.ScriptTarget.ES2019, esModuleInterop: true },
      }).outputText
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
    const getPostMetadata = (...args) => {
      const prev = process.cwd()
      process.chdir(ROOT)
      try {
        return svc.getPostMetadata(...args)
      } finally {
        process.chdir(prev)
      }
    }
    return { getPostMetadata, tagToSlug: svc.tagToSlug }
  }

  test('per-post tag slug sets equal those from the real PostsService', () => {
    const svc = loadPostsService()
    const index = gen.buildIndex(ROOT)
    const posts = svc.getPostMetadata('desc')
    assert.equal(posts.length, postFiles().length)
    let tagCount = 0
    for (const p of posts) {
      const doc = index.docs.find((d) => d.id === 'post:' + p.slug)
      assert.ok(doc, `no doc for ${p.slug}`)
      const expected = new Set(p.tags.map((t) => svc.tagToSlug(t)))
      const actual = new Set(doc.tags.map((t) => t.slug))
      assert.deepEqual([...actual].sort(), [...expected].sort(), `tags of ${p.slug}`)
      tagCount += actual.size
    }
    assert.ok(tagCount > 20, 'expected posts to carry tags')
  })

  test('every slug in the index equals tagToSlug(name)', () => {
    const svc = loadPostsService()
    for (const d of gen.buildIndex(ROOT).docs) {
      for (const t of d.tags) {
        assert.ok(t.slug.length > 0)
        assert.equal(t.slug, svc.tagToSlug(t.name), `${d.id} tag ${t.name}`)
      }
    }
  })

  test('core.mjs contains no slug function', () => {
    const src = read('app/lib/search/core.mjs')
    assert.ok(!/tagSlug|tagToSlug/.test(src))
    assert.ok(!src.includes('[^a-z0-9]'))
  })
})

// ---------------------------------------------------------------- Normalization
describe('Normalization', () => {
  const EXAMPLES = [
    ['Shavuʿot', 'shavuot'],
    ['Shāvu’ot', 'shavuot'],
    ['Λόγος', 'λογοσ'],
    ['ΛΟΓΟΣ', 'λογοσ'],
    ['ἀγάπη', 'αγαπη'],
    ['שלום', 'שלומ'],
  ]
  for (const [input, expected] of EXAMPLES) {
    test(`normalize(${JSON.stringify(input)}) -> ${JSON.stringify(expected)}`, () => {
      assert.equal(core.normalize(input), expected)
    })
  }

  test('pointed and unpointed Hebrew normalize equally', () => {
    assert.equal(core.normalize('שָׁבוּעוֹת'), core.normalize('שבועות'))
  })

  test('all five Hebrew final letters fold to their medial forms', () => {
    assert.equal(core.normalize('ךםןףץ'), 'כמנפצ')
  })

  test('tokenize: pointed Hebrew word is one token', () => {
    assert.deepEqual(core.tokenize('אֱלֹהִים'), ['אֱלֹהִים'])
  })
  test('tokenize: inner apostrophes keep words whole', () => {
    assert.deepEqual(core.tokenize('Sh’mot'), ['Sh’mot'])
    assert.deepEqual(core.tokenize("Yisra'el"), ["Yisra'el"])
    assert.deepEqual(core.tokenize("Shavuʿot is"), ['Shavuʿot', 'is'])
  })
  test('tokenize: maqaf, spaces and punctuation separate words', () => {
    assert.deepEqual(core.tokenize('אֱלֹהִים־אֶת'), ['אֱלֹהִים', 'אֶת'])
    assert.deepEqual(core.tokenize('one, two; three'), ['one', 'two', 'three'])
  })

  test('normalizeWithMap: non-decreasing map aligned with text', () => {
    for (const s of ['Shavuʿot', 'שָׁבוּעוֹת שלום', 'Λόγος ἀγάπη', 'Ǆ ﬁne', 'plain text']) {
      const { text, map } = core.normalizeWithMap(s)
      assert.equal(map.length, text.length, s)
      for (let i = 1; i < map.length; i++) assert.ok(map[i] >= map[i - 1], `${s} at ${i}`)
      for (const m of map) assert.ok(m >= 0 && m < s.length)
      assert.equal(text, core.normalize(s))
    }
  })

  test('normalizeWithMap maps characters back to their source index', () => {
    const { text, map } = core.normalizeWithMap('aʿb')
    assert.equal(text, 'ab')
    assert.deepEqual(map, [0, 2])
  })
})

// ---------------------------------------------------------------- Engine
const FIXTURE = {
  version: 1,
  docs: [
    {
      id: 'post:guide', kind: 'post', url: '/posts/guide', title: 'Jerusalem Guide', description: 'A guide',
      date: '2024-01-01', tags: [{ name: 'travel', slug: 'travel' }, { name: 'israel', slug: 'israel' }],
      body: 'Notes about the old city.',
    },
    {
      id: 'post:notes', kind: 'post', url: '/posts/notes', title: 'Travel notes', description: 'Notes',
      date: '2024-03-01', tags: [{ name: 'travel', slug: 'travel' }],
      body: 'We visited Jerusalem and walked the walls.',
    },
    {
      id: 'post:names', kind: 'post', url: '/posts/names', title: 'Divine names', description: 'Names',
      date: '2023-05-05', tags: [{ name: 'study', slug: 'study' }, { name: 'israel', slug: 'israel' }],
      body: 'The word אֱלֹהִים appears often in Genesis.',
    },
    {
      id: 'post:plain', kind: 'post', url: '/posts/plain', title: 'Plain Hebrew', description: 'Plain',
      date: '2022-02-02', tags: [{ name: 'study', slug: 'study' }],
      body: 'Without points: אלהים is the plural form.',
    },
    {
      id: 'post:shmot', kind: 'post', url: '/posts/shmot', title: 'Sh’mot', description: 'Exodus',
      date: '2021-01-01', tags: [{ name: 'torah', slug: 'torah' }],
      body: 'The book of Exodus.',
    },
    {
      id: 'post:yisrael', kind: 'post', url: '/posts/yisrael', title: 'People', description: 'People',
      date: '2020-01-01', tags: [{ name: 'torah', slug: 'torah' }],
      body: "The children of Yisra'el left Egypt.",
    },
    {
      id: 'page:about', kind: 'page', url: '/about', title: 'About', description: 'About the site',
      date: null, tags: [], body: 'Welcome to the site.',
    },
  ],
}

describe('Engine over an inline fixture', () => {
  let engine
  before(() => {
    engine = core.createSearchEngine(FIXTURE)
  })
  const ids = (hits) => hits.map((h) => h.doc.id)

  test('title match outranks body match for the same term', () => {
    const hits = engine.search('jerusalem')
    assert.deepEqual(ids(hits), ['post:guide', 'post:notes'])
    assert.ok(hits[0].score > hits[1].score)
  })

  test('prefix query matches', () => {
    assert.ok(ids(engine.search('jerus')).includes('post:guide'))
  })

  test('typo query matches via fuzzy search', () => {
    assert.ok(ids(engine.search('jerusalim')).includes('post:guide'))
  })

  test('diacritic-free query finds diacritic-bearing doc and vice versa', () => {
    assert.ok(ids(engine.search('אלהים')).includes('post:names'))
    assert.ok(ids(engine.search('אֱלֹהִים')).includes('post:plain'))
    assert.ok(ids(engine.search('אלהים')).includes('post:plain'))
    assert.ok(ids(engine.search('shmot')).includes('post:shmot'))
    assert.ok(ids(engine.search('yisrael')).includes('post:yisrael'))
    assert.ok(ids(engine.search('Yisra’el')).includes('post:yisrael'))
  })

  test('Hebrew final-letter variants match', () => {
    assert.ok(ids(engine.search('אלהימ')).includes('post:names'))
  })

  test('multi-term query with no all-terms match falls back to OR', () => {
    const hits = engine.search('jerusalem exodus')
    assert.deepEqual(new Set(ids(hits)), new Set(['post:guide', 'post:notes', 'post:shmot']))
  })

  test('multi-term query prefers docs containing all terms (AND)', () => {
    assert.deepEqual(ids(engine.search('jerusalem walls')), ['post:notes'])
  })

  test('no-match query returns nothing', () => {
    assert.deepEqual(engine.search('qqqzzz'), [])
  })

  test('tag filter keeps only docs carrying the slug', () => {
    const hits = engine.search('', { tag: 'israel' })
    assert.deepEqual(ids(hits), ['post:guide', 'post:names'])
    const q = engine.search('jerusalem', { tag: 'travel' })
    assert.deepEqual(new Set(ids(q)), new Set(['post:guide', 'post:notes']))
    assert.deepEqual(engine.search('jerusalem', { tag: 'torah' }), [])
  })

  test('sort newest orders by date descending with null-dated pages last', () => {
    const hits = engine.search('the', { sort: 'newest' })
    const dates = hits.map((h) => h.doc.date)
    for (let i = 1; i < dates.length; i++) {
      if (dates[i - 1] === null) assert.equal(dates[i], null)
      else if (dates[i] !== null) assert.ok(dates[i - 1] > dates[i], `${dates[i - 1]} before ${dates[i]}`)
    }
    assert.ok(dates.includes(null), 'about page expected among hits')
    assert.equal(dates[dates.length - 1], null)
    assert.equal(hits[0].doc.id, 'post:notes')
  })

  test('empty query returns all docs newest-first', () => {
    const hits = engine.search('')
    assert.deepEqual(ids(hits), ['post:notes', 'post:guide', 'post:names', 'post:plain', 'post:shmot', 'post:yisrael', 'page:about'])
    assert.deepEqual(ids(engine.search('   ')), ids(hits))
  })

  test('limit truncates', () => {
    assert.equal(engine.search('', { limit: 3 }).length, 3)
    assert.deepEqual(ids(engine.search('', { limit: 2 })), ['post:notes', 'post:guide'])
    assert.equal(engine.search('', { limit: 0 }).length, 0)
  })

  test('facets count tags, sorted by count desc then name asc', () => {
    const f = engine.facets(engine.search(''))
    assert.deepEqual(f, [
      { name: 'israel', slug: 'israel', count: 2 },
      { name: 'study', slug: 'study', count: 2 },
      { name: 'torah', slug: 'torah', count: 2 },
      { name: 'travel', slug: 'travel', count: 2 },
    ].sort((a, b) => b.count - a.count || (a.name < b.name ? -1 : 1)))
    const f2 = engine.facets(engine.search('jerusalem'))
    assert.deepEqual(f2, [
      { name: 'travel', slug: 'travel', count: 2 },
      { name: 'israel', slug: 'israel', count: 1 },
    ])
    assert.deepEqual(engine.facets([]), [])
  })

  test('hits carry highlighted title and snippet segments', () => {
    const hit = engine.search('jerusalem')[1]
    assert.equal(hit.doc.id, 'post:notes')
    assert.ok(hit.snippet.some((s) => s.match && core.normalize(s.text) === 'jerusalem'))
    const top = engine.search('jerusalem')[0]
    assert.ok(top.titleSegments.some((s) => s.match && s.text === 'Jerusalem'))
  })

  test('unsupported version throws', () => {
    assert.throws(() => core.createSearchEngine({ version: 2, docs: [] }), /version/)
    assert.throws(() => core.createSearchEngine(null))
  })
})

describe('Engine over the real index', () => {
  let engine
  let index
  before(() => {
    index = gen.buildIndex(ROOT)
    engine = core.createSearchEngine(index)
  })

  test('empty query lists every doc, newest first, pages last', () => {
    const hits = engine.search('')
    assert.equal(hits.length, index.docs.length)
    const dates = hits.map((h) => h.doc.date)
    for (let i = 1; i < dates.length; i++) {
      if (dates[i - 1] === null) assert.equal(dates[i], null)
      else if (dates[i] !== null) assert.ok(dates[i - 1] >= dates[i])
    }
    assert.deepEqual(dates.slice(-2), [null, null])
  })

  test('prefix, typo and diacritic-free queries find real content', () => {
    assert.ok(engine.search('jerus').some((h) => h.doc.id === 'page:photos'))
    assert.ok(engine.search('jerusalim').some((h) => h.doc.id === 'page:photos'))
    assert.ok(engine.search('kingdon').some((h) => h.doc.id === 'post:a-jewish-kingdom'))
    assert.equal(engine.search('a jewish kingdom')[0].doc.id, 'post:a-jewish-kingdom')
  })

  test('tag filter matches exactly the docs carrying the slug', () => {
    const expected = index.docs.filter((d) => d.tags.some((t) => t.slug === 'israel')).map((d) => d.id).sort()
    assert.ok(expected.length > 0)
    const got = engine.search('', { tag: 'israel' }).map((h) => h.doc.id).sort()
    assert.deepEqual(got, expected)
  })

  test('facet counts match a manual tally and are ordered', () => {
    const hits = engine.search('')
    const tally = new Map()
    for (const d of index.docs) for (const t of d.tags) tally.set(t.slug, (tally.get(t.slug) || 0) + 1)
    const f = engine.facets(hits)
    assert.equal(f.length, tally.size)
    for (const e of f) assert.equal(e.count, tally.get(e.slug), e.slug)
    for (let i = 1; i < f.length; i++) {
      assert.ok(f[i - 1].count > f[i].count || (f[i - 1].count === f[i].count && f[i - 1].name <= f[i].name))
    }
  })

  test('limit and OR fallback work over real data', () => {
    assert.equal(engine.search('messianic', { limit: 5 }).length, 5)
    assert.ok(engine.search('sukkot qqqzzzword').length > 0)
  })
})

// ---------------------------------------------------------------- Snippets
describe('Snippets', () => {
  const join = (segs) => segs.map((s) => s.text).join('')

  test('highlight segments reproduce the input exactly', () => {
    const text = 'The Λόγος and אֱלֹהִים said Sh’mot, twice: shmot! End.'
    for (const terms of [['shmot'], ['λογος', 'אלהים'], ['zzz'], []]) {
      assert.equal(join(core.highlight(text, terms)), text)
    }
    assert.deepEqual(core.highlight('', ['a']), [])
  })

  test('highlight flags matching words only', () => {
    const segs = core.highlight('Hello world', ['wor'])
    assert.deepEqual(segs, [
      { text: 'Hello ', match: false },
      { text: 'world', match: true },
    ])
  })

  test('highlight matches across diacritics', () => {
    const segs = core.highlight('x אֱלֹהִים y', ['אלהים'])
    assert.deepEqual(segs.filter((s) => s.match).map((s) => s.text), ['אֱלֹהִים'])
  })

  const LONG = 'alpha '.repeat(60) + 'needle ' + 'omega '.repeat(60)

  test('makeSnippet centers on the first match with ellipses on both truncated sides', () => {
    const TWO = 'alpha '.repeat(60) + 'needle ' + 'omega '.repeat(60) + 'haystack ' + 'omega '.repeat(10)
    const segs = core.makeSnippet(TWO, ['needle', 'haystack'], 20)
    assert.equal(segs[0].text, '…')
    assert.equal(segs[segs.length - 1].text, '…')
    assert.ok(join(segs).includes('needle'), 'window must contain the first match')
    assert.ok(!join(segs).includes('haystack'), 'window must not contain the second, distant match')
    assert.equal(segs.filter((s) => s.match).length, 1)
    const matchIdx = segs.findIndex((s) => s.match)
    assert.equal(segs[matchIdx].text, 'needle')
    const before = join(segs.slice(1, matchIdx))
    const after = join(segs.slice(matchIdx + 1, -1))
    assert.ok(before.length >= 15 && before.length <= 26, `before=${before.length}`)
    assert.ok(after.length >= 15 && after.length <= 26, `after=${after.length}`)
    assert.ok(join(segs).length < 80)
  })

  test('ellipsis only on truncated sides', () => {
    const atStart = core.makeSnippet('needle ' + 'omega '.repeat(60), ['needle'], 20)
    assert.notEqual(atStart[0].text, '…')
    assert.equal(atStart[atStart.length - 1].text, '…')
    const atEnd = core.makeSnippet('alpha '.repeat(60) + 'needle', ['needle'], 20)
    assert.equal(atEnd[0].text, '…')
    assert.notEqual(atEnd[atEnd.length - 1].text, '…')
    const short = core.makeSnippet('a short needle text', ['needle'], 80)
    assert.equal(join(short), 'a short needle text')
    assert.ok(!join(short).includes('…'))
  })

  test('makeSnippet finds a diacritic-free term in diacritic text', () => {
    const segs = core.makeSnippet('The word אֱלֹהִים appears.', ['אלהים'], 80)
    assert.deepEqual(segs.filter((s) => s.match).map((s) => s.text), ['אֱלֹהִים'])
  })

  test('no-match snippet is bounded to 2 * radius plus the ellipsis', () => {
    const radius = 20
    const segs = core.makeSnippet(LONG, ['absent'], radius)
    assert.ok(!segs.some((s) => s.match))
    assert.equal(segs[segs.length - 1].text, '…')
    assert.ok(join(segs).length <= 2 * radius + 1, `len=${join(segs).length}`)
    assert.ok(LONG.startsWith(join(segs.slice(0, -1))))
    const shortText = 'tiny text'
    assert.equal(join(core.makeSnippet(shortText, ['absent'], radius)), shortText)
    assert.deepEqual(core.makeSnippet('', ['x']), [])
  })

  test('segments never contain markup generated by the core', () => {
    const engine = core.createSearchEngine(FIXTURE)
    const all = []
    for (const q of ['jerusalem', 'אלהים', 'the']) {
      for (const h of engine.search(q)) all.push(...h.titleSegments, ...h.snippet)
    }
    all.push(...core.highlight('plain words here', ['words']), ...core.makeSnippet(LONG, ['needle'], 20))
    assert.ok(all.length > 0)
    for (const s of all) assert.ok(!/<mark|<\/mark|<[a-z]/i.test(s.text), s.text)
  })
})

// ---------------------------------------------------------------- Service worker
describe('Service worker: /search handling', () => {
  const sw = read('app/sw.ts')

  test('cacheKeyWillBeUsed is an async arrow property (form the brace matcher expects)', () => {
    assert.match(
      sw,
      /cacheKeyWillBeUsed:\s*async\s*\(/,
      'sw.ts must declare `cacheKeyWillBeUsed: async ({ request }) => {` (arrow-function property); extractCacheKeyFn depends on that form',
    )
  })

  function extractCacheKeyFn() {
    const start = sw.indexOf('cacheKeyWillBeUsed')
    assert.ok(start >= 0, 'cacheKeyWillBeUsed not found in sw.ts')
    const open = sw.indexOf('{', sw.indexOf('=>', start))
    let depth = 0
    let end = -1
    for (let i = open; i < sw.length; i++) {
      if (sw[i] === '{') depth++
      else if (sw[i] === '}' && --depth === 0) {
        end = i
        break
      }
    }
    assert.ok(end > open, 'unbalanced braces in cacheKeyWillBeUsed')
    const valueStart = sw.indexOf(':', start) + 1
    return sw.slice(valueStart, end + 1).trim()
  }

  class StubRequest {
    constructor(url) {
      this.url = url
    }
  }
  class StubURL {
    constructor(url) {
      const m = /^(https?:\/\/[^/?#]+)([^?#]*)(\?[^#]*)?/.exec(url)
      this.origin = m[1]
      this.pathname = m[2] || '/'
      this.search = m[3] || ''
    }
  }
  const ORIGIN = 'https://moedim.test'

  function loadFn() {
    const ctx = { URL: StubURL, Request: StubRequest, self: { location: { origin: ORIGIN } } }
    return vm.runInNewContext(`(${extractCacheKeyFn()})`, ctx)
  }

  for (const p of ['/search?q=a&tag=b', '/search.html?q=a', '/search/?q=a', '/search']) {
    test(`${p} maps to the /search cache key`, async () => {
      const fn = loadFn()
      const out = await fn({ request: new StubRequest(ORIGIN + p) })
      assert.equal(out.url, ORIGIN + '/search')
    })
  }

  test('other URLs are returned unchanged', async () => {
    const fn = loadFn()
    for (const p of ['/posts/x?y=1', '/', '/searching?q=1', '/search-old']) {
      const req = new StubRequest(ORIGIN + p)
      assert.equal(await fn({ request: req }), req, p)
    }
    const cross = new StubRequest('https://other.test/search?q=a')
    assert.equal(await fn({ request: cross }), cross)
  })

  test('install listener warms both "/" and "/search"', () => {
    const install = sw.slice(sw.indexOf('addEventListener("install"'))
    assert.ok(install.includes('c.add("/")'))
    assert.ok(install.includes('c.add("/search")'))
  })

  test('cacheKeyWillBeUsed sits in the "pages" rule', () => {
    const pagesIdx = sw.indexOf('cacheName: "pages"')
    const keyIdx = sw.indexOf('cacheKeyWillBeUsed')
    const nextRule = sw.indexOf('cacheName: "pages-rsc"')
    assert.ok(pagesIdx >= 0 && keyIdx > pagesIdx && keyIdx < nextRule)
  })

  test('cache-name set has exactly 11 names', () => {
    const names = new Set([...sw.matchAll(/cacheName:\s*"([^"]+)"/g)].map((m) => m[1]))
    assert.equal(names.size, 11, [...names].join(', '))
  })
})

// ---------------------------------------------------------------- Wiring
describe('Wiring', () => {
  test('TagChip links to /search#tag= (no crawlable ?tag= URL)', () => {
    const chip = read('app/components/TagChip.tsx')
    assert.match(chip, /href=\{`\/search#tag=\$\{tagToSlug\(tag\)\}`\}/)
    assert.ok(!chip.includes('/tags/'))
  })

  test('SearchView turns #tag= into its URL state on mount and on hashchange', () => {
    const view = read('app/components/search/SearchView.tsx')
    assert.match(view, /window\.location\.hash[\s\S]*?\.get\('tag'\)/)
    assert.match(view, /applyHash\(\);\s*window\.addEventListener\('hashchange', applyHash\)/)
  })

  test('NavLinks LINKS has /search and not /tags, and renders SearchTrigger', () => {
    const nav = read('app/components/NavLinks.tsx')
    const m = /const LINKS = \[([\s\S]*?)\];/.exec(nav)
    assert.ok(m, 'LINKS not found')
    assert.ok(m[1].includes("'/search'"))
    assert.ok(!m[1].includes('/tags'))
    assert.match(nav, /import SearchTrigger from/)
    assert.match(nav, /<SearchTrigger\b/)
  })

  test('exactly one NavLinks SearchTrigger lacks shortcuts={false}', () => {
    const nav = read('app/components/NavLinks.tsx')
    const triggers = nav.match(/<SearchTrigger\b[^>]*\/>/g) || []
    assert.equal(triggers.length, 2)
    assert.equal(triggers.filter((t) => !t.includes('shortcuts={false}')).length, 1)
  })

  test('#mobile-nav className has no gap utility (360px header overflow)', () => {
    const nav = read('app/components/NavLinks.tsx')
    const m = /id="mobile-nav"\s+className="([^"]*)"/.exec(nav)
    assert.ok(m, '#mobile-nav element not found')
    assert.ok(!/(^|\s|:)gap-/.test(m[1]), m[1])
  })

  test('Logo keeps mobile-first sizes', () => {
    const logo = read('app/components/Logo.tsx')
    for (const cls of ['h-8', 'sm:h-10', 'sm:text-[1.25rem]']) assert.ok(logo.includes(cls), cls)
  })

  test('Footer links /search and not /tags', () => {
    const footer = read('app/components/Footer.tsx')
    assert.match(footer, /href="\/search"/)
    assert.ok(!footer.includes('/tags'))
  })

  for (const rel of ['app/tags/page.tsx', 'app/tags/[tag]/page.tsx']) {
    test(`${rel} redirects to /search and is not indexed`, () => {
      const src = read(rel)
      assert.match(src, /import ClientRedirect from/)
      assert.match(src, /<ClientRedirect to=\{?["']\/search/)
      assert.match(src, /robots:\s*\{\s*index:\s*false/)
    })
  }

  test('search page wraps SearchView in Suspense', () => {
    const src = read('app/search/page.tsx')
    assert.match(src, /<Suspense\b[\s\S]*?<SearchView\s*\/>\s*<\/Suspense>/)
  })

  test('SearchResultItem passes a slash-form date to PostMeta', () => {
    const src = read('app/components/search/SearchResultItem.tsx')
    assert.match(src, /<PostMeta\s+date=\{doc\.date\.replace\(\/-\/g,\s*["']\/["']\)\}/)
  })

  test('package.json build generates the index before next build', () => {
    const build = JSON.parse(read('package.json')).scripts.build
    const gi = build.indexOf('gen-search-index.js')
    const nb = build.indexOf('next build')
    assert.ok(gi >= 0, build)
    assert.ok(nb > gi, build)
  })

  test('.gitignore ignores the generated index', () => {
    assert.ok(read('.gitignore').split(/\r?\n/).map((l) => l.trim()).includes('public/search-index.json'))
  })

  test('next-sitemap excludes /tags and /tags/*', () => {
    const src = read('next-sitemap.config.js')
    const mod = { exports: {} }
    vm.runInNewContext(src, { module: mod, process: { env: {} } })
    assert.ok(mod.exports.exclude.includes('/tags'))
    assert.ok(mod.exports.exclude.includes('/tags/*'))
  })
})

// ---------------------------------------------------------------- 07a guards
describe('Audit-corrective static guards', () => {
  test('Head.tsx has no robots meta', () => {
    assert.ok(!/name=["']robots["']/.test(read('app/components/Head.tsx')), 'Head.tsx must not set name="robots"')
  })

  test('NavLinks noscript CSS hides the search trigger outside the media query', () => {
    const nav = read('app/components/NavLinks.tsx')
    const m = /<noscript>[\s\S]*?__html:\s*'([^']*)'/.exec(nav)
    assert.ok(m, 'noscript style string not found')
    const css = m[1]
    const mediaIdx = css.indexOf('@media')
    assert.ok(mediaIdx > 0, 'expected an @media block')
    const before = css.slice(0, mediaIdx)
    assert.ok(
      before.includes('#site-header button[data-search-trigger]{display:none!important}'),
      'desktop rule must precede @media: ' + before,
    )
  })

  test('SearchView registers and removes a popstate listener', () => {
    const src = read('app/components/search/SearchView.tsx')
    assert.match(src, /addEventListener\(\s*['"]popstate['"]/)
    assert.match(src, /removeEventListener\(\s*['"]popstate['"]/)
  })

  test('empty-query status uses singular/plural post/page wording', () => {
    const src = read('app/components/search/SearchView.tsx')
    assert.ok(!src.includes('posts and pages'), 'literal "posts and pages" template must not return')
    assert.match(src, /=== 1 \? 'post' : 'posts'/)
    assert.match(src, /=== 1 \? 'page' : 'pages'/)
    assert.ok(src.includes('No posts or pages'))
  })
})

describe('QA fixes 07c: static guards', () => {
  test('SearchView folds tag facets into a details disclosure', () => {
    const src = read('app/components/search/SearchView.tsx')
    assert.match(src, /<details\b/)
    assert.match(src, /<summary\b/)
    assert.match(src, /Filter by tag \(/)
  })

  test('search page has a noscript fallback', () => {
    const src = read('app/search/page.tsx')
    assert.match(src, /<noscript\b/)
    assert.match(src, /Search needs JavaScript/)
  })

  test('HighlightedText uses the raised mark tint', () => {
    const src = read('app/components/search/HighlightedText.tsx')
    assert.match(src, /bg-accent\/30/)
    assert.doesNotMatch(src, /bg-accent\/15/)
  })

  test('SearchView moves focus to the summary after closing the disclosure', () => {
    const src = read('app/components/search/SearchView.tsx')
    assert.match(src, /querySelector\('summary'\)\?\.focus\(\)/)
  })

  test('SearchView clear-filter controls hand focus to the summary or the search input', () => {
    const src = read('app/components/search/SearchView.tsx')
    // Every self-unmounting clear control routes through the helper; none calls setTag(null) directly.
    assert.equal((src.match(/onClick=\{clearTagAndFocus\}/g) || []).length, 3)
    assert.doesNotMatch(src, /onClick=\{\(\) => setTag\(null\)\}/)
    const helper = src.slice(src.indexOf('const clearTagAndFocus'), src.indexOf('const setSort'))
    assert.match(helper, /setTag\(null\)/)
    // Summary first, search input as the fallback.
    assert.match(helper, /\(detailsRef\.current\?\.querySelector\('summary'\) \?\? inputRef\.current\)\?\.focus\(\)/)
    // The pending flag is consumed on any tag change, so a superseded Clear cannot steal focus later.
    assert.match(helper, /pendingClearFocus\.current = false;\s*if \(tag\) return;/)
    assert.doesNotMatch(helper, /pendingClearFocus\.current \|\| tag/)
  })
})
