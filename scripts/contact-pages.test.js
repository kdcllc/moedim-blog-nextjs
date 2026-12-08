'use strict'
// Tests for the contact surfaces: the server-rendered /contact page and its forms, the status pages, ContactPrompt,
// the Contact links (NavLinks, Footer, post page, About, llms.txt, search index), the sitemap exclusions, the service
// worker /api/ rule (app/sw.ts run in vm) and the deploy/CI/newsletter workflow and SWA configuration.
// Components are transpiled with TypeScript and server-rendered with stubbed next modules (the loader throws on any
// import it does not know). Read-only for the repo; no network. CONTACT_TEST_ROOT points at an alternate repo copy
// (mutation checks).
// Run: node --test scripts/contact-pages.test.js
const { test, describe, before } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const vm = require('node:vm')
const { pathToFileURL } = require('node:url')

const REAL_ROOT = path.resolve(__dirname, '..')
const ROOT = process.env.CONTACT_TEST_ROOT ? path.resolve(process.env.CONTACT_TEST_ROOT) : REAL_ROOT
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8')
const real = (name) => require(path.join(REAL_ROOT, 'node_modules', name))
const TS = real('typescript')
const React = real('react')
const { renderToStaticMarkup } = real('react-dom/server')
const imp = (rel) => import(pathToFileURL(path.join(ROOT, rel)).href)

let contract, seo, core
before(async () => {
  contract = await imp('api/src/shared/contract.mjs')
  seo = await imp('app/lib/seo/seo.mjs')
  core = await imp('app/lib/offline/core.mjs')
})

const Link = ({ href, children, className }) => React.createElement('a', { href, className }, children)
const transpile = (rel) =>
  TS.transpileModule(read(rel), {
    fileName: path.basename(rel),
    compilerOptions: { module: TS.ModuleKind.CommonJS, target: TS.ScriptTarget.ES2019, jsx: TS.JsxEmit.ReactJSX },
  }).outputText

// Transpile a .tsx file and evaluate it; relative imports resolve from the importing file.
function load(rel) {
  const dir = path.posix.dirname(rel)
  const req = (id) => {
    if (id === 'react' || id === 'react/jsx-runtime') return real(id)
    if (id === 'next/link') return { __esModule: true, default: Link }
    if (id.startsWith('.')) {
      const target = path.posix.normalize(path.posix.join(dir, id))
      if (target.endsWith('api/src/shared/contract.mjs')) return contract
      if (target.endsWith('app/lib/seo/seo.mjs')) return seo
      for (const ext of ['.tsx', '.ts']) if (fs.existsSync(path.join(ROOT, target + ext))) return load(target + ext)
    }
    throw new Error(`unexpected import ${id} from ${rel}`)
  }
  const m = { exports: {} }
  new Function('require', 'exports', 'module', transpile(rel))(req, m.exports, m)
  return m.exports
}
const h = React.createElement
const html = (Component, props) => renderToStaticMarkup(h(Component, props))
const flat = (s) => s.replace(/\s+/g, ' ')

// ---------------------------------------------------------------- /contact page
describe('/contact page (server render)', () => {
  let page, out, meta
  before(() => {
    const mod = load('app/contact/page.tsx')
    page = mod.default
    meta = mod.metadata
    out = html(page)
  })

  test('metadata is titled Contact for /contact', () => {
    assert.equal(meta.title, 'Contact')
    assert.ok(meta.description.length > 20)
    assert.match(JSON.stringify(meta), /\/contact/)
  })

  test('the contact form posts to /api/contact', () => {
    assert.match(out, /<form[^>]*action="\/api\/contact"/)
    assert.match(out, /<form[^>]*method="post"/)
    assert.match(out, /<form[^>]*action="\/api\/subscribe"[^>]*method="post"|<form[^>]*method="post"[^>]*action="\/api\/subscribe"/)
  })

  test('fields are labelled and constrained', () => {
    for (const [id, name] of [['contact-name', 'name'], ['contact-email', 'email'], ['contact-topic', 'topic'], ['contact-message', 'message'], ['subscribe-email', 'email']]) {
      assert.match(out, new RegExp(`<label for="${id}"[^>]*>[^<]+</label>`), `label for ${id}`)
      assert.match(out, new RegExp(`<(?:input|select|textarea)[^>]*id="${id}"[^>]*name="${name}"`), `control ${id}`)
    }
    const emailTag = /<input[^>]*id="contact-email"[^>]*>/.exec(out)[0]
    assert.match(emailTag, /type="email"/)
    assert.match(emailTag, /autocomplete="email"/i)
    assert.match(out, /<textarea[^>]*minLength="10"[^>]*maxLength="5000"|<textarea[^>]*maxLength="5000"[^>]*minLength="10"/)
    assert.match(out, /id="contact-name"[^>]*maxLength="100"|id="contact-name"[^>]*maxlength="100"/i)
  })

  test('the topic select has the three topics', () => {
    const select = /<select[^>]*id="contact-topic"[\s\S]*?<\/select>/.exec(out)[0]
    const opts = [...select.matchAll(/<option value="([^"]+)"[^>]*>([^<]+)<\/option>/g)].map((m) => [m[1], m[2]])
    assert.deepEqual(opts, [
      ['question', 'Question or feedback'],
      ['prayer', 'Prayer request'],
      ['speaking', 'Speaking or teaching invitation'],
    ])
  })

  test('both honeypots are hidden from assistive tech and the tab order', () => {
    const traps = [...out.matchAll(/<div aria-hidden="true"[^>]*>[\s\S]*?<\/div>/g)].map((m) => m[0]).filter((d) => /name="website"/.test(d))
    assert.equal(traps.length, 2)
    for (const t of traps) {
      assert.match(t, /tabindex="-1"/i)
      assert.match(t, /autoComplete="off"|autocomplete="off"/i)
    }
  })

  test('the subscribe section is anchored at #subscribe', () => {
    assert.match(out, /<section id="subscribe"[^>]*aria-labelledby="subscribe-heading"/)
    assert.match(out, /<h2 id="subscribe-heading"[^>]*>Get new articles by email<\/h2>/)
  })

  test('the privacy note says delivery records remain after unsubscribe', () => {
    const t = flat(out)
    assert.match(t, /After you unsubscribe, a record of which articles were emailed to a one-way code derived from your address is kept/)
    assert.match(t, /every newsletter email has an unsubscribe link/)
    assert.match(t, /one-way code from your confirmation link and its expiry date/)
  })

  test('forms render without novalidate, with a .btn submit and an announced status region', () => {
    assert.doesNotMatch(out, /novalidate/i)
    const buttons = [...out.matchAll(/<button[^>]*type="submit"[^>]*>/g)].map((m) => m[0])
    assert.equal(buttons.length, 2)
    for (const b of buttons) assert.match(b, /class="btn[ "]/)
    const regions = [...out.matchAll(/<p role="status" aria-live="polite"[^>]*>/g)]
    assert.equal(regions.length, 2)
  })

  test('each form renders alone with the same guarantees', () => {
    for (const rel of ['app/components/contact/ContactForm.tsx', 'app/components/contact/SubscribeForm.tsx']) {
      const o = html(load(rel).default)
      assert.doesNotMatch(o, /novalidate/i, rel)
      assert.match(o, /<button type="submit"[^>]*class="btn /, rel)
      assert.match(o, /role="status"[^>]*aria-live="polite"|aria-live="polite"[^>]*role="status"/, rel)
    }
  })
})

// ---------------------------------------------------------------- status pages
describe('/contact/[status] pages', () => {
  let mod
  before(() => {
    mod = load('app/contact/[status]/page.tsx')
  })
  const SEGMENTS = ['sent', 'error', 'check-email', 'confirmed', 'unsubscribed', 'link-invalid']

  test('generateStaticParams returns exactly the six status segments', () => {
    assert.deepEqual(mod.generateStaticParams(), SEGMENTS.map((status) => ({ status })))
    assert.deepEqual(
      mod.generateStaticParams().map((p) => '/contact/' + p.status),
      Object.values(contract.STATUS).map((s) => s.path),
    )
    assert.equal(mod.dynamicParams, false)
  })

  test('every page is noindex and titled from the contract', async () => {
    for (const [key, entry] of Object.entries(contract.STATUS)) {
      const seg = entry.path.replace('/contact/', '')
      const m = await mod.generateMetadata({ params: Promise.resolve({ status: seg }) })
      assert.equal(m.title, entry.title, key)
      assert.deepEqual(m.robots, { index: false }, key)
    }
    const unknown = await mod.generateMetadata({ params: Promise.resolve({ status: 'nope' }) })
    assert.deepEqual(unknown.robots, { index: false })
  })

  test('each page renders its title, body and links back', async () => {
    for (const entry of Object.values(contract.STATUS)) {
      const el = await mod.default({ params: Promise.resolve({ status: entry.path.replace('/contact/', '') }) })
      const out = html(() => el)
      assert.match(out, new RegExp(entry.title.replace(/[()]/g, '.')))
      assert.ok(out.includes(entry.body), entry.path)
      assert.match(out, /href="\/contact"/)
      assert.match(out, /href="\/"/)
    }
    assert.equal(await mod.default({ params: Promise.resolve({ status: 'nope' }) }), null)
  })
})

// ---------------------------------------------------------------- ContactPrompt and links
describe('ContactPrompt and Contact links', () => {
  test('ContactPrompt links /contact and /contact#subscribe and hides the separator', () => {
    const out = html(load('app/components/ContactPrompt.tsx').default)
    assert.match(out, /<a href="\/contact"[^>]*>Contact us<\/a>/)
    assert.match(out, /<a href="\/contact#subscribe"[^>]*>Get new articles by email<\/a>/)
    assert.match(out, /<span aria-hidden="true"> · <\/span>/)
  })

  test('the post page renders ContactPrompt after PostNav', () => {
    const src = read('app/posts/[slug]/page.tsx')
    assert.match(src, /import ContactPrompt from/)
    const nav = src.indexOf('<PostNav')
    const prompt = src.indexOf('<ContactPrompt')
    assert.ok(nav > 0 && prompt > nav, 'ContactPrompt after PostNav')
  })

  test('NavLinks LINKS ends with /contact; the desktop nav shows at lg and the mobile one hides at lg', () => {
    const src = read('app/components/NavLinks.tsx')
    const block = /const LINKS = \[([\s\S]*?)\];/.exec(src)[1]
    const hrefs = [...block.matchAll(/href: '([^']+)'/g)].map((m) => m[1])
    assert.equal(hrefs.at(-1), '/contact')
    assert.deepEqual(hrefs.slice(0, 2), ['/about', '/feasts'])
    assert.match(block, /\{ href: '\/contact', label: 'Contact' \},\s*$/)
    assert.match(src, /className="hidden items-center gap-3 lg:flex lg:gap-4"/)
    assert.match(src, /id="mobile-nav" className="flex items-center lg:hidden"/)
    assert.ok(src.includes('@media (max-width:1023px)'))
    assert.ok(!src.includes('max-width:767px'))
  })

  test('Footer links Contact directly after About', () => {
    const src = read('app/components/Footer.tsx')
    assert.match(src, /href="\/about">About<\/Link>\s*<Link className=\{linkClass\} href="\/contact">Contact<\/Link>/)
  })

  test('about.md has a Get in touch section linking /contact', () => {
    const md = read('app/about/about.md')
    const m = /^## Get in touch\s*\n([\s\S]*?)(?=^## |$(?![\s\S]))/m.exec(md)
    assert.ok(m, 'section exists')
    assert.match(m[1], /\]\(\/contact\)/)
    assert.match(m[1], /\]\(\/contact#subscribe\)/)
  })

  test('llms.txt and the search index list /contact', () => {
    assert.match(read('scripts/gen-llms.js'), /\[Contact\]\(\$\{base\}\/contact\)/)
    const si = read('scripts/gen-search-index.js')
    assert.match(si, /id: 'page:contact',\s*kind: 'page',\s*url: '\/contact'/)
  })

  test('next-sitemap excludes the six status pages but not /contact', () => {
    const cfg = require(path.join(ROOT, 'next-sitemap.config.js'))
    for (const s of Object.values(contract.STATUS)) assert.ok(cfg.exclude.includes(s.path), s.path)
    assert.ok(!cfg.exclude.includes('/contact'))
    assert.ok(!cfg.exclude.some((p) => p === '/contact/*'))
  })
})

// ---------------------------------------------------------------- service worker
describe('service worker /api/ rule', () => {
  function rules() {
    class Strategy { constructor(o) { Object.assign(this, o) } }
    class NetworkOnly extends Strategy {}
    let captured
    class Serwist { constructor(o) { captured = o.runtimeCaching } addEventListeners() {} matchPrecache() {} }
    const sandbox = {
      self: { navigator: {}, location: { origin: 'https://x.test' }, __SW_MANIFEST: [], addEventListener() {} },
      caches: {},
      URL, Promise, setTimeout, Request, Response, fetch: async () => { throw new Error('no network in tests') },
      AbortSignal,
      exports: {},
      require: (m) => {
        if (m === 'serwist') return { Serwist, CacheFirst: Strategy, NetworkFirst: Strategy, StaleWhileRevalidate: Strategy, NetworkOnly, ExpirationPlugin: Strategy }
        if (m === './lib/offline/core.mjs') return core
        throw new Error(`unexpected require("${m}") from sw.ts`)
      },
    }
    vm.runInNewContext(transpile('app/sw.ts'), sandbox, { filename: 'app/sw.ts' })
    return { rules: captured, NetworkOnly }
  }
  const ctx = (href, sameOrigin = true) => ({ url: new URL(href), sameOrigin, request: { mode: 'cors' } })

  test('the first runtime rule is NetworkOnly for same-origin /api/ paths', () => {
    const { rules: r, NetworkOnly } = rules()
    assert.ok(r[0].handler instanceof NetworkOnly)
    assert.equal(typeof r[0].matcher, 'function')
    for (const p of ['/api/contact', '/api/subscribe', '/api/confirm?token=a.b', '/api/unsubscribe']) {
      assert.equal(r[0].matcher(ctx('https://x.test' + p)), true, p)
    }
  })

  test('the matcher ignores /apix/, /api, other paths and cross-origin /api/', () => {
    const { rules: r } = rules()
    assert.equal(r[0].matcher(ctx('https://x.test/apix/contact')), false)
    assert.equal(r[0].matcher(ctx('https://x.test/api')), false)
    assert.equal(r[0].matcher(ctx('https://x.test/posts/api/x')), false)
    assert.equal(r[0].matcher(ctx('https://other.test/api/contact', false)), false)
  })

  test('no later rule uses NetworkOnly', () => {
    const { rules: r, NetworkOnly } = rules()
    assert.equal(r.filter((x) => x.handler instanceof NetworkOnly).length, 1)
  })
})

// ---------------------------------------------------------------- deploy, CI, newsletter, SWA config
describe('workflows and configuration', () => {
  const stepNames = (src) => [...src.matchAll(/^\s+- name: (.+)$/gm)].map((m) => m[1].trim())

  test('deploy.yml deploys the api folder, has no newsletter step, and Notify IndexNow is last', () => {
    const src = read('.github/workflows/deploy.yml')
    assert.match(src, /^\s+api_location: api\s*$/m)
    assert.doesNotMatch(src, /newsletter|notify-subscribers/i)
    assert.equal(stepNames(src).at(-1), 'Notify IndexNow')
  })

  test('newsletter.yml runs the CLI after a successful Deploy, hourly on Sundays and manually, one at a time', () => {
    const src = read('.github/workflows/newsletter.yml')
    assert.match(src, /workflow_run:\s*\n\s+workflows: \[Deploy\]\s*\n\s+types: \[completed\]/)
    assert.match(src, /cron: '\d+ \* \* \* 0'/)
    assert.doesNotMatch(src, /cron: '\d+ \* \* \* \*'/)
    assert.match(src, /^\s*workflow_dispatch:/m)
    assert.match(src, /concurrency:\s*\n\s+group: newsletter\s*\n\s+cancel-in-progress: false/)
    assert.match(src, /github\.event_name != 'workflow_run' \|\| github\.event\.workflow_run\.conclusion == 'success'/)
    assert.match(src, /github\.ref == 'refs\/heads\/master'/)
    assert.match(src, /run: node api\/scripts\/notify-subscribers\.mjs\s*$/m)
    assert.doesNotMatch(src, /--dry-run/)
  })

  test('newsletter.yml reads its values from the SWA app settings by OIDC login', () => {
    const src = read('.github/workflows/newsletter.yml')
    assert.match(src, /permissions:\s*\n\s+id-token: write\s*\n\s+contents: read/)
    assert.match(src, /uses: azure\/login@v2/)
    assert.doesNotMatch(src, /client-secret/)
    assert.match(src, /az staticwebapp appsettings list/)
    for (const n of ['ACS_CONNECTION_STRING', 'STORAGE_CONNECTION_STRING', 'UNSUB_SECRET_KEY', 'MAIL_FROM']) assert.match(src, new RegExp(n))
    assert.match(src, /::add-mask::/)
    assert.match(src, /SWA_NAME: \$\{\{ vars\.SWA_NAME \|\| 'moedim-blog' \}\}/)
    assert.match(src, /SWA_RESOURCE_GROUP: \$\{\{ vars\.SWA_RESOURCE_GROUP \|\| 'moedim-blog-rg' \}\}/)
    assert.match(src, /::notice::/)
    assert.match(src, /name: Azure login \(OIDC\)\s*\n\s+if: steps\.azure\.outputs\.ready == 'true'/)
    assert.match(src, /name: Read newsletter settings\s*\n\s+id: guard\s*\n\s+if: steps\.azure\.outputs\.ready == 'true'/)
    assert.match(src, /::notice::Newsletter skipped: not configured yet \(missing app settings[^\n]*\n\s+echo "ready=false"/)
    assert.match(src, /name: Send newsletter\s*\n\s+if: steps\.guard\.outputs\.ready == 'true'/)
    assert.doesNotMatch(src, /exit 1/)
    assert.doesNotMatch(src, /appsettings list[^\n]*\|\| true/)
    assert.match(src, /echo "::add-mask::\$value"\s*\n\s+echo "\$name=\$value" >> "\$\{GITHUB_ENV/)
    assert.deepEqual(src.split('\n').filter((l) => /\b(echo|printf)\b/.test(l) && /\$\{?value\b/.test(l) && !/::add-mask::\$value"|echo "\$name=\$value" >> /.test(l)), [])
    assert.doesNotMatch(src, /secrets\.(ACS_CONNECTION_STRING|STORAGE_CONNECTION_STRING|UNSUB_SECRET_KEY)|vars\.MAIL_FROM/)
    assert.match(src, /npm ci --prefix api/)
    assert.match(src, /SITE_URL: https:\/\/moedim\.dev/)
  })

  test('infra.yml is manual, master-only, OIDC, idempotent and never prints secrets', () => {
    const src = read('.github/workflows/infra.yml')
    assert.match(src, /^on:\s*\n\s+workflow_dispatch:/m)
    assert.doesNotMatch(src, /^\s+(push|pull_request|schedule|workflow_run):/m)
    assert.match(src, /permissions:\s*\n\s+id-token: write\s*\n\s+contents: read/)
    assert.match(src, /concurrency:\s*\n\s+group: infra\s*\n\s+cancel-in-progress: false/)
    assert.match(src, /environment: production/)
    assert.match(src, /if: github\.ref == 'refs\/heads\/master'/)
    assert.match(src, /uses: azure\/login@v2/)
    assert.doesNotMatch(src, /client-secret/)
    assert.match(src, /az deployment group create .*infra\/main\.bicep/)
    assert.match(src, /::add-mask::\$acs/)
    assert.match(src, /::add-mask::\$storage/)
    assert.match(src, /::add-mask::\$generated/)
    assert.match(src, /::add-mask::\$CONTACT_TO_SECRET/)
    // generated only when the setting is absent
    assert.match(src, /read_setting "\$name"\s*\n\s+if \[ -n "\$current" \]; then\s*\n\s+summary="\$summary- \$name: kept[^\n]*\n\s+else\s*\n\s+generated=\$\(openssl rand -base64 32\)/)
    assert.match(src, /for name in IP_HASH_SALT UNSUB_SECRET_KEY/)
    assert.match(src, /az staticwebapp appsettings set/)
    assert.doesNotMatch(src, /appsettings list[^\n]*\|\| true/)
    assert.match(src, /if \[ -n "\$current" \]; then echo "::add-mask::\$current"; fi/)
    assert.match(src, /elif read_setting CONTACT_TO && \[ -n "\$current" \]; then\s*\n\s+summary="\$summary- CONTACT_TO: kept/)
    assert.doesNotMatch(src, /\b(echo|printf)\b[^\n]*\$\{?settings\b/)
    assert.match(src, /if ! exists=\$\(az group exists --name "\$RG"\); then\s*\n\s+echo "::error::Could not check[^\n]*\n\s+exit 1/)
    assert.match(src, /if \[ "\$exists" != "true" \]; then\s*\n\s+echo "::error::Resource group[^\n]*does not exist[^\n]*\n\s+exit 1/)
    const guard = src.split('- name: Check Azure sign-in secrets')[1].split('- name: Azure login')[0]
    assert.match(guard, /::error::Missing production environment secret\(s\)[^\n]*\n\s+exit 1/)
    assert.doesNotMatch(src, /az group create/)
    assert.deepEqual(src.split('\n').filter((l) => /\$\{\{ steps\.deploy/.test(l) && !/^\s+[A-Z_]+: \$\{\{/.test(l)), [])
    // no echo/printf of a secret-bearing variable, and no shell tracing
    const leaks = src.split('\n').filter((l) => /\b(echo|printf)\b/.test(l) && /\$\{?(acs|storage|generated|current|CONTACT_TO_SECRET|ACS_CONNECTION_STRING|STORAGE_CONNECTION_STRING)\b/.test(l))
    // only masking and the (masked) GITHUB_ENV hand-off may mention them
    assert.deepEqual(leaks.filter((l) => !/::add-mask::|echo "(ACS|STORAGE)_CONNECTION_STRING=\$(acs|storage)"/.test(l)), [])
    assert.doesNotMatch(src, /set -x|-o xtrace/)
    assert.doesNotMatch(src, /static-web-apps-deploy|npm run build/)
  })

  test('ci.yml installs the API dependencies and smoke-loads the API', () => {
    const src = read('.github/workflows/ci.yml')
    const names = stepNames(src)
    assert.ok(names.includes('Install API dependencies'))
    assert.ok(names.includes('Smoke-load API'))
    assert.match(src, /npm ci --prefix api/)
    assert.match(src, /import\('\.\/api\/src\/index\.mjs'\)/)
    assert.match(src, /node api\/scripts\/notify-subscribers\.mjs --help/)
    assert.ok(names.indexOf('Install API dependencies') < names.indexOf('Smoke-load API'))
  })

  test('staticwebapp.config.json pins the API runtime and swa-cli points at api', () => {
    assert.equal(JSON.parse(read('staticwebapp.config.json')).platform.apiRuntime, 'node:22')
    assert.equal(JSON.parse(read('swa-cli.config.json')).configurations['moedim-blog'].apiLocation, 'api')
  })
})
