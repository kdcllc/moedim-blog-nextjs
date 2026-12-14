'use strict'
// Tests for the companion apps feature: the registry, the /apps page, nav and footer wiring, the post and feast
// contextual links, the llms.txt "Related sites" section and the intro post.
// Components are transpiled with TypeScript and server-rendered with a strict require stub (throws on unknown imports).
// Read-only for the repo; no network. COMPANION_TEST_ROOT points at an alternate repo copy (used for mutation checks).
// Run: node --test scripts/companion-apps.test.js
const { test, describe, before } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const { pathToFileURL } = require('node:url')

const REAL_ROOT = path.resolve(__dirname, '..')
const ROOT = process.env.COMPANION_TEST_ROOT ? path.resolve(process.env.COMPANION_TEST_ROOT) : REAL_ROOT
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8')
const real = (name) => require(path.join(REAL_ROOT, 'node_modules', name))
const TS = real('typescript')
const matter = real('gray-matter')
const sharp = real('sharp')
const React = real('react')
const { renderToStaticMarkup } = real('react-dom/server')
const imp = (rel) => import(pathToFileURL(path.join(ROOT, rel)).href)
const h = React.createElement

const BIBLE_URL = 'https://bible.moedim.dev'
const HANUKKAH_URL = 'https://hanukkah.moedim.dev'
const SHORESH_URL = 'https://shoresh.moedim.dev'
const OLD_NAME = ['Moedim', 'Bible'].join(' ')

let apps
let seo
let cal
let scripture
let CompanionApps

const Link = ({ href, children, className }) => h('a', { href, className }, children)
// next/image stub: a plain <img> that carries the props the page sets (loading is only present when the page sets it).
const NextImage = ({ src, alt, width, height, loading, sizes, className }) => h('img', { src, alt, width, height, loading, sizes, className })
// Transpile a .ts(x) file and evaluate it with a strict require stub that throws on unexpected imports.
function load(rel, extra = {}) {
  const code = TS.transpileModule(read(rel), {
    fileName: path.basename(rel),
    compilerOptions: { module: TS.ModuleKind.CommonJS, target: TS.ScriptTarget.ES2019, jsx: TS.JsxEmit.ReactJSX },
  }).outputText
  const req = (id) => {
    if (id === 'react' || id === 'react/jsx-runtime') return real(id)
    if (id === 'next/link') return { __esModule: true, default: Link }
    if (id === 'next/image') return { __esModule: true, default: NextImage }
    if (id.endsWith('lib/apps/apps.mjs')) return apps
    if (id.endsWith('lib/seo/seo.mjs')) return seo
    if (id.endsWith('lib/feasts/calendar.mjs')) return cal
    if (id.endsWith('lib/scripture/scripture.mjs')) return scripture
    if (id.endsWith('components/PageHero')) return { __esModule: true, default: load('app/components/PageHero.tsx').default }
    if (id.endsWith('components/JsonLd')) return { __esModule: true, default: load('app/components/JsonLd.tsx').default }
    if (extra[id]) return extra[id]
    throw new Error(`unexpected import ${id} (from ${rel})`)
  }
  const m = { exports: {} }
  new Function('require', 'exports', 'module', code)(req, m.exports, m)
  return m.exports
}

before(async () => {
  apps = await imp('app/lib/apps/apps.mjs')
  seo = await imp('app/lib/seo/seo.mjs')
  cal = await imp('app/lib/feasts/calendar.mjs')
  scripture = await imp('app/lib/scripture/scripture.mjs')
  CompanionApps = load('app/components/CompanionApps.tsx').default
})

const count = (html, re) => (html.match(re) || []).length

describe('registry', () => {
  test('three apps in order with exact ids and https moedim.dev urls with trailing slash', () => {
    assert.deepEqual(apps.COMPANION_APPS.map((a) => a.id), ['bible', 'hanukkah', 'shoresh'])
    assert.deepEqual(apps.COMPANION_APPS.map((a) => a.url), [`${BIBLE_URL}/`, `${HANUKKAH_URL}/`, `${SHORESH_URL}/`])
    for (const a of apps.COMPANION_APPS) {
      const u = new URL(a.url)
      assert.equal(u.protocol, 'https:')
      assert.ok(u.hostname.endsWith('.moedim.dev'), a.url)
      assert.ok(a.url.endsWith('/'), a.url)
      for (const k of ['name', 'tagline', 'description']) assert.ok(a[k] && a[k].trim() === a[k], `${a.id}.${k}`)
    }
  })

  test('registry is deeply frozen', () => {
    assert.ok(Object.isFrozen(apps.COMPANION_APPS))
    for (const a of apps.COMPANION_APPS) {
      assert.ok(Object.isFrozen(a), a.id)
      assert.ok(Object.isFrozen(a.feastIds), `${a.id}.feastIds`)
      assert.ok(Object.isFrozen(a.postSlugs), `${a.id}.postSlugs`)
      assert.ok(Object.isFrozen(a.image), `${a.id}.image`)
    }
    assert.throws(() => apps.COMPANION_APPS.push({}), TypeError)
    assert.throws(() => { apps.COMPANION_APPS[0].url = 'https://evil.example/' }, TypeError)
  })

  test('appsForPost returns the matching apps, a fresh array, and [] for unknown or invalid input', () => {
    const hanukkah = apps.COMPANION_APPS.find((a) => a.id === 'hanukkah')
    for (const slug of ['hanukkah-feast-of-dedication', 'story_of_hanukkah']) {
      assert.deepEqual(apps.appsForPost(slug).map((a) => a.id), ['hanukkah'], slug)
    }
    assert.equal(apps.appsForPost('story_of_hanukkah')[0], hanukkah)
    assert.notEqual(apps.appsForPost('story_of_hanukkah'), apps.appsForPost('story_of_hanukkah'))
    for (const bad of ['no-such-post', '', undefined, null, 42, {}, ['story_of_hanukkah']]) {
      assert.deepEqual(apps.appsForPost(bad), [], String(bad))
    }
  })

  test('appsForPost returns shoresh for both Shoresh post slugs', () => {
    for (const slug of ['shoresh-hebrew-word-roots', 'principles-for-the-study-of-the-bible-word-study']) {
      assert.deepEqual(apps.appsForPost(slug).map((a) => a.id), ['shoresh'], slug)
    }
  })

  test('each app has a /images/apps/<id>.webp picture whose real size equals the registry width and height', async () => {
    const alts = new Set()
    for (const a of apps.COMPANION_APPS) {
      assert.equal(a.image.src, `/images/apps/${a.id}.webp`)
      const file = path.join(ROOT, 'public', a.image.src)
      assert.ok(fs.existsSync(file), `missing ${a.image.src}`)
      const meta = await sharp(file).metadata()
      assert.equal(meta.width, a.image.width, `${a.id} width`)
      assert.equal(meta.height, a.image.height, `${a.id} height`)
      assert.ok(a.image.alt && a.image.alt.trim() === a.image.alt, `${a.id} alt`)
      alts.add(a.image.alt)
    }
    assert.equal(alts.size, apps.COMPANION_APPS.length, 'alt text differs between apps')
  })

  test('appsForFeast returns the matching apps and [] for unknown or invalid input', () => {
    assert.deepEqual(apps.appsForFeast('hanukkah').map((a) => a.id), ['hanukkah'])
    assert.notEqual(apps.appsForFeast('hanukkah'), apps.appsForFeast('hanukkah'))
    for (const bad of ['passover', 'nope', '', undefined, null, 7, {}]) {
      assert.deepEqual(apps.appsForFeast(bad), [], String(bad))
    }
  })

  test('every feastId is a FEASTS id', () => {
    const ids = new Set(cal.FEASTS.map((f) => f.id))
    for (const a of apps.COMPANION_APPS) for (const id of a.feastIds) assert.ok(ids.has(id), `${a.id}: unknown feast ${id}`)
  })

  test('every postSlug resolves to an existing posts/<slug>.md (the /apps page drops missing posts silently)', () => {
    let checked = 0
    for (const a of apps.COMPANION_APPS) {
      for (const slug of a.postSlugs) {
        checked++
        assert.ok(fs.existsSync(path.join(ROOT, 'posts', `${slug}.md`)), `${a.id}: missing posts/${slug}.md`)
      }
    }
    assert.ok(checked >= 4)
  })
})

describe('apps page', () => {
  let page
  const POSTS = [
    { slug: 'story_of_hanukkah', title: 'The Story of Hanukkah: As Told' },
    { slug: 'shoresh-hebrew-word-roots', title: 'Shoresh: Learn Hebrew Words by Their Roots' },
  ]
  before(() => {
    page = load('app/apps/page.tsx', {
      '../components/PostsService': { getPostMetadata: () => POSTS },
    })
  })
  const render = () => renderToStaticMarkup(h(page.default))

  test('metadata sets the /apps canonical path and the Apps title', () => {
    assert.equal(page.metadata.title, 'Apps')
    for (const n of ['Hebrew Bible Reader', 'The Story of Hanukkah', 'Shoresh']) assert.ok(page.metadata.description.includes(n), n)
    assert.equal(page.metadata.alternates.canonical, '/apps')
    assert.equal(page.metadata.openGraph.url, '/apps')
  })

  test('one card per app with an outbound new-tab link to the exact URL', () => {
    const html = render()
    assert.equal(count(html, /<li class="rounded-xl/g), apps.COMPANION_APPS.length)
    for (const a of apps.COMPANION_APPS) {
      const re = new RegExp(`<a href="${a.url.replace(/[.]/g, '\\.')}" target="_blank" rel="noopener noreferrer"[^>]*>Open ${a.name}</a>`)
      assert.match(html, re, a.id)
    }
  })

  test('each card has its picture with the registry src, alt, width and height; first eager, the rest lazy', () => {
    const html = render()
    const imgs = [...html.matchAll(/<img [^>]*>/g)].map((m) => m[0])
    assert.equal(imgs.length, apps.COMPANION_APPS.length)
    const attr = (tag, name) => (tag.match(new RegExp(`[ ]${name}="([^"]*)"`)) || [])[1]
    apps.COMPANION_APPS.forEach((a, i) => {
      assert.equal(attr(imgs[i], 'src'), a.image.src)
      assert.equal(attr(imgs[i], 'alt'), a.image.alt)
      assert.equal(attr(imgs[i], 'width'), String(a.image.width))
      assert.equal(attr(imgs[i], 'height'), String(a.image.height))
      assert.equal(attr(imgs[i], 'loading'), i === 0 ? 'eager' : 'lazy', a.id)
    })
  })

  test('related posts are listed only for posts that exist', () => {
    const html = render()
    assert.match(html, /<a href="\/posts\/story_of_hanukkah"[^>]*>The Story of Hanukkah: As Told<\/a>/)
    assert.match(html, /<a href="\/posts\/shoresh-hebrew-word-roots"[^>]*>Shoresh: Learn Hebrew Words by Their Roots<\/a>/)
    assert.equal(html.includes('/posts/hanukkah-feast-of-dedication'), false)
  })

  test('JSON-LD ItemList holds a WebApplication per app, each part of the moedim.dev site', () => {
    const html = render()
    const m = html.match(/<script type="application\/ld\+json">(.*?)<\/script>/s)
    assert.ok(m, 'JSON-LD script present')
    const data = JSON.parse(m[1].replace(/\\u003c/g, '<'))
    assert.equal(data['@type'], 'ItemList')
    assert.equal(data.itemListElement.length, apps.COMPANION_APPS.length)
    data.itemListElement.forEach((el, i) => {
      const app = apps.COMPANION_APPS[i]
      assert.equal(el.position, i + 1)
      assert.equal(el.item['@type'], 'WebApplication')
      assert.equal(el.item.url, app.url)
      assert.equal(el.item.name, app.name)
      assert.equal(el.item.image, `${seo.SITE_URL}${app.image.src}`)
      assert.equal(el.item.isPartOf.url, seo.SITE_URL)
      assert.equal(el.item.isPartOf.name, seo.SITE_NAME)
    })
    assert.equal(data.itemListElement[2].item.applicationCategory, 'EducationalApplication')
  })
})

describe('nav and footer', () => {
  test('NavLinks LINKS puts /apps right after /feasts', () => {
    const src = read('app/components/NavLinks.tsx')
    const block = src.match(/const LINKS = \[([\s\S]*?)\];/)[1]
    const hrefs = [...block.matchAll(/href:\s*'([^']+)'/g)].map((m) => m[1])
    const i = hrefs.indexOf('/feasts')
    assert.ok(i >= 0)
    assert.equal(hrefs[i + 1], '/apps')
    assert.match(block, /href: '\/apps', label: 'Apps'/)
  })

  test('Footer renders a safe outbound link for every companion app', () => {
    const Footer = load('app/components/Footer.tsx').default
    const html = renderToStaticMarkup(h(Footer))
    for (const a of apps.COMPANION_APPS) {
      const re = new RegExp(`<a [^>]*href="${a.url.replace(/[.]/g, '\\.')}"[^>]*>${a.name}</a>`)
      const m = html.match(re)
      assert.ok(m, `${a.id} link in footer`)
      assert.match(m[0], /target="_blank"/)
      assert.match(m[0], /rel="noopener noreferrer"/)
    }
  })
})

describe('contextual links', () => {
  test('CompanionApps renders nothing for an empty list', () => {
    assert.equal(renderToStaticMarkup(h(CompanionApps, { apps: [] })), '')
  })

  test('CompanionApps renders an aside with a safe link per app', () => {
    const html = renderToStaticMarkup(h(CompanionApps, { apps: apps.appsForPost('story_of_hanukkah') }))
    assert.match(html, /^<aside aria-label="Companion app"/)
    assert.match(html, /<a href="https:\/\/hanukkah\.moedim\.dev\/" target="_blank" rel="noopener noreferrer"[^>]*>The Story of Hanukkah<\/a>/)
    const both = renderToStaticMarkup(h(CompanionApps, { apps: apps.COMPANION_APPS }))
    assert.equal(count(both, /<li>/g), 3)
    assert.equal(count(both, /rel="noopener noreferrer"/g), 3)
    assert.equal(both.includes('<img'), false, 'no picture in the post aside')
    assert.equal(html.includes('<img'), false)
  })

  test('post page renders CompanionApps with appsForPost(slug) directly before PostLicense', () => {
    const src = read('app/posts/[slug]/page.tsx')
    assert.match(src, /import CompanionApps from "..\/..\/components\/CompanionApps"/)
    assert.match(src, /import \{ appsForPost \} from "..\/..\/lib\/apps\/apps\.mjs"/)
    assert.match(src, /<CompanionApps apps=\{appsForPost\(slug\)\} \/>\s*<PostLicense/)
  })

  describe('UpcomingFeasts', () => {
    let UpcomingFeasts
    before(() => {
      UpcomingFeasts = load('app/components/feasts/UpcomingFeasts.tsx').default
    })
    // A window long enough to hold every feast, including Hanukkah.
    const initial = () => cal.upcomingFeasts(new Date(2026, 0, 1, 12), 40)
    const cards = (html) => html.split('<li class="card').slice(1)
    const hanukkahCard = (html) => cards(html).find((c) => c.includes(cal.FEASTS.find((f) => f.id === 'hanukkah').name))
    const miniApps = () => apps.appsForFeast('hanukkah').map(({ name, url }) => ({ name, url }))

    test('with apps the Hanukkah card shows an Open link with rel noopener noreferrer, on that card only', () => {
      const mini = miniApps()
      assert.ok(mini.length === 1, 'precondition: one Hanukkah app')
      const html = renderToStaticMarkup(h(UpcomingFeasts, { initial: initial(), posts: {}, apps: { hanukkah: mini } }))
      const card = hanukkahCard(html)
      assert.ok(card, 'Hanukkah card rendered')
      assert.match(card, /<a href="https:\/\/hanukkah\.moedim\.dev\/" target="_blank" rel="noopener noreferrer"[^>]*>Open The Story of Hanukkah<\/a>/)
      const hName = cal.FEASTS.find((f) => f.id === 'hanukkah').name
      const withLink = cards(html).filter((c) => c.includes('Open The Story of Hanukkah'))
      const hanukkahCards = cards(html).filter((c) => c.includes(hName))
      assert.ok(withLink.length >= 1 && cards(html).length > hanukkahCards.length, 'precondition: other feasts rendered')
      assert.equal(withLink.length, hanukkahCards.length)
      assert.equal(count(html, /Open /g), withLink.length)
    })

    test('without apps there is no "Open " link and the markup equals an empty apps map', () => {
      const withoutProp = renderToStaticMarkup(h(UpcomingFeasts, { initial: initial(), posts: {} }))
      const emptyProp = renderToStaticMarkup(h(UpcomingFeasts, { initial: initial(), posts: {}, apps: {} }))
      assert.equal(withoutProp.includes('Open '), false)
      assert.equal(withoutProp, emptyProp)
      assert.ok(hanukkahCard(withoutProp), 'precondition: Hanukkah card is rendered')
    })

    test('feasts page builds the apps map with appsForFeast and passes apps= to UpcomingFeasts', () => {
      const src = read('app/feasts/page.tsx')
      assert.match(src, /import \{ appsForFeast \} from "..\/lib\/apps\/apps\.mjs"/)
      assert.match(src, /appsForFeast\(feast\.id\)/)
      assert.match(src, /<UpcomingFeasts [^>]*apps=\{apps\}/)
    })
  })
})

describe('llms.txt', () => {
  let text
  before(async () => {
    const { buildLlmsTxt } = require(path.join(ROOT, 'scripts', 'gen-llms.js'))
    text = await buildLlmsTxt(ROOT, 'https://moedim.dev')
  })
  const section = (name) => {
    const part = text.split('\n## ').slice(1).find((p) => p.startsWith(`${name}\n`))
    return part ? part.slice(name.length).trim().split('\n') : null
  }

  test('Related sites lines equal the registry-derived lines', () => {
    const expected = apps.COMPANION_APPS.map((a) => `- [${a.name}](${a.url.replace(/\/+$/, '')}): ${a.description}`)
    assert.deepEqual(section('Related sites'), expected)
  })

  test('Related sites pins the literal app URLs', () => {
    const lines = section('Related sites')
    assert.ok(lines)
    assert.ok(lines.some((l) => l.startsWith(`- [Hebrew Bible Reader](${BIBLE_URL}):`)), lines.join('\n'))
    assert.ok(lines.some((l) => l.startsWith(`- [The Story of Hanukkah](${HANUKKAH_URL}):`)), lines.join('\n'))
    assert.ok(lines.some((l) => l.startsWith(`- [Shoresh](${SHORESH_URL}):`)), lines.join('\n'))
    assert.equal(lines.length, 3)
  })

  test('section order is Pages, Related sites, Optional, and Pages lists the Apps page', () => {
    const idx = ['Pages', 'Related sites', 'Optional'].map((n) => text.indexOf(`\n## ${n}\n`))
    assert.ok(idx.every((i) => i > 0), String(idx))
    assert.ok(idx[0] < idx[1] && idx[1] < idx[2], String(idx))
    assert.ok(section('Pages').some((l) => l.startsWith('- [Apps](https://moedim.dev/apps):')))
  })
})

describe('intro post', () => {
  let fm
  let body
  before(() => {
    const parsed = matter(read('posts/moedim-companion-apps.md'))
    fm = parsed.data
    body = parsed.content
  })

  test('frontmatter has the required title, date, tags and author, and no cover image or series', () => {
    assert.equal(fm.title, 'Two Companion Apps: the Hebrew Bible Reader and The Story of Hanukkah')
    assert.equal(fm.date, '2026/12/2')
    assert.equal(fm.tag, 'companion apps, moedim bible, bible study, messianic perspectives')
    assert.equal(fm.author, 'Moedim.dev')
    assert.equal(fm.coverImage, undefined)
    assert.equal(fm.series, undefined)
    assert.ok(fm.description.length >= 50 && fm.description.length <= 160, String(fm.description.length))
  })

  test('tags and slug name no feast, so the post stays off the feast cards', () => {
    const tags = fm.tag.split(',').map((t) => t.trim().toLowerCase())
    const feastWords = cal.FEASTS.flatMap((f) => [f.id, f.name.toLowerCase()])
    for (const t of tags) {
      for (const w of feastWords) assert.notEqual(t, w, `tag "${t}" names feast ${w}`)
      assert.equal(/hanukkah|passover|pentecost|shavuot|tabernacles|sukkot|purim|trumpets|atonement|firstfruits|unleavened/.test(t), false, t)
    }
    for (const f of cal.FEASTS) assert.equal(f.postSlugs.includes('moedim-companion-apps'), false, f.id)
  })

  test('body links both apps, the Apps page, both Hanukkah posts and a Scripture reference', () => {
    for (const link of [BIBLE_URL, HANUKKAH_URL, '(/apps)', '(/posts/story_of_hanukkah)', '(/posts/hanukkah-feast-of-dedication)', '(/posts/shoresh-hebrew-word-roots)']) {
      assert.ok(body.includes(link), link)
    }
    assert.match(body, /\b[1-3]?\s?[A-Z][a-z]+ \d+:\d+/)
    const words = body.split(/\s+/).filter(Boolean).length
    assert.ok(words >= 500 && words <= 900, String(words))
  })
})

describe('Shoresh post', () => {
  let fm
  let body
  before(() => {
    const parsed = matter(read('posts/shoresh-hebrew-word-roots.md'))
    fm = parsed.data
    body = parsed.content
  })

  test('frontmatter is complete, published and the description is 50 to 160 characters', () => {
    assert.equal(fm.title, 'Shoresh: Learn Hebrew Words by Their Roots')
    assert.equal(fm.date, '2026/12/14')
    assert.equal(fm.author, 'Moedim.dev')
    assert.ok(fm.tag && fm.tag.includes('companion apps'))
    assert.notEqual(String(fm.draft).toLowerCase(), 'true')
    assert.ok(fm.description.length >= 50 && fm.description.length <= 160, String(fm.description.length))
  })

  test('tags and slug name no feast', () => {
    const tags = fm.tag.split(',').map((t) => t.trim().toLowerCase())
    for (const t of tags) {
      assert.equal(/hanukkah|passover|pentecost|shavuot|tabernacles|sukkot|purim|trumpets|atonement|firstfruits|unleavened/.test(t), false, t)
    }
    for (const f of cal.FEASTS) assert.equal(f.postSlugs.includes('shoresh-hebrew-word-roots'), false, f.id)
  })

  test('body is 500 to 900 words and links the app, the other apps, the Apps page and the word-study post', () => {
    const words = body.split(/\s+/).filter(Boolean).length
    assert.ok(words >= 500 && words <= 900, String(words))
    for (const link of [SHORESH_URL, BIBLE_URL, '(/apps)', '(/posts/moedim-companion-apps)', '(/posts/principles-for-the-study-of-the-bible-word-study)']) {
      assert.ok(body.includes(link), link)
    }
  })

  test('the post is in the committed feed and sitemap', () => {
    assert.ok(read('public/feed.xml').includes('https://moedim.dev/posts/shoresh-hebrew-word-roots'))
    assert.ok(read('public/sitemap-0.xml').includes('<loc>https://moedim.dev/posts/shoresh-hebrew-word-roots</loc>'))
  })
})

describe('old app name guard', () => {
  test('no file under app/ or posts/ and no scripts/gen-*.js contains the old name', () => {
    const files = []
    const walk = (dir) => {
      for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
        const p = path.join(dir, e.name)
        if (e.isDirectory()) walk(p)
        else if (/\.(tsx?|mjs|js|md|json|css)$/.test(e.name)) files.push(p)
      }
    }
    walk(path.join(ROOT, 'app'))
    walk(path.join(ROOT, 'posts'))
    for (const f of fs.readdirSync(path.join(ROOT, 'scripts'))) if (/^gen-.*\.js$/.test(f)) files.push(path.join(ROOT, 'scripts', f))
    assert.ok(files.length > 20, `scanned ${files.length} files`)
    const hits = files.filter((f) => fs.readFileSync(f, 'utf8').includes(OLD_NAME))
    assert.deepEqual(hits.map((f) => path.relative(ROOT, f)), [])
  })
})
